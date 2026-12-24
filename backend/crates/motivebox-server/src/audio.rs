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
}
