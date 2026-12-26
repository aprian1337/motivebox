//! Stories in which characters speak for themselves.
//!
//! The script of a story is plain text. A line such as `@Kiki: Who is there?` is spoken by Kiki, a
//! line that starts with `> ` is something that happens without a word, and every other line belongs
//! to the narrator. Marks and actions are never spoken.

use std::collections::HashSet;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use utoipa::ToSchema;

use crate::chapters::heading;
use crate::domain::WordCue;
use crate::providers::SpokenLine;
use crate::retime::word_positions;

pub const MAX_CAST: usize = 8;
pub const MAX_NAME_CHARS: usize = 30;
pub const MAX_ABOUT_CHARS: usize = 400;
/// A voice that is moved further than this sounds like a machine.
pub const MAX_PITCH: i8 = 6;
/// The pace of a voice, in percent of its usual one.
pub const PACES: std::ops::RangeInclusive<u8> = 80..=130;
/// The voices of our own server, and what they sound like. The words follow measurements of their
/// pitch, tempo and brightness.
pub const VOICES: [(&str, &str); 10] = [
    ("m1", "man, light and lively, goes up and down a lot"),
    ("m2", "man, very deep and even"),
    ("m3", "man, medium, quick and clear"),
    ("m4", "man, medium, soft and dark"),
    ("m5", "man, very deep, slow and warm"),
    ("f1", "woman, medium, calm, for telling"),
    ("f2", "woman, high and lively, young"),
    ("f3", "woman, low, slow and grown up"),
    ("f4", "woman, high, quick and bright"),
    ("f5", "woman, low, warm and expressive"),
];
/// Who tells a story when nobody chose.
const NARRATOR_VOICE: &str = "f1";

/// How somebody sounds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
pub struct Voice {
    /// One of the voices of our own server, `m1` to `m5` and `f1` to `f5`.
    pub voice: String,
    /// Semitones up for somebody small, down for somebody big. From -6 to 6.
    #[serde(default)]
    pub pitch: i8,
    /// How quickly they talk, in percent. From 80 to 130.
    #[serde(default = "usual_pace")]
    pub pace: u8,
}

fn usual_pace() -> u8 {
    100
}

impl Voice {
    pub fn of(voice: &str) -> Self {
        Self {
            voice: voice.to_string(),
            pitch: 0,
            pace: usual_pace(),
        }
    }

    fn mended(mut self) -> Self {
        if !VOICES.iter().any(|(id, _)| *id == self.voice) {
            self.voice = NARRATOR_VOICE.to_string();
        }
        self.pitch = self.pitch.clamp(-MAX_PITCH, MAX_PITCH);
        self.pace = self.pace.clamp(*PACES.start(), *PACES.end());
        self
    }
}

/// Somebody who speaks in a story.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
pub struct Character {
    /// As it is written in front of their lines.
    pub name: String,
    /// What they look like and how they are.
    #[serde(default)]
    pub about: String,
    #[serde(flatten)]
    pub sound: Voice,
}

/// Everybody who can be heard in a story.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
pub struct Cast {
    pub narrator: Voice,
    pub characters: Vec<Character>,
}

impl Default for Cast {
    fn default() -> Self {
        Self {
            narrator: Voice::of(NARRATOR_VOICE),
            characters: vec![],
        }
    }
}

fn same_name(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}

impl Cast {
    pub fn find(&self, name: &str) -> Option<&Character> {
        self.characters.iter().find(|c| same_name(&c.name, name))
    }

    pub fn check(&self) -> Result<(), String> {
        if self.characters.len() > MAX_CAST {
            return Err(format!("a story has at most {MAX_CAST} characters"));
        }
        let mut names = HashSet::new();
        for character in &self.characters {
            let name = character.name.trim();
            if name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
                return Err(format!(
                    "give every character a name of at most {MAX_NAME_CHARS} characters"
                ));
            }
            if name.contains([':', '\n', '@']) {
                return Err("a name has no colon and no @ in it".to_string());
            }
            if !names.insert(name.to_lowercase()) {
                return Err(format!("two characters are called {name}"));
            }
            if character.about.chars().count() > MAX_ABOUT_CHARS {
                return Err(format!(
                    "describe {name} in at most {MAX_ABOUT_CHARS} characters"
                ));
            }
        }
        let sounds = self.characters.iter().map(|c| &c.sound);
        for sound in sounds.chain([&self.narrator]) {
            if *sound != sound.clone().mended() {
                return Err(
                    "a voice is m1 to m5 or f1 to f5, its pitch -6 to 6 and its pace 80 to 130"
                        .to_string(),
                );
            }
        }
        Ok(())
    }

    /// What a model or an older version wrote, made to fit.
    pub fn mended(mut self) -> Self {
        let mut names = HashSet::new();
        self.characters = self
            .characters
            .into_iter()
            .map(|c| Character {
                name: clean_name(&c.name),
                about: c.about.trim().chars().take(MAX_ABOUT_CHARS).collect(),
                sound: c.sound.mended(),
            })
            .filter(|c| !c.name.is_empty() && names.insert(c.name.to_lowercase()))
            .take(MAX_CAST)
            .collect();
        self.narrator = self.narrator.mended();
        self
    }

    /// Gives everybody who speaks in the script and is not in the cast yet a voice that nobody has.
    pub fn with_speakers_of(mut self, script: &str) -> Self {
        for (by, _) in said(script) {
            let Some(name) = by.map(clean_name).filter(|name| self.find(name).is_none()) else {
                continue;
            };
            if self.characters.len() == MAX_CAST {
                break;
            }
            let uses = |id: &str| {
                let narrator = usize::from(self.narrator.voice == id);
                narrator
                    + self
                        .characters
                        .iter()
                        .filter(|c| c.sound.voice == id)
                        .count()
            };
            let free = VOICES
                .iter()
                .map(|(id, _)| *id)
                .min_by_key(|id| uses(id))
                .unwrap_or(NARRATOR_VOICE);
            let sound = Voice::of(free);
            self.characters.push(Character {
                name,
                about: String::new(),
                sound,
            });
        }
        self
    }

    /// Everybody as whoever draws or writes them reads it.
    pub fn described(&self) -> String {
        self.characters
            .iter()
            .map(|c| {
                let about = if c.about.is_empty() {
                    "decide what suits their lines"
                } else {
                    c.about.as_str()
                };
                format!("- {}: {about}\n", c.name)
            })
            .collect()
    }

    fn sound_of(&self, by: Option<&str>) -> &Voice {
        by.and_then(|name| self.find(name))
            .map_or(&self.narrator, |c| &c.sound)
    }
}

fn clean_name(name: &str) -> String {
    let plain: String = name
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .filter(|c| !matches!(c, ':' | '@' | '#'))
        .collect();
    let short: String = plain.trim().chars().take(MAX_NAME_CHARS).collect();
    short.trim().to_string()
}

/// One line of a script.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Line<'a> {
    Said {
        /// Absent for the narrator.
        by: Option<&'a str>,
        text: &'a str,
    },
    /// Something happens and nobody speaks.
    Action(&'a str),
}

pub fn read_line(line: &str) -> Line<'_> {
    let bare = line.trim_start();
    if let Some(action) = bare.strip_prefix("> ") {
        return Line::Action(action.trim());
    }
    let marked = bare.strip_prefix('@').and_then(|rest| {
        let (name, text) = rest.split_once(':')?;
        let fits = (1..=MAX_NAME_CHARS).contains(&name.trim().chars().count());
        fits.then_some((name.trim(), text))
    });
    match marked {
        Some((name, text)) => Line::Said {
            by: Some(name),
            text: text.trim_start(),
        },
        None => Line::Said {
            by: None,
            text: line,
        },
    }
}

/// The words of a line without its mark. None for an action.
pub(crate) fn said_in(line: &str) -> Option<&str> {
    match read_line(line) {
        Line::Said { text, .. } => Some(text),
        Line::Action(_) => None,
    }
}

/// Whether a line needs its mark taken off before anybody speaks it.
pub(crate) fn is_marked(line: &str) -> bool {
    !matches!(read_line(line), Line::Said { by: None, .. })
}

/// Who says what, without titles, actions and empty lines.
fn said(script: &str) -> impl Iterator<Item = (Option<&str>, &str)> {
    script
        .lines()
        .filter(|line| heading(line).is_none())
        .filter_map(|line| match read_line(line) {
            Line::Said { by, text } if !text.trim().is_empty() => Some((by, text)),
            _ => None,
        })
}

pub fn has_speakers(script: &str) -> bool {
    said(script).any(|(by, _)| by.is_some())
}

/// Everything besides the words that decides how a story sounds. Another voice needs another
/// recording, even when no word changed.
pub fn sound_of_script(script: &str, cast: &Cast) -> String {
    said(script)
        .map(|(by, text)| {
            let Voice { voice, pitch, pace } = cast.sound_of(by);
            let name = by.unwrap_or_default().to_lowercase();
            format!("{name}|{voice}|{pitch}|{pace}|{}\n", text.trim())
        })
        .collect()
}

/// How long the picture speaks alone while something happens.
fn action_ms(action: &str) -> u32 {
    (900 + 130 * action.split_whitespace().count() as u32).clamp(1200, 3200)
}

const NEXT_LINE_MS: u32 = 200;
const NEXT_SPEAKER_MS: u32 = 300;
const NEXT_CHAPTER_MS: u32 = 700;

/// The lines of a story as its voices say them, in recordings of at most `max_chars`. What happens
/// without words is silence before the next line, or after the last one.
pub fn recordings(script: &str, cast: &Cast, max_chars: usize) -> Vec<Vec<SpokenLine>> {
    let mut lines: Vec<SpokenLine> = Vec::new();
    let mut pause = 0;
    let mut last: Option<Option<String>> = None;
    for line in script.lines() {
        if heading(line).is_some() {
            pause = if lines.is_empty() { 0 } else { NEXT_CHAPTER_MS };
            continue;
        }
        match read_line(line) {
            Line::Action(action) => pause += action_ms(action),
            Line::Said { text, .. } if text.trim().is_empty() => {}
            Line::Said { by, text } => {
                let by = by.map(str::to_lowercase);
                let breath = match &last {
                    None => 0,
                    Some(before) if *before == by => NEXT_LINE_MS,
                    Some(_) => NEXT_SPEAKER_MS,
                };
                let sound = cast.sound_of(by.as_deref());
                lines.push(SpokenLine {
                    text: text.trim().to_string(),
                    voice_id: sound.voice.clone(),
                    pitch: sound.pitch,
                    speed: f32::from(sound.pace) / 100.0,
                    pause_ms: pause.max(breath),
                });
                (pause, last) = (0, Some(by));
            }
        }
    }
    if pause > 0 && !lines.is_empty() {
        lines.push(SpokenLine {
            text: String::new(),
            voice_id: cast.narrator.voice.clone(),
            pitch: 0,
            speed: 1.0,
            pause_ms: pause,
        });
    }
    let mut parts: Vec<Vec<SpokenLine>> = vec![vec![]];
    let mut chars = 0;
    for line in lines {
        let more = line.text.chars().count();
        // Silence at the end stays with the words before it.
        if chars > 0 && more > 0 && chars + more > max_chars {
            parts.push(vec![]);
            chars = 0;
        }
        chars += more;
        if let Some(part) = parts.last_mut() {
            part.push(line);
        }
    }
    parts
}

/// Writes on every word who says it. Words that were read from exactly this script need no guess;
/// in others a speaker starts where most of the words around agree.
pub fn name_speakers(script: &str, words: &mut [WordCue]) {
    if !has_speakers(script) {
        return;
    }
    let lines: Vec<(Option<&str>, &str)> = said(script).collect();
    let mut written = 0;
    let starts: Vec<usize> = lines
        .iter()
        .map(|(_, text)| {
            let start = written;
            written += text.split_whitespace().count();
            start
        })
        .collect();
    let starts = if written == words.len() {
        starts
    } else {
        let text: Vec<&str> = lines.iter().map(|(_, text)| *text).collect();
        word_positions(&text.join(" "), words, &starts)
    };
    for (i, (by, _)) in lines.iter().enumerate() {
        let end = starts.get(i + 1).copied().unwrap_or(words.len());
        for word in words
            .get_mut(starts[i]..end.max(starts[i]))
            .unwrap_or(&mut [])
        {
            word.speaker = by.map(str::to_string);
        }
    }
}

/// A silence longer than this was meant.
const BEAT_MS: u32 = 1100;

/// The script that these words were read from, with a mark on every change of speaker. A long
/// silence is written as an action without words for it.
pub fn script_of(words: &[WordCue]) -> String {
    let marked = words.iter().any(|w| w.speaker.is_some());
    let mut script = String::new();
    let mut before: Option<&WordCue> = None;
    for word in words {
        let silent = before.is_some_and(|b| word.start_ms.saturating_sub(b.end_ms) >= BEAT_MS);
        if marked && silent {
            script.push_str("\n\n> …");
        }
        if marked && (silent || before.is_none_or(|b| b.speaker != word.speaker)) {
            if before.is_some() {
                script.push_str("\n\n");
            }
            if let Some(name) = &word.speaker {
                script.push_str(&format!("@{name}: "));
            }
        } else if before.is_some() {
            script.push(' ');
        }
        script.push_str(word.word.trim());
        before = Some(word);
    }
    script
}

/// The words `range` with their numbers, by who says them, and what happens in between.
pub fn numbered(script: &str, words: &[WordCue], range: std::ops::Range<usize>) -> String {
    let mut written = 0;
    let mut actions: Vec<(usize, &str)> = Vec::new();
    let mut plain: Vec<&str> = Vec::new();
    for line in script.lines().filter(|line| heading(line).is_none()) {
        match read_line(line) {
            Line::Action(action) => actions.push((written, action)),
            Line::Said { text, .. } => {
                written += text.split_whitespace().count();
                plain.push(text);
            }
        }
    }
    let at: Vec<usize> = actions.iter().map(|(at, _)| *at).collect();
    let at = if written == words.len() {
        at
    } else {
        word_positions(&plain.join(" "), words, &at)
    };
    let happens = |i: usize| -> String {
        at.iter()
            .zip(&actions)
            .filter(|(at, _)| **at == i)
            .map(|(_, (_, action))| format!("\n(nobody speaks: {action})"))
            .collect()
    };
    let mut text = String::new();
    let mut before: Option<&Option<String>> = None;
    for i in range.clone() {
        let Some(word) = words.get(i) else { break };
        let action = happens(i);
        if before != Some(&word.speaker) || !action.is_empty() {
            let name = word.speaker.as_deref().unwrap_or("narrator");
            text.push_str(&format!("{action}\n[{name}]"));
        }
        text.push_str(&format!(" {i}:{}", word.word));
        before = Some(&word.speaker);
    }
    if range.end >= words.len() {
        text.push_str(&happens(words.len()));
    }
    text.trim().to_string()
}

/// A story as the model writes it.
#[derive(Debug, Clone, Deserialize)]
pub struct StoryDraft {
    pub narrator: Voice,
    pub characters: Vec<Character>,
    pub lines: Vec<DraftLine>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DraftLine {
    pub kind: LineKind,
    /// The name of the character. Only for `say`.
    pub who: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LineKind {
    Say,
    Narrate,
    Action,
}

pub fn lines_schema() -> Value {
    json!({
        "type": "array",
        "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind", "who", "text"],
            "properties": {
                "kind": { "type": "string", "enum": ["say", "narrate", "action"] },
                "who": { "type": ["string", "null"] },
                "text": { "type": "string" }
            }
        }
    })
}

pub fn cast_schema() -> (Value, Value) {
    let ids: Vec<&str> = VOICES.iter().map(|(id, _)| *id).collect();
    let voice = json!({ "type": "string", "enum": ids });
    let number = json!({ "type": "integer" });
    let narrator = json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["voice", "pitch", "pace"],
        "properties": { "voice": voice, "pitch": number, "pace": number }
    });
    let characters = json!({
        "type": "array",
        "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["name", "about", "voice", "pitch", "pace"],
            "properties": {
                "name": { "type": "string" },
                "about": { "type": "string" },
                "voice": voice, "pitch": number, "pace": number
            }
        }
    });
    (narrator, characters)
}

/// Writes lines down the way a script keeps them. Somebody who is not in the cast is narrated.
pub fn write_lines(lines: &[DraftLine], cast: &Cast) -> String {
    let mut script: Vec<String> = Vec::new();
    for line in lines {
        let text = line.text.split_whitespace().collect::<Vec<_>>().join(" ");
        let text = text.trim_start_matches(['#', '>', '@']).trim();
        if text.is_empty() {
            continue;
        }
        let who = line.who.as_deref().and_then(|name| cast.find(name));
        script.push(match (line.kind, who) {
            (LineKind::Action, _) => format!("> {text}"),
            (LineKind::Say, Some(who)) => format!("@{}: {text}", who.name),
            _ => text.to_string(),
        });
    }
    script.join("\n\n")
}

/// The voices to choose from, for whoever casts a story.
pub fn voice_list() -> String {
    VOICES
        .iter()
        .map(|(id, sound)| format!("- {id}: {sound}\n"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chapters::spoken;

    const SCRIPT: &str = "Malam itu listrik mati.\n\n> Pintu berderit pelan\n\n\
        @Kiki: Siapa di sana?\n\n@Bimo: Aku. Bawa mi.\n\n> Kiki memeluk Bimo";

    fn heard(text: &str) -> Vec<WordCue> {
        (0..)
            .zip(text.split_whitespace())
            .map(|(i, word)| WordCue {
                word: word.to_string(),
                start_ms: i * 400,
                end_ms: i * 400 + 300,
                ..WordCue::default()
            })
            .collect()
    }

    fn cast() -> Cast {
        let mut cast = Cast::default().with_speakers_of(SCRIPT);
        cast.characters[0].sound.pitch = 4;
        cast
    }

    #[test]
    fn only_words_are_spoken() {
        assert_eq!(
            heard(&spoken(SCRIPT)).len(),
            heard("Malam itu listrik mati. Siapa di sana? Aku. Bawa mi.").len()
        );
        assert!(!spoken(SCRIPT).contains("Kiki"));
        // An address and a figure are not marks.
        for plain in ["Mail me @ noon: now", "@", "5 > 3 is true"] {
            assert_eq!(spoken(plain), plain);
        }
    }

    #[test]
    fn everybody_gets_a_voice_of_their_own() {
        let cast = cast();
        assert_eq!(cast.characters.len(), 2);
        assert_ne!(
            cast.characters[0].sound.voice,
            cast.characters[1].sound.voice
        );
        assert_eq!(cast.check(), Ok(()));
        assert_eq!(cast.clone().with_speakers_of(SCRIPT), cast);
        assert_eq!(cast.clone().mended(), cast);

        let mut twice = cast.clone();
        twice.characters[1].name = "KIKI".to_string();
        assert!(twice.check().is_err());
        assert_eq!(twice.mended().characters.len(), 1);
    }

    #[test]
    fn a_story_is_recorded_line_by_line_with_silence_for_actions() {
        let cast = cast();
        let [part] = recordings(SCRIPT, &cast, 1000).try_into().unwrap();
        let texts: Vec<&str> = part.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(
            texts,
            [
                "Malam itu listrik mati.",
                "Siapa di sana?",
                "Aku. Bawa mi.",
                ""
            ]
        );
        assert_eq!((part[0].pause_ms, part[1].pitch), (0, 4));
        assert!(part[1].pause_ms >= 1200 && part[3].pause_ms >= 1200);
        assert_eq!(part[2].pause_ms, NEXT_SPEAKER_MS);
        let parts = recordings(SCRIPT, &cast, 30);
        assert_eq!(parts.len(), 2);
        assert_eq!(parts[1].len(), 3);
    }

    #[test]
    fn another_voice_sounds_different_and_an_action_does_not() {
        let cast = cast();
        let mut other = cast.clone();
        other.characters[1].sound.pitch = -2;
        assert_ne!(
            sound_of_script(SCRIPT, &cast),
            sound_of_script(SCRIPT, &other)
        );
        let quieter = SCRIPT.replace("> Kiki memeluk Bimo", "");
        assert_eq!(
            sound_of_script(SCRIPT, &cast),
            sound_of_script(&quieter, &cast)
        );
    }

    #[test]
    fn words_know_who_says_them_also_after_a_slip() {
        let mut words = heard(&spoken(SCRIPT));
        name_speakers(SCRIPT, &mut words);
        assert_eq!(words[3].speaker, None);
        assert_eq!(words[4].speaker.as_deref(), Some("Kiki"));
        assert_eq!(words[9].speaker.as_deref(), Some("Bimo"));

        let mut slipped = heard("Malam itu listriknya mati total. Siapa di sana? Aku. Bawa mi.");
        name_speakers(SCRIPT, &mut slipped);
        assert_eq!(slipped[5].speaker.as_deref(), Some("Kiki"));
        assert_eq!(slipped[8].speaker.as_deref(), Some("Bimo"));

        let mut plain = heard("No marks here.");
        name_speakers("No marks here.", &mut plain);
        assert!(plain.iter().all(|w| w.speaker.is_none()));
    }

    #[test]
    fn a_script_comes_back_from_its_words() {
        let mut words = heard(&spoken(SCRIPT));
        name_speakers(SCRIPT, &mut words);
        for word in &mut words[4..] {
            word.start_ms += 1500;
            word.end_ms += 1500;
        }
        assert_eq!(
            script_of(&words),
            "Malam itu listrik mati.\n\n> …\n\n@Kiki: Siapa di sana?\n\n@Bimo: Aku. Bawa mi."
        );
        assert_eq!(script_of(&heard("Just one voice.")), "Just one voice.");
    }

    #[test]
    fn the_planner_sees_who_speaks_and_what_happens() {
        let mut words = heard(&spoken(SCRIPT));
        name_speakers(SCRIPT, &mut words);
        assert_eq!(
            numbered(SCRIPT, &words, 0..words.len()),
            "[narrator] 0:Malam 1:itu 2:listrik 3:mati.\n(nobody speaks: Pintu berderit pelan)\n\
             [Kiki] 4:Siapa 5:di 6:sana?\n[Bimo] 7:Aku. 8:Bawa 9:mi.\n\
             (nobody speaks: Kiki memeluk Bimo)"
        );
        assert!(numbered(SCRIPT, &words, 7..10).starts_with("[Bimo] 7:Aku."));
    }

    #[test]
    fn a_draft_becomes_a_script() {
        let line = |kind, who: Option<&str>, text: &str| DraftLine {
            kind,
            who: who.map(str::to_string),
            text: text.to_string(),
        };
        let script = write_lines(
            &[
                line(LineKind::Narrate, None, "Malam\nitu."),
                line(LineKind::Action, None, "Hujan"),
                line(LineKind::Say, Some("kiki"), "Halo?"),
                line(LineKind::Say, Some("Nobody"), "Hm."),
                line(LineKind::Say, Some("Bimo"), " "),
            ],
            &cast(),
        );
        assert_eq!(script, "Malam itu.\n\n> Hujan\n\n@Kiki: Halo?\n\nHm.");
    }
}
