use crate::domain::WordCue;
use crate::error::{MotiveboxError, Result};

/// Converts ElevenLabs character-level timestamp arrays into clean word-level caption cues.
pub fn chars_to_word_cues(
    characters: &[String],
    start_seconds: &[f64],
    end_seconds: &[f64],
) -> Result<Vec<WordCue>> {
    if characters.len() != start_seconds.len() || characters.len() != end_seconds.len() {
        return Err(MotiveboxError::Validation(format!(
            "timestamp array length mismatch: chars={}, starts={}, ends={}",
            characters.len(),
            start_seconds.len(),
            end_seconds.len()
        )));
    }

    let mut cues = Vec::new();
    let mut current_word = String::new();
    let mut word_start_ms: Option<u32> = None;
    let mut word_end_ms: u32 = 0;

    for ((ch, &start_s), &end_s) in characters
        .iter()
        .zip(start_seconds.iter())
        .zip(end_seconds.iter())
    {
        if ch.trim().is_empty() {
            if let Some(start_ms) = word_start_ms.take() {
                cues.push(WordCue {
                    word: std::mem::take(&mut current_word),
                    start_ms,
                    end_ms: word_end_ms.max(start_ms),
                    emphasis: false,
                    speaker: None,
                });
            }
            continue;
        }

        let start_ms = (start_s.max(0.0) * 1000.0).round() as u32;
        let end_ms = (end_s.max(0.0) * 1000.0).round() as u32;

        if word_start_ms.is_none() {
            word_start_ms = Some(start_ms);
        }
        current_word.push_str(ch);
        word_end_ms = end_ms;
    }

    if let Some(start_ms) = word_start_ms {
        cues.push(WordCue {
            word: current_word,
            start_ms,
            end_ms: word_end_ms.max(start_ms),
            emphasis: false,
            speaker: None,
        });
    }

    Ok(cues)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_bahasa_indonesia_character_timestamps_to_word_cues() {
        let chars: Vec<String> = "Kenapa otot?".chars().map(|c| c.to_string()).collect();
        let starts = vec![
            0.10, 0.15, 0.20, 0.26, 0.32, 0.38, // Kenapa
            0.44, // space
            0.50, 0.56, 0.62, 0.68, 0.74, // otot?
        ];
        let ends = vec![
            0.15, 0.20, 0.26, 0.32, 0.38, 0.44, 0.50, 0.56, 0.62, 0.68, 0.74, 0.82,
        ];

        let cues = chars_to_word_cues(&chars, &starts, &ends).expect("valid alignment");
        assert_eq!(
            cues,
            vec![
                WordCue {
                    word: "Kenapa".to_string(),
                    start_ms: 100,
                    end_ms: 440,
                    emphasis: false,
                    speaker: None,
                },
                WordCue {
                    word: "otot?".to_string(),
                    start_ms: 500,
                    end_ms: 820,
                    emphasis: false,
                    speaker: None,
                },
            ]
        );
    }

    #[test]
    fn rejects_mismatched_timestamp_array_lengths() {
        let chars = vec!["a".to_string(), "b".to_string()];
        let err = chars_to_word_cues(&chars, &[0.0], &[0.1, 0.2]).unwrap_err();
        assert!(err.to_string().contains("mismatch"));
    }
}
