//! What an uploaded recording is, read from the file itself and never from its name.

use std::io::Cursor;

use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AudioFile {
    pub mime_type: &'static str,
    pub extension: &'static str,
    pub duration_ms: u32,
}

/// The extension for a type that [`inspect`] returns.
pub fn extension_of(mime_type: &str) -> &'static str {
    match mime_type {
        "audio/wav" => "wav",
        "audio/mp4" => "m4a",
        _ => "mp3",
    }
}

/// Reads an MP3, M4A or WAV file. `None` for everything else, broken files included.
pub fn inspect(bytes: Vec<u8>) -> Option<AudioFile> {
    let mime_type = if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WAVE") {
        "audio/wav"
    } else if bytes.get(4..8) == Some(b"ftyp") {
        "audio/mp4"
    } else if bytes.starts_with(b"ID3")
        || matches!(bytes.get(..2), Some([0xFF, second]) if second & 0xE0 == 0xE0)
    {
        "audio/mpeg"
    } else {
        return None;
    };
    let source = MediaSourceStream::new(Box::new(Cursor::new(bytes)), Default::default());
    let mut format = symphonia::default::get_probe()
        .format(
            &Hint::new(),
            source,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .ok()?
        .format;
    let track = format.default_track()?;
    let (id, time_base) = (track.id, track.codec_params.time_base?);
    // Headers can claim any length, so this counts what is there.
    let mut units = 0u64;
    while let Ok(packet) = format.next_packet() {
        if packet.track_id() == id {
            units += packet.dur;
        }
    }
    let time = time_base.calc_time(units);
    let duration_ms = u32::try_from(time.seconds * 1000).ok()? + (time.frac * 1000.0) as u32;
    (duration_ms > 0).then_some(AudioFile {
        mime_type,
        extension: extension_of(mime_type),
        duration_ms,
    })
}

/// What one frame of an MP3 is made of.
struct Frame {
    length: usize,
    samples: u32,
    rate: u32,
    /// Version, layer, sample rate and channels. Frames that differ here cannot follow each other.
    kind: [u8; 3],
    /// Where the encoder writes about the file instead of sound.
    side_end: usize,
}

fn frame_at(bytes: &[u8]) -> Option<Frame> {
    let &[0xFF, b1, b2, b3, ..] = bytes else {
        return None;
    };
    // MPEG 1, 2 or 2.5, layer III.
    let (version, layer) = ((b1 >> 3) & 3, (b1 >> 1) & 3);
    if b1 & 0xE0 != 0xE0 || version == 1 || layer != 1 {
        return None;
    }
    let first = version == 3;
    let rates: [u32; 16] = if first {
        [
            0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
        ]
    } else {
        [
            0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
        ]
    };
    let bit_rate = rates[usize::from(b2 >> 4)] * 1000;
    let rate = [44_100u32, 48_000, 32_000, 0][usize::from((b2 >> 2) & 3)]
        >> match version {
            3 => 0,
            2 => 1,
            _ => 2,
        };
    if bit_rate == 0 || rate == 0 {
        return None;
    }
    let samples = if first { 1152 } else { 576 };
    let mono = b3 >> 6 == 3;
    Some(Frame {
        length: (samples / 8 * bit_rate / rate + u32::from((b2 >> 1) & 1)) as usize,
        samples,
        rate,
        kind: [b1 & 0xFE, b2 & 0x0C, u8::from(mono)],
        side_end: match (first, mono) {
            (true, false) => 36,
            (true, true) | (false, false) => 21,
            (false, true) => 13,
        },
    })
}

/// Several MP3 recordings one after the other, with a short pause between them.
pub struct Joined {
    pub bytes: Vec<u8>,
    /// Where each recording starts.
    pub starts_ms: Vec<u32>,
    pub duration_ms: u32,
}

/// Joins recordings of the same kind without encoding them again. `None` when one of them is no
/// MP3 or has another sample rate or number of channels.
pub fn join_mp3(recordings: &[Vec<u8>], pause_ms: u32) -> Option<Joined> {
    let (mut bytes, mut starts_ms) = (Vec::new(), Vec::new());
    let (mut samples, mut rate) = (0u64, 0u32);
    let mut kind = None;
    // A frame without sound, made from the frame before it.
    let mut silence: Option<Vec<u8>> = None;
    let ms = |samples: u64, rate: u32| (samples * 1000 / u64::from(rate.max(1))) as u32;
    for recording in recordings {
        let mut at = match recording.get(..10) {
            Some([b'I', b'D', b'3', _, _, _, a, b, c, d]) => {
                10 + [a, b, c, d]
                    .iter()
                    .fold(0, |size, byte| size << 7 | usize::from(**byte & 0x7F))
            }
            _ => 0,
        };
        let begin = samples;
        let mut sound = false;
        while let Some(rest) = recording.get(at..).filter(|rest| rest.len() > 4) {
            let Some(frame) = frame_at(rest).filter(|frame| frame.length <= rest.len()) else {
                at += 1;
                continue;
            };
            let data = &rest[..frame.length];
            at += frame.length;
            // The first frame often holds the length of this one recording, which is wrong here.
            let notes = |from: usize, name: &[u8]| data.get(from..from + 4) == Some(name);
            if notes(frame.side_end, b"Xing")
                || notes(frame.side_end, b"Info")
                || notes(36, b"VBRI")
            {
                continue;
            }
            if *kind.get_or_insert(frame.kind) != frame.kind {
                return None;
            }
            rate = frame.rate;
            if !sound {
                if let Some(quiet) = &silence {
                    while ms(samples - begin, rate) < pause_ms {
                        bytes.extend(quiet);
                        samples += u64::from(frame.samples);
                    }
                }
                starts_ms.push(ms(samples, rate));
                sound = true;
            }
            bytes.extend(data);
            samples += u64::from(frame.samples);
            let mut quiet = vec![0; frame.length];
            quiet[..4].copy_from_slice(&data[..4]);
            quiet[1] |= 1; // no checksum
            silence = Some(quiet);
        }
        if !sound {
            return None;
        }
    }
    Some(Joined {
        bytes,
        starts_ms,
        duration_ms: ms(samples, rate),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wav(seconds: u32) -> Vec<u8> {
        let (rate, data_len) = (8000u32, 8000 * seconds * 2);
        let mut out = b"RIFF".to_vec();
        out.extend((36 + data_len).to_le_bytes());
        out.extend(b"WAVEfmt ");
        out.extend(16u32.to_le_bytes());
        out.extend([1, 0, 1, 0]);
        out.extend(rate.to_le_bytes());
        out.extend((rate * 2).to_le_bytes());
        out.extend([2, 0, 16, 0]);
        out.extend(b"data");
        out.extend(data_len.to_le_bytes());
        out.resize(out.len() + data_len as usize, 0);
        out
    }

    #[test]
    fn length_and_type_come_from_the_bytes() {
        let file = inspect(wav(3)).unwrap();
        assert_eq!((file.mime_type, file.extension), ("audio/wav", "wav"));
        assert_eq!(file.duration_ms, 3000);
        assert!(inspect(wav(0)).is_none());
        assert!(inspect(b"<html>not audio</html>".to_vec()).is_none());
        assert!(inspect(b"ID3 but nothing after it".to_vec()).is_none());
    }

    /// Half a second of 44.1 kHz mono at 128 kbit/s, with tags and a frame about the file in front.
    fn mp3(rate_bits: u8) -> Vec<u8> {
        let frame = |first: &[u8]| {
            let mut data = vec![0u8; 417];
            data[..4].copy_from_slice(&[0xFF, 0xFB, 0x90 | rate_bits << 2, 0xC4]);
            data[21..21 + first.len()].copy_from_slice(first);
            data
        };
        let mut out = b"ID3\x04\0\0\0\0\0\x05extra".to_vec();
        out.extend(frame(b"Xing"));
        (0..19).for_each(|_| out.extend(frame(b"")));
        out
    }

    #[test]
    fn recordings_are_joined_with_a_pause_and_a_true_length() {
        let joined = join_mp3(&[mp3(0), mp3(0)], 400).unwrap();
        // 19 frames of 1152 samples each, and 16 without sound.
        assert_eq!(joined.starts_ms, [0, 914]);
        assert_eq!(joined.duration_ms, 1410);
        assert_eq!(joined.bytes.len(), (19 + 16 + 19) * 417);
        let file = inspect(joined.bytes).unwrap();
        assert!(file.duration_ms.abs_diff(joined.duration_ms) <= 1);
        assert!(join_mp3(&[mp3(0), b"not audio at all".to_vec()], 0).is_none());
        assert!(join_mp3(&[mp3(0), mp3(2)], 0).is_none());
    }
}
