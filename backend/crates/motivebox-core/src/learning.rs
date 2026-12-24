//! Creative Learning: finds edits a creator makes again and again, and words them as changes to
//! the Project Identity. It only suggests. Nothing here applies a change.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use chrono::{DateTime, Utc};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use utoipa::ToSchema;
use uuid::Uuid;

/// The same edit in fewer episodes than this may be chance.
pub const MIN_EPISODES: usize = 3;
/// Only recent work counts, so an old habit cannot outvote a new one.
pub const EPISODES_COMPARED: usize = 12;
const MAX_WORDS_COMPARED: usize = 2_000;
const MAX_PHRASE_WORDS: usize = 3;
const MAX_RULE_CHARS: usize = 300;

/// One thing a creator changed in one episode: what was generated and what they made of it.
#[derive(Debug, Clone)]
pub struct Edit {
    pub video_id: Uuid,
    pub video_title: String,
    pub video_created_at: DateTime<Utc>,
    pub field: String,
    pub before: Value,
    pub after: Value,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SuggestionKind {
    /// A color or font of the look.
    Look,
    /// How captions start in a new episode.
    Captions,
    /// The music of a new episode.
    Music,
    /// A line for the writing rules.
    ScriptRule,
    /// The last line of every script.
    SignOff,
    /// A line for the scene rules.
    SceneRule,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct SuggestionEvidence {
    pub video_id: Uuid,
    pub video_title: String,
    pub before: String,
    pub after: String,
}

/// A change to the Project Identity that waits for the creator's answer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct IdentitySuggestion {
    /// The same edit always gives the same key.
    pub key: String,
    pub kind: SuggestionKind,
    /// The identity field that would change.
    pub field: String,
    /// What the identity says now. Null for a rule, which is added to the others.
    pub current: Value,
    pub proposed: Value,
    pub evidence: Vec<SuggestionEvidence>,
}

/// The parts of the current identity that suggestions are compared with.
#[derive(Debug, Clone, Default)]
pub struct IdentityNow {
    pub style: Value,
    pub storytelling: Value,
    pub rules: Value,
}

/// Caption and music settings that new episodes start with, inside the Storytelling Bible.
pub const EPISODE_DEFAULTS: &str = "episode_defaults";
pub const SCENE_RULES: &str = "scene_rules";
pub const TONE_RULES: &str = "tone_rules";
pub const SIGN_OFF: &str = "sign_off";

/// `edits` may come in any order. `answered_at` holds when each key was accepted or dismissed:
/// only episodes made after that can bring the same suggestion back.
pub fn suggest(
    edits: &[Edit],
    now: &IdentityNow,
    answered_at: &HashMap<String, DateTime<Utc>>,
) -> Vec<IdentitySuggestion> {
    let mut newest: Vec<(DateTime<Utc>, Uuid)> = edits
        .iter()
        .map(|e| (e.video_created_at, e.video_id))
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    newest.sort_unstable_by(|a, b| b.cmp(a));
    let recent: HashSet<Uuid> = newest
        .into_iter()
        .take(EPISODES_COMPARED)
        .map(|(_, id)| id)
        .collect();

    let mut found = Findings::default();
    for edit in edits.iter().filter(|e| recent.contains(&e.video_id)) {
        match edit.field.split_once('.') {
            Some(("style", name)) => {
                let current = now.style.get(name).cloned().unwrap_or(Value::Null);
                found.value(SuggestionKind::Look, name, current, edit);
            }
            Some(("captions", name)) => {
                let current = default_of(now, name).unwrap_or_else(|| edit.before.clone());
                found.value(SuggestionKind::Captions, name, current, edit);
            }
            Some(("audio", "bgm_asset_id")) => {
                let current =
                    default_of(now, "bgm_asset_id").unwrap_or_else(|| edit.before.clone());
                found.value(SuggestionKind::Music, "bgm_asset_id", current, edit);
            }
            Some(("scene", rest)) => found.scene(rest, edit),
            _ if edit.field == "script" => found.script(edit, now),
            _ => {}
        }
    }
    found.into_suggestions(now, answered_at)
}

fn default_of(now: &IdentityNow, name: &str) -> Option<Value> {
    now.storytelling
        .get(EPISODE_DEFAULTS)
        .and_then(|defaults| defaults.get(name))
        .cloned()
}

struct Candidate {
    kind: SuggestionKind,
    field: String,
    current: Value,
    proposed: Value,
    /// One line for each episode, however often the edit was made in it.
    episodes: BTreeMap<(DateTime<Utc>, Uuid), SuggestionEvidence>,
}

#[derive(Default)]
struct Findings {
    candidates: BTreeMap<String, Candidate>,
    /// How much longer or shorter each script became.
    lengths: Vec<(Edit, usize, usize)>,
}

impl Findings {
    fn add(&mut self, candidate: Candidate, edit: &Edit, before: String, after: String) {
        let key = format!(
            "{}:{}:{}",
            json!(candidate.kind).as_str().unwrap_or_default(),
            candidate.field,
            match &candidate.proposed {
                Value::String(text) => text.clone(),
                other => other.to_string(),
            }
        );
        self.candidates
            .entry(key)
            .or_insert(candidate)
            .episodes
            .entry((edit.video_created_at, edit.video_id))
            .or_insert(SuggestionEvidence {
                video_id: edit.video_id,
                video_title: edit.video_title.clone(),
                before,
                after,
            });
    }

    fn value(&mut self, kind: SuggestionKind, name: &str, current: Value, edit: &Edit) {
        // An episode that started from another value says nothing about the one in use.
        if edit.before != current || edit.after == current {
            return;
        }
        let candidate = Candidate {
            kind,
            field: name.to_string(),
            current,
            proposed: edit.after.clone(),
            episodes: BTreeMap::new(),
        };
        self.add(candidate, edit, plain(&edit.before), plain(&edit.after));
    }

    fn rule(
        &mut self,
        kind: SuggestionKind,
        rule: String,
        edit: &Edit,
        before: String,
        after: String,
    ) {
        let field = match kind {
            SuggestionKind::SceneRule => SCENE_RULES,
            SuggestionKind::SignOff => SIGN_OFF,
            _ => TONE_RULES,
        };
        let candidate = Candidate {
            kind,
            field: field.to_string(),
            current: Value::Null,
            proposed: Value::String(rule),
            episodes: BTreeMap::new(),
        };
        self.add(candidate, edit, before, after);
    }

    /// `rest` is `transition:sc_03`: what was changed, and in which scene.
    fn scene(&mut self, rest: &str, edit: &Edit) {
        let part = rest.split(':').next().unwrap_or_default();
        let (Some(before), Some(after)) = (edit.before.as_str(), edit.after.as_str()) else {
            return;
        };
        let (from, to) = (before.replace('_', " "), after.replace('_', " "));
        let rule = match part {
            "transition" => format!("Move between scenes with a {to} rather than a {from}."),
            "camera" => format!("Prefer a {to} camera over a {from} one."),
            "template" => format!("Prefer {after} scenes over {before} scenes."),
            _ => return,
        };
        self.rule(SuggestionKind::SceneRule, rule, edit, from, to);
    }

    fn script(&mut self, edit: &Edit, now: &IdentityNow) {
        let (Some(before), Some(after)) = (edit.before.as_str(), edit.after.as_str()) else {
            return;
        };
        let old = words(before);
        let new = words(after);
        if old.is_empty() || new.is_empty() {
            return;
        }
        let hunks = replaced(&old, &new);
        let kept = old.len() - hunks.iter().map(|(gone, _)| gone.len()).sum::<usize>();
        // A script that was written over tells nothing about single words.
        if kept * 2 >= old.len() {
            let mut seen = BTreeSet::new();
            for (gone, came) in &hunks {
                let small = |part: &[String]| part.len() <= MAX_PHRASE_WORDS;
                if gone.is_empty() || !small(gone) || !small(came) {
                    continue;
                }
                let (from, to) = (gone.join(" "), came.join(" "));
                if is_figure(&from) || is_figure(&to) || !seen.insert((from.clone(), to.clone())) {
                    continue;
                }
                let rule = if to.is_empty() {
                    format!("Never use \u{201c}{from}\u{201d}.")
                } else {
                    format!("Say \u{201c}{to}\u{201d}, not \u{201c}{from}\u{201d}.")
                };
                self.rule(SuggestionKind::ScriptRule, rule, edit, from, to);
            }
        }
        self.lengths.push((edit.clone(), old.len(), new.len()));

        let ending = last_sentence(after);
        let already = now.rules.get(SIGN_OFF).and_then(Value::as_str);
        if words(ending) != words(last_sentence(before))
            && ending.chars().count() <= 200
            && already.is_none_or(|line| words(line) != words(ending))
        {
            self.rule(
                SuggestionKind::SignOff,
                ending.to_string(),
                edit,
                last_sentence(before).to_string(),
                ending.to_string(),
            );
        }
    }

    /// Scripts that are always cut or stretched by about the same share.
    fn length_rule(&mut self) {
        for (word, matches) in [
            ("shorter", (|r| r <= 0.85) as fn(f64) -> bool),
            ("longer", |r| r >= 1.15),
        ] {
            let ratio = |(_, old, new): &(Edit, usize, usize)| *new as f64 / *old as f64;
            let hits: Vec<_> = self
                .lengths
                .iter()
                .filter(|row| matches(ratio(row)))
                .cloned()
                .collect();
            if hits.len() < MIN_EPISODES || hits.len() * 2 < self.lengths.len() {
                continue;
            }
            let mean = hits.iter().map(ratio).sum::<f64>() / hits.len() as f64;
            let share = (((mean - 1.0).abs() * 20.0).round() as u32 * 5).clamp(15, 50);
            let rule = format!("Write about {share}% {word} than the length you are asked for.");
            for (edit, old, new) in hits {
                self.rule(
                    SuggestionKind::ScriptRule,
                    rule.clone(),
                    &edit,
                    format!("{old} words"),
                    format!("{new} words"),
                );
            }
        }
    }

    fn into_suggestions(
        mut self,
        now: &IdentityNow,
        answered_at: &HashMap<String, DateTime<Utc>>,
    ) -> Vec<IdentitySuggestion> {
        self.length_rule();
        let written = |field: &str| {
            now.storytelling
                .get(field)
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string()
        };
        let mut open: Vec<IdentitySuggestion> = self
            .candidates
            .into_iter()
            .filter_map(|(key, c)| {
                let evidence: Vec<_> = c
                    .episodes
                    .into_iter()
                    .rev()
                    .filter(|((made, _), _)| answered_at.get(&key).is_none_or(|at| made > at))
                    .map(|(_, line)| line)
                    .collect();
                let is_rule = matches!(
                    c.kind,
                    SuggestionKind::ScriptRule | SuggestionKind::SceneRule
                );
                let known = is_rule
                    && c.proposed
                        .as_str()
                        .is_some_and(|rule| written(&c.field).contains(rule));
                (evidence.len() >= MIN_EPISODES && !known).then_some(IdentitySuggestion {
                    key,
                    kind: c.kind,
                    field: c.field,
                    current: match c.kind {
                        SuggestionKind::SignOff => {
                            now.rules.get(SIGN_OFF).cloned().unwrap_or(Value::Null)
                        }
                        _ => c.current,
                    },
                    proposed: c.proposed,
                    evidence,
                })
            })
            .collect();
        open.sort_by_key(|s| std::cmp::Reverse(s.evidence.len()));
        // Two answers to the same question: only the habit seen most often is worth asking about.
        let mut asked = HashSet::new();
        open.retain(|s| match s.kind {
            SuggestionKind::ScriptRule | SuggestionKind::SceneRule => true,
            kind => asked.insert((json!(kind).to_string(), s.field.clone())),
        });
        open
    }
}

/// The identity with one suggestion taken over. `text` replaces the wording of a rule or a line.
pub fn apply(
    now: &mut IdentityNow,
    suggestion: &IdentitySuggestion,
    text: Option<&str>,
) -> Result<(), &'static str> {
    let text = text.map(str::trim).filter(|t| !t.is_empty());
    if text.is_some_and(|t| t.chars().count() > MAX_RULE_CHARS) {
        return Err("the rule is too long");
    }
    let set = |target: &mut Value, name: &str, value: Value| {
        if !target.is_object() {
            *target = json!({});
        }
        target[name] = value;
    };
    match suggestion.kind {
        SuggestionKind::Look => set(
            &mut now.style,
            &suggestion.field,
            suggestion.proposed.clone(),
        ),
        SuggestionKind::Captions | SuggestionKind::Music => {
            let mut defaults = now
                .storytelling
                .get(EPISODE_DEFAULTS)
                .cloned()
                .unwrap_or_else(|| json!({}));
            set(
                &mut defaults,
                &suggestion.field,
                suggestion.proposed.clone(),
            );
            set(&mut now.storytelling, EPISODE_DEFAULTS, defaults);
        }
        SuggestionKind::SignOff => {
            let line = text.map_or(suggestion.proposed.clone(), |t| json!(t));
            set(&mut now.rules, SIGN_OFF, line);
        }
        SuggestionKind::ScriptRule | SuggestionKind::SceneRule => {
            let rule = text
                .or(suggestion.proposed.as_str())
                .ok_or("this rule has no text")?;
            let written = now
                .storytelling
                .get(&suggestion.field)
                .and_then(Value::as_str)
                .unwrap_or_default()
                .trim();
            let joined = if written.is_empty() {
                rule.to_string()
            } else {
                format!("{written}\n{rule}")
            };
            set(&mut now.storytelling, &suggestion.field, json!(joined));
        }
    }
    Ok(())
}

fn plain(value: &Value) -> String {
    match value {
        Value::String(text) => text.replace('_', " "),
        Value::Null => "none".to_string(),
        other => other.to_string(),
    }
}

fn words(text: &str) -> Vec<String> {
    text.split_whitespace()
        .map(|word| {
            word.trim_matches(|c: char| !c.is_alphanumeric())
                .to_lowercase()
        })
        .filter(|word| !word.is_empty())
        .take(MAX_WORDS_COMPARED)
        .collect()
}

fn is_figure(phrase: &str) -> bool {
    phrase.chars().any(|c| c.is_ascii_digit())
}

fn last_sentence(text: &str) -> &str {
    let text = text.trim();
    let body = text.trim_end_matches(|c: char| !c.is_alphanumeric());
    match body.rfind(['.', '!', '?', '\n']) {
        Some(at) => text[at + 1..].trim(),
        None => text,
    }
}

/// What was taken out and what came in its place, from the longest common run of words.
fn replaced(old: &[String], new: &[String]) -> Vec<(Vec<String>, Vec<String>)> {
    let width = new.len() + 1;
    let mut common = vec![0_u16; (old.len() + 1) * width];
    for i in (0..old.len()).rev() {
        for j in (0..new.len()).rev() {
            common[i * width + j] = if old[i] == new[j] {
                common[(i + 1) * width + j + 1] + 1
            } else {
                common[(i + 1) * width + j].max(common[i * width + j + 1])
            };
        }
    }
    let mut hunks = Vec::new();
    let (mut gone, mut came) = (Vec::new(), Vec::new());
    let (mut i, mut j) = (0, 0);
    while i < old.len() || j < new.len() {
        if i < old.len() && j < new.len() && old[i] == new[j] {
            if !gone.is_empty() || !came.is_empty() {
                hunks.push((std::mem::take(&mut gone), std::mem::take(&mut came)));
            }
            i += 1;
            j += 1;
        } else if j == new.len()
            || (i < old.len() && common[(i + 1) * width + j] >= common[i * width + j + 1])
        {
            gone.push(old[i].clone());
            i += 1;
        } else {
            came.push(new[j].clone());
            j += 1;
        }
    }
    if !gone.is_empty() || !came.is_empty() {
        hunks.push((gone, came));
    }
    hunks
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;

    use super::*;

    fn day(n: i64) -> DateTime<Utc> {
        DateTime::<Utc>::UNIX_EPOCH + TimeDelta::days(n)
    }

    fn edit(episode: u128, field: &str, before: Value, after: Value) -> Edit {
        Edit {
            video_id: Uuid::from_u128(episode),
            video_title: format!("Episode {episode}"),
            video_created_at: day(episode as i64),
            field: field.to_string(),
            before,
            after,
        }
    }

    fn now() -> IdentityNow {
        IdentityNow {
            style: json!({ "brand_accent": "#111111" }),
            storytelling: json!({ "tone_rules": "Friendly." }),
            rules: json!({}),
        }
    }

    fn run(edits: &[Edit]) -> Vec<IdentitySuggestion> {
        suggest(edits, &now(), &HashMap::new())
    }

    #[test]
    fn a_habit_needs_three_episodes_that_started_from_the_look_in_use() {
        let change = |n| edit(n, "style.brand_accent", json!("#111111"), json!("#FF0000"));
        assert!(run(&[change(1), change(2)]).is_empty());
        let found = run(&[change(1), change(2), change(3)]);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].evidence.len(), 3);
        assert_eq!(found[0].evidence[0].video_title, "Episode 3");

        let older = |n| edit(n, "style.brand_accent", json!("#222222"), json!("#FF0000"));
        assert!(run(&[older(1), older(2), older(3)]).is_empty());
    }

    #[test]
    fn many_edits_in_one_episode_count_once() {
        let edits: Vec<_> = (0..6)
            .map(|scene| {
                let field = format!("scene.transition:sc_{scene}");
                edit(1, &field, json!("crossfade"), json!("cut"))
            })
            .collect();
        assert!(run(&edits).is_empty());
    }

    #[test]
    fn repeated_words_endings_and_lengths_become_rules() {
        let edits: Vec<_> = (1..=3)
            .map(|n| {
                let before = format!(
                    "Anda pasti pernah merasa pegal nomor {n} setelah latihan yang berat sekali. Semoga membantu."
                );
                let after = format!(
                    "Kamu pasti pernah merasa pegal nomor {n} setelah latihan yang berat sekali. Simpan buat nanti ya."
                );
                edit(n, "script", json!(before), json!(after))
            })
            .collect();
        let found = run(&edits);
        let texts: Vec<_> = found.iter().filter_map(|s| s.proposed.as_str()).collect();
        assert!(texts.contains(&"Say \u{201c}kamu\u{201d}, not \u{201c}anda\u{201d}."));
        assert!(texts.contains(&"Simpan buat nanti ya."));

        let long = "satu dua tiga empat lima enam tujuh delapan sembilan sepuluh";
        let cut: Vec<_> = (1..=3)
            .map(|n| {
                edit(
                    n,
                    "script",
                    json!(long),
                    json!("satu dua tiga empat lima enam"),
                )
            })
            .collect();
        assert!(run(&cut).iter().any(|s| {
            s.proposed == json!("Write about 40% shorter than the length you are asked for.")
        }));
    }

    #[test]
    fn an_answer_holds_until_newer_episodes_show_the_same_edit() {
        let change = |n| edit(n, "captions.position", json!("bottom"), json!("center"));
        let edits: Vec<_> = (1..=4).map(change).collect();
        let key = run(&edits)[0].key.clone();
        let answered = HashMap::from([(key, day(2))]);
        assert!(suggest(&edits, &now(), &answered).is_empty());
        let later: Vec<_> = (1..=5).map(change).collect();
        assert_eq!(
            suggest(&later, &now(), &answered)[0].evidence.len(),
            3,
            "only episodes 3, 4 and 5 are new"
        );
    }

    #[test]
    fn accepting_writes_only_the_suggested_field() {
        let edits: Vec<_> = (1..=3)
            .flat_map(|n| {
                [
                    edit(n, "captions.position", json!("bottom"), json!("center")),
                    edit(
                        n,
                        "scene.transition:sc_01",
                        json!("crossfade"),
                        json!("cut"),
                    ),
                ]
            })
            .collect();
        let mut identity = now();
        for suggestion in run(&edits) {
            apply(&mut identity, &suggestion, None).expect("applies");
        }
        assert_eq!(identity.style, now().style);
        assert_eq!(identity.storytelling["tone_rules"], "Friendly.");
        assert_eq!(
            identity.storytelling["episode_defaults"]["position"],
            "center"
        );
        assert_eq!(
            identity.storytelling["scene_rules"],
            "Move between scenes with a cut rather than a crossfade."
        );
        assert!(
            suggest(&edits, &identity, &HashMap::new()).is_empty(),
            "an accepted suggestion is not made again"
        );
    }
}
