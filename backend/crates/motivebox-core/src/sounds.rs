//! The sounds that a film can use, and how AI lays them over a whole film at once.

use std::collections::{BTreeMap, HashMap};
use std::fmt::Write;
use std::sync::LazyLock;

use serde::Deserialize;
use serde_json::{Value, json};

use crate::film::ms;
use crate::scene_dsl::{
    MAX_SOUND_LAYERS, MAX_SOUNDS_PER_SCENE, SceneDocumentV1, SceneSound, Silence, SoundLayer,
    SoundWave,
};

/// A sound from `assets/audio/sfx`, as `scripts/dev/sounds/make-library.mjs` describes it.
#[derive(Debug, Deserialize)]
pub struct LibrarySound {
    pub id: String,
    pub group: String,
    pub about: String,
    /// Which recording of the same thing it is.
    pub take: Option<u32>,
    /// From its start to the instant that belongs on what is seen.
    pub hit_ms: u32,
    pub ms: u32,
}

static LIBRARY: LazyLock<Vec<LibrarySound>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("sound_library.json")).expect("the library is valid")
});
static BY_NAME: LazyLock<HashMap<&str, &LibrarySound>> =
    LazyLock::new(|| LIBRARY.iter().map(|s| (s.id.as_str(), s)).collect());

pub fn library_sound(name: &str) -> Option<&'static LibrarySound> {
    BY_NAME.get(name).copied()
}

/// What is wrong with a sound of a scene.
pub fn problem(sound: &SceneSound) -> Option<String> {
    let layers_fit = sound.layers.len() <= MAX_SOUND_LAYERS
        && sound.layers.iter().all(|layer| {
            [layer.from_hz, layer.to_hz]
                .iter()
                .all(|hz| (20..=12_000).contains(hz))
                && (5..=10_000).contains(&layer.length_ms)
                && layer.at_ms <= 10_000
                && layer.level_pct <= 100
        });
    if !(-30..=0).contains(&sound.level_db) {
        Some("its level goes from -30 to 0 dB".to_string())
    } else if sound
        .speed_pct
        .is_some_and(|speed| !(25..=400).contains(&speed))
    {
        Some("its speed goes from 25 to 400 percent".to_string())
    } else if sound
        .length_ms
        .is_some_and(|length| !(50..=60_000).contains(&length))
    {
        Some("it lasts between 50 ms and a minute".to_string())
    } else if !layers_fit {
        Some("one of its layers is out of range".to_string())
    } else if sound.layers.is_empty() && library_sound(&sound.sound).is_none() {
        Some(format!("the library has no \"{}\"", sound.sound))
    } else {
        None
    }
}

/// The names alone, for somebody who changes one of them.
pub fn library_names() -> String {
    listed(|text, first, takes| {
        let _ = write!(text, "`{}`{takes}, ", first.id);
    })
}

/// How to lay the sounds of a film, with everything there is to choose from.
pub fn sound_guide() -> String {
    let library = listed(|text, first, takes| {
        let seconds = f64::from(first.ms) / 1000.0;
        let _ = writeln!(
            text,
            "- {}{takes} ({seconds:.1} s): {}",
            first.id, first.about
        );
    });
    format!(
        "{}\n# The library\n\nWhere a line ends its name with takes, each number is another recording \
         of the same thing.\n{library}",
        include_str!("sound_guide.md")
    )
}

/// The library by group, with the takes of one thing together.
fn listed(line: impl Fn(&mut String, &LibrarySound, String)) -> String {
    let mut groups: BTreeMap<&str, String> = BTreeMap::new();
    for (i, sound) in LIBRARY.iter().enumerate() {
        if sound.take.is_some_and(|take| take > 1) {
            continue;
        }
        let takes = LIBRARY[i + 1..]
            .iter()
            .take_while(|next| next.take.is_some_and(|take| take > 1))
            .count();
        let takes = match takes {
            0 => String::new(),
            more => format!(" to _{}", more + 1),
        };
        line(groups.entry(&sound.group).or_default(), sound, takes);
    }
    groups
        .into_iter()
        .map(|(group, sounds)| format!("\n{group}:\n{sounds}\n"))
        .collect()
}

#[derive(Debug, Clone, Deserialize)]
struct LayerDraft {
    wave: SoundWave,
    from_hz: f64,
    to_hz: f64,
    at_ms: f64,
    length_ms: f64,
    attack_ms: f64,
    level_pct: f64,
}

#[derive(Debug, Clone, Deserialize)]
struct SoundDraft {
    sound: String,
    second: f64,
    level_db: f64,
    speed_pct: f64,
    length: Option<f64>,
    layers: Vec<LayerDraft>,
    why: String,
}

#[derive(Debug, Clone, Deserialize)]
struct SilenceDraft {
    second: f64,
    length: f64,
}

/// The sounds of a film as the model writes them, counted from the start of the film.
#[derive(Debug, Clone, Deserialize)]
pub struct SoundtrackDraft {
    pub idea: String,
    sounds: Vec<SoundDraft>,
    silences: Vec<SilenceDraft>,
}

/// What a scene hears.
#[derive(Debug, Clone, PartialEq)]
pub struct SceneTrack {
    pub scene_id: String,
    pub sounds: Vec<SceneSound>,
    pub silence: Option<Silence>,
}

/// A number from a model, inside its bounds.
fn within(value: f64, low: f64, high: f64) -> f64 {
    if value.is_finite() {
        value.clamp(low, high).round()
    } else {
        low
    }
}

impl LayerDraft {
    fn layer(&self) -> SoundLayer {
        SoundLayer {
            wave: self.wave,
            from_hz: within(self.from_hz, 20.0, 12_000.0) as u16,
            to_hz: within(self.to_hz, 20.0, 12_000.0) as u16,
            at_ms: within(self.at_ms, 0.0, 10_000.0) as u16,
            length_ms: within(self.length_ms, 5.0, 10_000.0) as u16,
            attack_ms: within(self.attack_ms, 0.0, 10_000.0) as u16,
            level_pct: within(self.level_pct, 0.0, 100.0) as u8,
        }
    }
}

impl SoundDraft {
    fn known(&self) -> bool {
        !self.layers.is_empty() || library_sound(&self.sound).is_some()
    }

    fn speed(&self) -> f64 {
        within(self.speed_pct, 25.0, 400.0)
    }

    /// Where it has to start in the film to land when it should.
    fn starts_ms(&self) -> u32 {
        let lead = if self.layers.is_empty() {
            library_sound(&self.sound).map_or(0, |sound| sound.hit_ms)
        } else {
            0
        };
        ms(self.second).saturating_sub((f64::from(lead) * 100.0 / self.speed()) as u32)
    }

    fn in_scene(&self, scene_start_ms: u32) -> SceneSound {
        let speed = self.speed() as u16;
        SceneSound {
            sound: self.sound.chars().take(60).collect(),
            at_ms: self.starts_ms() - scene_start_ms,
            level_db: within(self.level_db, -30.0, 0.0) as i8,
            speed_pct: (speed != 100).then_some(speed),
            length_ms: self
                .length
                .filter(|length| *length > 0.0)
                .map(|length| ms(length).clamp(50, 60_000)),
            layers: self
                .layers
                .iter()
                .take(MAX_SOUND_LAYERS)
                .map(LayerDraft::layer)
                .collect(),
        }
    }
}

impl SoundtrackDraft {
    pub fn schema() -> Value {
        let number = json!({ "type": "number" });
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["idea", "sounds", "silences"],
            "properties": {
                "idea": { "type": "string" },
                "sounds": { "type": "array", "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["why", "sound", "second", "level_db", "speed_pct", "length", "layers"],
                    "properties": {
                        "why": { "type": "string" },
                        "sound": { "type": "string" },
                        "second": number,
                        "level_db": number,
                        "speed_pct": number,
                        "length": { "type": ["number", "null"] },
                        "layers": { "type": "array", "items": {
                            "type": "object",
                            "additionalProperties": false,
                            "required": ["wave", "from_hz", "to_hz", "at_ms", "length_ms",
                                         "attack_ms", "level_pct"],
                            "properties": {
                                "wave": {
                                    "type": "string",
                                    "enum": ["sine", "triangle", "square", "saw", "noise"]
                                },
                                "from_hz": number,
                                "to_hz": number,
                                "at_ms": number,
                                "length_ms": number,
                                "attack_ms": number,
                                "level_pct": number
                            }
                        } }
                    }
                } },
                "silences": { "type": "array", "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["second", "length"],
                    "properties": { "second": number, "length": number }
                } }
            }
        })
    }

    /// The track of every scene in `doc`. Names that the library does not have are left out.
    pub fn tracks(&self, doc: &SceneDocumentV1) -> Vec<SceneTrack> {
        doc.scenes
            .iter()
            .map(|scene| {
                let from = scene.start_ms;
                let span = from..from + scene.duration_ms;
                let mut sounds: Vec<SceneSound> = self
                    .sounds
                    .iter()
                    .filter(|draft| draft.known() && span.contains(&draft.starts_ms()))
                    .map(|draft| draft.in_scene(from))
                    .collect();
                sounds.sort_by_key(|sound| sound.at_ms);
                sounds.truncate(MAX_SOUNDS_PER_SCENE);
                let silence = self
                    .silences
                    .iter()
                    .find(|it| span.contains(&ms(it.second)) && it.length > 0.0)
                    .map(|it| Silence {
                        at_ms: ms(it.second) - from,
                        for_ms: ms(it.length).clamp(100, 10_000),
                    });
                SceneTrack {
                    scene_id: scene.scene_id.clone(),
                    sounds,
                    silence,
                }
            })
            .collect()
    }

    /// The track in the order in which it is heard, with what somebody who cannot hear it should
    /// know. These are facts and no rules: the one who made it decides.
    pub fn listened_to(&self, doc: &SceneDocumentV1) -> String {
        let mut order: Vec<&SoundDraft> = self.sounds.iter().collect();
        order.sort_by(|a, b| a.second.total_cmp(&b.second));
        let mut text = String::new();
        let mut last: HashMap<&str, f64> = HashMap::new();
        let mut times: BTreeMap<&str, usize> = BTreeMap::new();
        for sound in &order {
            let _ = write!(
                text,
                "{:.2} s: {} at {} dB",
                sound.second, sound.sound, sound.level_db
            );
            if !sound.known() {
                text.push_str(" [NOT IN THE LIBRARY, so it is not heard]");
            }
            if let Some(before) = last.insert(&sound.sound, sound.second) {
                let _ = write!(text, ", the same as {:.1} s earlier", sound.second - before);
            }
            let _ = writeln!(text, " ({})", sound.why);
            *times.entry(&sound.sound).or_default() += 1;
        }
        let seconds = f64::from(doc.scenes.iter().map(|s| s.duration_ms).sum::<u32>()) / 1000.0;
        let _ = writeln!(
            text,
            "\n{} sounds in {seconds:.0} seconds, {} different ones.",
            order.len(),
            times.len()
        );
        let mut often: Vec<_> = times.into_iter().filter(|(_, times)| *times > 2).collect();
        often.sort_by_key(|(_, times)| std::cmp::Reverse(*times));
        for (name, times) in often {
            let _ = writeln!(text, "{name}: {times} times");
        }
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(sound: &str, second: f64) -> Value {
        json!({ "why": "w", "sound": sound, "second": second, "level_db": -12.4,
                "speed_pct": 100, "length": null, "layers": [] })
    }

    fn film() -> SceneDocumentV1 {
        let mut doc = crate::scene_dsl::tests::sample_doc_and_ctx().0;
        let mut second = doc.scenes[0].clone();
        doc.scenes.truncate(1);
        doc.scenes[0].start_ms = 0;
        doc.scenes[0].duration_ms = 3000;
        second.scene_id = "second".to_string();
        second.start_ms = 3000;
        second.duration_ms = 3000;
        doc.scenes.push(second);
        doc
    }

    #[test]
    fn the_guide_lists_every_sound() {
        let guide = sound_guide();
        assert!(LIBRARY.len() > 900);
        assert!(guide.contains("- real_dog_1 to _5"));
        assert!(guide.contains("- whoosh_fast_soft"));
        assert!(library_names().contains("`real_dog_1` to _5"));
        // One question has to have room for it.
        assert!(guide.len() < 70_000, "{}", guide.len());
    }

    #[test]
    fn a_sound_lands_when_it_should_whichever_scene_it_starts_in() {
        let riser = library_sound("riser_2s_soft").unwrap();
        let track: SoundtrackDraft = serde_json::from_value(json!({
            "idea": "",
            "sounds": [draft("riser_2s_soft", 3.5), draft("no_such_sound", 1.0), draft("pop", 4.0)],
            "silences": [{ "second": 3.2, "length": 1.0 }]
        }))
        .unwrap();
        let tracks = track.tracks(&film());
        assert_eq!(tracks[0].sounds.len(), 1);
        assert_eq!(tracks[0].sounds[0].at_ms, 3500 - riser.hit_ms);
        assert_eq!(tracks[0].sounds[0].level_db, -12);
        assert_eq!(tracks[0].silence, None);
        assert_eq!(tracks[1].sounds[0].sound, "pop");
        assert_eq!(tracks[1].silence.as_ref().unwrap().at_ms, 200);
        assert!(
            tracks
                .iter()
                .flat_map(|t| &t.sounds)
                .all(|s| problem(s).is_none())
        );
        assert!(track.listened_to(&film()).contains("NOT IN THE LIBRARY"));
    }

    #[test]
    fn a_computed_sound_needs_no_place_in_the_library() {
        let mut wish = draft("glass_whale", 1.0);
        wish["layers"] = json!([{ "wave": "sine", "from_hz": 5, "to_hz": 90000, "at_ms": 0,
            "length_ms": 700, "attack_ms": 20, "level_pct": 80 }]);
        let track: SoundtrackDraft =
            serde_json::from_value(json!({ "idea": "", "sounds": [wish], "silences": [] }))
                .unwrap();
        let sound = track.tracks(&film())[0].sounds[0].clone();
        assert_eq!(
            (sound.layers[0].from_hz, sound.layers[0].to_hz),
            (20, 12_000)
        );
        assert_eq!(problem(&sound), None);
        let unknown = SceneSound {
            layers: vec![],
            ..sound
        };
        assert!(problem(&unknown).is_some());
    }
}
