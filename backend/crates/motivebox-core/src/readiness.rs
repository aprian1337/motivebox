//! What to look at before an episode goes on a channel that wants to earn from ads. It follows what
//! YouTube says about reused and repetitive content, licences, disclosure and careful subjects.
//! There is no score: every finding names what was seen and where, and nothing here promises that a
//! channel will be accepted.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::chapters::spoken;
use crate::craft::{first_sentence, opens_slowly};
use crate::scene_dsl::{
    BackgroundClip, SceneDocumentV1, SceneSpec, SceneTemplate, VisualStylePreset,
};
use crate::story::has_speakers;

/// Words in a row that count as the same phrase.
const PHRASE: usize = 5;
/// Footage without a word or a drawing for longer than this explains nothing.
const SILENT_MS: u32 = 4_000;
/// One unchanged picture for longer than this reads as a slideshow.
const HELD_MS: u32 = 12_000;
/// From this length YouTube allows ad breaks inside a video.
const AD_BREAK_MS: u32 = 480_000;
const NEAR_AD_BREAK_MS: u32 = 390_000;
/// People decide in the first seconds. Something has to change by then.
const FIRST_CHANGE_MS: u32 = 4_500;
const MAX_QUOTES: usize = 6;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum FindingKind {
    /// Whole phrases that another episode says as well.
    SameWords,
    /// It opens like another episode.
    SameOpening,
    /// The first sentence takes long or says nothing yet.
    SlowOpening,
    /// Nothing changes on the screen in the first seconds.
    StillOpening,
    /// The same kinds of scenes in the same order as another episode.
    SameShape,
    /// Shots that other episodes show too.
    ReusedShots,
    /// One shot that comes back several times in this episode.
    RepeatedShot,
    /// Footage with nothing said and nothing drawn over it.
    SilentFootage,
    /// Nearly all of it is library footage and nothing of its own is drawn.
    MostlyFootage,
    /// One picture stays for very long.
    HeldPicture,
    /// A filmed shot whose origin is not known.
    NoLicence,
    /// Shots the creator uploaded. Only the creator knows whose they are.
    OwnMedia,
    /// Nothing says where the facts come from.
    NoSources,
    /// Figures that the research does not mention.
    UncheckedFigures,
    /// A subject that needs care: `subject` says which.
    Sensitive,
    /// The narrator claims to be a human expert on a subject where that matters.
    ExpertClaim,
    /// Slightly too short for ad breaks.
    NearAdBreaks,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum FindingLevel {
    /// Change it before publishing.
    Fix,
    /// Only the creator can judge it.
    Look,
    /// It could earn more, nothing is wrong.
    Tip,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Subject {
    Health,
    Money,
    Law,
    Politics,
    Violence,
    SelfHarm,
    Drugs,
    Adult,
}

impl Subject {
    /// Where an invented human expert keeps a channel out of the programme.
    fn needs_a_real_expert(self) -> bool {
        matches!(
            self,
            Self::Health | Self::Money | Self::Law | Self::Politics
        )
    }

    /// Word beginnings in the languages an episode can have. A word that stands alone ends in `$`.
    fn signs(self) -> &'static str {
        match self {
            Self::Health => {
                "health$ disease cancer diabet medicin medicat symptom vaccin depress \
                 therap doctor patient$ patients$ penyakit kanker obat$ obatnya$ \
                 obat-obatan$ gejala vaksin dokter kesehatan pengobatan enfermedad cáncer \
                 síntoma salud$ doença sintoma saúde$ maladie santé$ krankheit krebs$ \
                 gesundheit malattia salute$ ziekte hastalık kanser chorob sakit$"
            }
            Self::Money => {
                "invest stocks$ crypto bitcoin loan$ loans$ mortgage trading$ saham$ \
                 pinjaman pinjol kripto reksadana inversión invertir acciones$ préstamo \
                 empréstimo bourse$ aktien azioni$ aandelen hisse$ yatırım inwest"
            }
            Self::Law => {
                "lawsuit lawyer attorney illegal divorce gugatan pengacara pidana perdata \
                 perceraian abogad demanda$ advogad avocat rechtsanwalt avvocat advocaat \
                 avukat adwokat"
            }
            Self::Politics => {
                "election president$ politic parliament government pemilu presiden \
                 politik pemerintah partai$ elección elecciones gobierno eleição eleições \
                 governo$ élection gouvernement wahlen$ regierung elezion verkiezing \
                 seçim hükümet wybory$ rząd"
            }
            Self::Violence => {
                "murder massacre terroris genocid torture shooting$ bombing killed$ war$ \
                 pembunuh dibunuh pembantaian teroris perang$ penembakan korban$ asesin \
                 guerra$ assassin meurtre guerre$ mord$ krieg$ omicid moord oorlog \
                 cinayet savaş morderst wojna$"
            }
            Self::SelfHarm => {
                "suicid self-harm bunuh-diri$ autolesi selbstmord zelfmoord intihar \
                 samobój"
            }
            Self::Drugs => {
                "cocaine heroin meth$ marijuana cannabis narkoba narkotik ganja$ \
                 sabu-sabu$ cocaína droga drogue drogen$ uyuşturucu narkotyk"
            }
            Self::Adult => "porn sexual erotic pornografi seksual sexuel sexuell sessual cinsel",
        }
    }

    const ALL: [Self; 8] = [
        Self::SelfHarm,
        Self::Adult,
        Self::Drugs,
        Self::Violence,
        Self::Health,
        Self::Money,
        Self::Law,
        Self::Politics,
    ];
}

/// How a narrator claims to be an expert.
const EXPERT_CLAIMS: [&str; 24] = [
    "as a doctor",
    "as your doctor",
    "i am a doctor",
    "i'm a doctor",
    "as a lawyer",
    "i am a lawyer",
    "i'm a lawyer",
    "as a financial advisor",
    "i am a financial advisor",
    "i'm a financial advisor",
    "as a nurse",
    "as a therapist",
    "sebagai dokter",
    "sebagai seorang dokter",
    "saya dokter",
    "saya seorang dokter",
    "sebagai pengacara",
    "sebagai seorang pengacara",
    "saya pengacara",
    "saya seorang pengacara",
    "sebagai penasihat keuangan",
    "saya penasihat keuangan",
    "como médico",
    "en tant que médecin",
];

/// Another episode the finding is about.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct OtherEpisode {
    pub id: Uuid,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Finding {
    /// Names this finding as long as nothing about it changes.
    pub key: String,
    pub kind: FindingKind,
    pub level: FindingLevel,
    /// Where it is. Empty when it is about the whole episode.
    pub scene_ids: Vec<String>,
    pub other: Option<OtherEpisode>,
    pub subject: Option<Subject>,
    /// How much of the episode it concerns.
    pub percent: Option<u8>,
    /// The words or figures that were found.
    pub quotes: Vec<String>,
    /// The creator looked at it and says it is fine.
    pub accepted: bool,
}

/// What to answer when YouTube asks whether realistic things were made or changed with AI.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Disclosure {
    pub needed: bool,
    /// The scenes with moving pictures by AI that could pass for real.
    pub scene_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Readiness {
    /// What to change first comes first.
    pub findings: Vec<Finding>,
    pub disclosure: Disclosure,
    /// How many other episodes of the project it was compared with.
    pub compared_with: usize,
    /// Without scenes only the words are checked.
    pub has_scenes: bool,
    pub source_count: usize,
}

/// Where a picture or a clip came from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Origin {
    /// A stock library, with the licence kept. The name is the same for the same clip.
    Library(String),
    /// The creator uploaded it.
    Own,
    /// AI made it.
    Made,
}

pub type Origins = HashMap<Uuid, Origin>;

pub struct Episode<'a> {
    pub title: &'a str,
    pub topic: &'a str,
    pub script: &'a str,
    pub document: Option<&'a SceneDocumentV1>,
    pub source_count: usize,
    /// Everything the research found, as text.
    pub notes: &'a str,
    pub origins: &'a Origins,
}

pub struct Earlier<'a> {
    pub id: Uuid,
    pub title: &'a str,
    pub script: &'a str,
    pub document: Option<&'a SceneDocumentV1>,
    pub origins: &'a Origins,
}

/// Looks an episode over. `accepted` holds the keys of findings the creator already judged.
pub fn check(episode: &Episode, earlier: &[Earlier], accepted: &[String]) -> Readiness {
    let mut findings = Vec::from_iter(same_words(episode, earlier));
    findings.extend(same_opening(episode, earlier));
    findings.extend(slow_opening(episode.script));
    if let Some(doc) = episode.document {
        findings.extend(still_opening(doc));
        findings.extend(same_shape(doc, earlier));
        findings.extend(shots(episode, doc, earlier));
        findings.extend(pictures(doc));
        findings.extend(length(doc));
    }
    findings.extend(facts(episode));
    findings.extend(subjects(episode));
    for finding in &mut findings {
        finding.key = finding.name();
        finding.accepted = accepted.contains(&finding.key);
    }
    findings.sort_by_key(|f| (f.accepted, f.level as u8));
    Readiness {
        findings,
        disclosure: disclosure(episode),
        compared_with: earlier.len(),
        has_scenes: episode.document.is_some(),
        source_count: episode.source_count,
    }
}

impl Finding {
    fn new(kind: FindingKind, level: FindingLevel) -> Self {
        Self {
            key: String::new(),
            kind,
            level,
            scene_ids: vec![],
            other: None,
            subject: None,
            percent: None,
            quotes: vec![],
            accepted: false,
        }
    }

    fn name(&self) -> String {
        let about = serde_json::json!([
            self.kind,
            self.subject,
            self.scene_ids,
            self.other.as_ref().map(|o| o.id),
            self.quotes
        ]);
        hex::encode(&Sha256::digest(about.to_string())[..8])
    }
}

/// The words of a text, small and without punctuation.
fn words(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric() && c != '\'' && c != '-')
        .map(|w| w.trim_matches(['\'', '-']).to_lowercase())
        .filter(|w| !w.is_empty())
        .collect()
}

fn phrases(words: &[String]) -> HashSet<&[String]> {
    words.windows(PHRASE).collect()
}

fn percent(part: usize, whole: usize) -> u8 {
    (part * 100).checked_div(whole).unwrap_or(0).min(100) as u8
}

fn other(episode: &Earlier) -> Option<OtherEpisode> {
    Some(OtherEpisode {
        id: episode.id,
        title: episode.title.to_string(),
    })
}

fn scenes_where(doc: Option<&SceneDocumentV1>, holds: impl Fn(&SceneSpec) -> bool) -> Vec<String> {
    doc.map(|doc| {
        doc.scenes
            .iter()
            .filter(|s| holds(s))
            .map(|s| s.scene_id.clone())
            .collect()
    })
    .unwrap_or_default()
}

fn same_words(episode: &Episode, earlier: &[Earlier]) -> Option<Finding> {
    let own_words = words(&spoken(episode.script));
    let own = phrases(&own_words);
    if own.len() < 2 * PHRASE {
        return None;
    }
    let (share, source) = earlier
        .iter()
        .map(|e| {
            let theirs = words(&spoken(e.script));
            let theirs = phrases(&theirs);
            let shared = own.iter().filter(|p| theirs.contains(*p)).count();
            (percent(shared, own.len()), e)
        })
        .max_by_key(|(share, _)| *share)?;
    // An opening and a closing line that a channel always uses stay below this.
    if share < 12 {
        return None;
    }
    let level = if share >= 25 {
        FindingLevel::Fix
    } else {
        FindingLevel::Look
    };
    let theirs = words(&spoken(source.script));
    let theirs = phrases(&theirs);
    let repeats = |scene: &SceneSpec| {
        let said = words(&scene.narration_segment);
        let said = phrases(&said);
        !said.is_empty() && said.iter().filter(|p| theirs.contains(*p)).count() * 2 >= said.len()
    };
    Some(Finding {
        scene_ids: scenes_where(episode.document, repeats),
        other: other(source),
        percent: Some(share),
        ..Finding::new(FindingKind::SameWords, level)
    })
}

fn opening(script: &str) -> Vec<String> {
    let text = spoken(script);
    let first = text
        .trim_start()
        .split_inclusive(['.', '!', '?'])
        .next()
        .unwrap_or_default();
    words(first).into_iter().take(14).collect()
}

fn same_opening(episode: &Episode, earlier: &[Earlier]) -> Option<Finding> {
    let own = opening(episode.script);
    if own.len() < 4 {
        return None;
    }
    let found = earlier.iter().find(|e| {
        let theirs = opening(e.script);
        let first = own.iter().zip(&theirs).take_while(|(a, b)| a == b).count();
        let (a, b): (HashSet<_>, HashSet<_>) = (own.iter().collect(), theirs.iter().collect());
        first >= 4 || a.intersection(&b).count() * 10 >= a.union(&b).count() * 7
    })?;
    Some(Finding {
        other: other(found),
        quotes: vec![own.join(" ")],
        ..Finding::new(FindingKind::SameOpening, FindingLevel::Look)
    })
}

fn slow_opening(script: &str) -> Option<Finding> {
    let first = first_sentence(script);
    opens_slowly(&first).then(|| Finding {
        quotes: vec![first.chars().take(160).collect()],
        ..Finding::new(FindingKind::SlowOpening, FindingLevel::Look)
    })
}

/// A drawing of its own and a reaction on a word count as change, and so does the next shot.
fn still_opening(doc: &SceneDocumentV1) -> Option<Finding> {
    let first = doc.scenes.first()?;
    let shots = u32::try_from(first.shots().count()).unwrap_or(1).max(1);
    let still = first.duration_ms / shots > FIRST_CHANGE_MS
        && first.custom.is_none()
        && first.moment.is_none();
    still.then(|| Finding {
        scene_ids: vec![first.scene_id.clone()],
        ..Finding::new(FindingKind::StillOpening, FindingLevel::Look)
    })
}

/// What a scene looks like from far away.
fn shape(doc: &SceneDocumentV1) -> Vec<(SceneTemplate, bool, bool)> {
    doc.scenes
        .iter()
        .map(|s| (s.template, s.background_clip.is_some(), s.custom.is_some()))
        .collect()
}

/// How many scenes have to change to turn one row into the other.
fn distance<T: PartialEq>(a: &[T], b: &[T]) -> usize {
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut diagonal = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let change = diagonal + usize::from(x != y);
            diagonal = row[j + 1];
            row[j + 1] = change.min(diagonal + 1).min(row[j] + 1);
        }
    }
    row[b.len()]
}

fn same_shape(doc: &SceneDocumentV1, earlier: &[Earlier]) -> Option<Finding> {
    let own = shape(doc);
    // Six scenes of the same kind in a row prove nothing.
    if own.len() < 5 || own.iter().collect::<HashSet<_>>().len() < 3 {
        return None;
    }
    let (share, found) = earlier
        .iter()
        .filter_map(|e| Some((e.document?, e)))
        .filter(|(theirs, _)| theirs.direction == doc.direction)
        .map(|(theirs, e)| {
            let theirs = shape(theirs);
            let longest = own.len().max(theirs.len());
            (percent(longest - distance(&own, &theirs), longest), e)
        })
        .max_by_key(|(share, _)| *share)?;
    (share >= 80).then(|| Finding {
        other: other(found),
        percent: Some(share),
        ..Finding::new(FindingKind::SameShape, FindingLevel::Look)
    })
}

/// The shots of a scene with how long each is on screen.
fn shots_of(scene: &SceneSpec) -> impl Iterator<Item = (&BackgroundClip, u32)> {
    let hidden = scene.custom.is_some();
    let count = (scene.background_clip.iter().count() + scene.more_shots.len()).max(1) as u32;
    scene
        .background_clip
        .iter()
        .chain(&scene.more_shots)
        // A scene drawn from scratch covers its clips.
        .filter(move |_| !hidden)
        .map(move |shot| (shot, scene.duration_ms / count))
}

/// The same for the same clip, also when it was fetched twice.
fn clip_name(id: Uuid, origins: &Origins) -> String {
    match origins.get(&id) {
        Some(Origin::Library(name)) => name.clone(),
        _ => id.to_string(),
    }
}

fn total_ms(doc: &SceneDocumentV1) -> u32 {
    doc.scenes.iter().map(|s| s.duration_ms).sum()
}

fn draws_something(scene: &SceneSpec) -> bool {
    scene.custom.is_some()
        || !scene.motion_elements.is_empty()
        || scene.character_layer.is_some()
        || scene.template == SceneTemplate::SplitCompare
        || scene.overlay.as_ref().is_some_and(|o| {
            [&o.headline, &o.stat_value, &o.badge]
                .into_iter()
                .any(|text| text.as_deref().is_some_and(|t| !t.trim().is_empty()))
        })
}

fn is_silent(doc: &SceneDocumentV1, scene: &SceneSpec) -> bool {
    let (from, to) = (scene.start_ms, scene.start_ms + scene.duration_ms);
    !doc.captions
        .words
        .iter()
        .any(|w| w.start_ms < to && w.end_ms > from)
}

fn shots(episode: &Episode, doc: &SceneDocumentV1, earlier: &[Earlier]) -> Vec<Finding> {
    let mut findings = Vec::new();
    let total = total_ms(doc);
    let part = |ms: u32| percent(ms as usize, total as usize);

    // Which other episode shows a clip, for the clips that come from a camera or the creator.
    let mut seen: HashMap<String, &Earlier> = HashMap::new();
    for e in earlier {
        for scene in e.document.iter().flat_map(|d| &d.scenes) {
            for (shot, _) in shots_of(scene) {
                seen.entry(clip_name(shot.asset_id, e.origins)).or_insert(e);
            }
        }
    }
    let (mut reused_ms, mut reused_in, mut source) = (0, vec![], None);
    let mut uses: HashMap<String, Vec<String>> = HashMap::new();
    let (mut unknown, mut own) = (vec![], vec![]);
    let (mut footage_ms, mut silent_ms, mut silent) = (0, 0, vec![]);
    for scene in &doc.scenes {
        let id = &scene.scene_id;
        let add = |list: &mut Vec<String>| {
            if list.last() != Some(id) {
                list.push(id.clone());
            }
        };
        let mut filmed = false;
        for (shot, ms) in shots_of(scene) {
            let name = clip_name(shot.asset_id, episode.origins);
            if let Some(e) = seen.get(&name) {
                reused_ms += ms;
                source.get_or_insert(*e);
                add(&mut reused_in);
            }
            add(uses.entry(name).or_default());
            let origin = episode.origins.get(&shot.asset_id);
            match origin {
                Some(Origin::Own) => add(&mut own),
                None if shot.filmed => add(&mut unknown),
                _ => {}
            }
            if shot.filmed || matches!(origin, Some(Origin::Library(_))) {
                footage_ms += ms;
                filmed = true;
            }
        }
        if filmed
            && scene.duration_ms > SILENT_MS
            && is_silent(doc, scene)
            && !draws_something(scene)
        {
            silent_ms += scene.duration_ms;
            silent.push(id.clone());
        }
    }

    if !unknown.is_empty() {
        findings.push(Finding {
            scene_ids: unknown,
            ..Finding::new(FindingKind::NoLicence, FindingLevel::Fix)
        });
    }
    if part(reused_ms) >= 8 {
        findings.push(Finding {
            scene_ids: reused_in,
            other: source.and_then(other),
            percent: Some(part(reused_ms)),
            ..Finding::new(
                FindingKind::ReusedShots,
                if part(reused_ms) >= 25 {
                    FindingLevel::Fix
                } else {
                    FindingLevel::Look
                },
            )
        });
    }
    let mut repeated: Vec<_> = uses.into_values().filter(|s| s.len() >= 3).collect();
    repeated.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));
    if let Some(scene_ids) = repeated.into_iter().next() {
        findings.push(Finding {
            scene_ids,
            ..Finding::new(FindingKind::RepeatedShot, FindingLevel::Look)
        });
    }
    if !silent.is_empty() {
        findings.push(Finding {
            scene_ids: silent,
            percent: Some(part(silent_ms)),
            ..Finding::new(FindingKind::SilentFootage, FindingLevel::Fix)
        });
    }
    let drawn = doc.scenes.iter().filter(|s| draws_something(s)).count();
    if part(footage_ms) >= 85 && percent(drawn, doc.scenes.len()) < 15 {
        findings.push(Finding {
            percent: Some(part(footage_ms)),
            ..Finding::new(FindingKind::MostlyFootage, FindingLevel::Look)
        });
    }
    if !own.is_empty() {
        findings.push(Finding {
            scene_ids: own,
            ..Finding::new(FindingKind::OwnMedia, FindingLevel::Look)
        });
    }
    findings
}

fn pictures(doc: &SceneDocumentV1) -> Option<Finding> {
    let held = |s: &SceneSpec| {
        s.duration_ms > HELD_MS
            && s.custom.is_none()
            && s.more_shots.is_empty()
            && s.background_clip.as_ref().is_none_or(|c| c.still)
            && s.motion_elements.is_empty()
    };
    let scene_ids = scenes_where(Some(doc), held);
    (!scene_ids.is_empty()).then(|| Finding {
        scene_ids,
        ..Finding::new(FindingKind::HeldPicture, FindingLevel::Look)
    })
}

fn length(doc: &SceneDocumentV1) -> Option<Finding> {
    (NEAR_AD_BREAK_MS..AD_BREAK_MS)
        .contains(&total_ms(doc))
        .then(|| Finding::new(FindingKind::NearAdBreaks, FindingLevel::Tip))
}

/// The figures of a text the way both 1,500 and 1.500 are written, without the small ones that
/// every text has.
fn figures(text: &str) -> Vec<(String, String)> {
    let is_part = |c: char| c.is_ascii_digit() || c == '.' || c == ',';
    text.split(|c: char| !is_part(c))
        .map(|raw| raw.trim_matches(['.', ',']))
        .filter(|raw| raw.contains(|c: char| c.is_ascii_digit()))
        .filter_map(|raw| {
            let groups: Vec<&str> = raw.split(['.', ',']).collect();
            let value = match groups.as_slice() {
                [one] => (*one).to_string(),
                [first, rest @ ..]
                    if rest.iter().all(|g| g.len() == 3) && *first != "0" && first.len() <= 3 =>
                {
                    groups.concat()
                }
                [most @ .., last] => format!("{}.{last}", most.concat()),
                [] => return None,
            };
            let small = value
                .parse::<f64>()
                .is_ok_and(|v| v < 13.0 && v.fract() == 0.0);
            (!small).then(|| (raw.to_string(), value))
        })
        .collect()
}

fn facts(episode: &Episode) -> Option<Finding> {
    let script = spoken(episode.script);
    if script.trim().is_empty() {
        return None;
    }
    // Nobody checks the facts of a story.
    if has_speakers(episode.script) {
        return None;
    }
    let said = figures(&script);
    if episode.source_count == 0 {
        let level = if said.is_empty() {
            FindingLevel::Look
        } else {
            FindingLevel::Fix
        };
        return Some(Finding::new(FindingKind::NoSources, level));
    }
    let known: HashSet<String> = figures(&format!(
        "{} {} {}",
        episode.notes, episode.title, episode.topic
    ))
    .into_iter()
    .map(|(_, value)| value)
    .collect();
    let mut quotes: Vec<String> = Vec::new();
    for (raw, value) in said {
        if !known.contains(&value) && !quotes.contains(&raw) {
            quotes.push(raw);
        }
    }
    if quotes.is_empty() {
        return None;
    }
    let says = |scene: &SceneSpec| {
        figures(&scene.narration_segment)
            .iter()
            .any(|(raw, _)| quotes.contains(raw))
    };
    let scene_ids = scenes_where(episode.document, says);
    quotes.truncate(MAX_QUOTES);
    Some(Finding {
        scene_ids,
        quotes,
        ..Finding::new(FindingKind::UncheckedFigures, FindingLevel::Look)
    })
}

/// The careful subjects of a text, with the words that gave them away. A word in the title counts,
/// one that is only said has to come twice.
pub fn sensitive(headline: &str, text: &str) -> Vec<(Subject, Vec<String>)> {
    // Two words that mean one thing.
    let joined = |text: &str| {
        words(
            &text
                .to_lowercase()
                .replace("bunuh diri", "bunuh-diri")
                .replace("self harm", "self-harm"),
        )
    };
    let (headline, text) = (joined(headline), joined(text));
    Subject::ALL
        .into_iter()
        .filter_map(|subject| {
            let is_sign = |word: &&String| {
                subject
                    .signs()
                    .split_whitespace()
                    .any(|sign| match sign.strip_suffix('$') {
                        Some(whole) => word.as_str() == whole,
                        None => word.starts_with(sign),
                    })
            };
            let in_headline = headline.iter().filter(is_sign).count();
            let in_text = text.iter().filter(is_sign).count();
            if in_headline == 0 && in_text < 2 {
                return None;
            }
            let mut found: Vec<String> = Vec::new();
            for word in headline.iter().chain(&text).filter(is_sign) {
                if !found.contains(word) && found.len() < MAX_QUOTES {
                    found.push(word.clone());
                }
            }
            Some((subject, found))
        })
        .collect()
}

fn subjects(episode: &Episode) -> Vec<Finding> {
    let script = spoken(episode.script);
    let found = sensitive(&format!("{} {}", episode.title, episode.topic), &script);
    let plain = format!(" {} ", words(&script).join(" "));
    let claim = EXPERT_CLAIMS
        .into_iter()
        .find(|claim| plain.contains(&format!(" {claim} ")));
    let mut findings = Vec::new();
    if let Some(claim) = claim
        && let Some((subject, _)) = found.iter().find(|(s, _)| s.needs_a_real_expert())
    {
        findings.push(Finding {
            subject: Some(*subject),
            quotes: vec![claim.to_string()],
            scene_ids: scenes_where(episode.document, |s| {
                words(&s.narration_segment).join(" ").contains(claim)
            }),
            ..Finding::new(FindingKind::ExpertClaim, FindingLevel::Fix)
        });
    }
    findings.extend(found.into_iter().map(|(subject, quotes)| Finding {
        subject: Some(subject),
        quotes,
        ..Finding::new(FindingKind::Sensitive, FindingLevel::Look)
    }));
    findings
}

fn disclosure(episode: &Episode) -> Disclosure {
    let scene_ids = match episode.document {
        // Drawn and cut out styles cannot be taken for a recording.
        Some(doc) if doc.style_tokens.preset == VisualStylePreset::CinematicIllustration => {
            scenes_where(Some(doc), |scene| {
                shots_of(scene).any(|(shot, _)| {
                    !shot.filmed && episode.origins.get(&shot.asset_id) == Some(&Origin::Made)
                })
            })
        }
        _ => vec![],
    };
    Disclosure {
        needed: !scene_ids.is_empty(),
        scene_ids,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::WordCue;
    use serde_json::json;

    /// Scenes of ten seconds, each with its narration, and a word in every second of them.
    fn document(scenes: &[(&str, &str)]) -> SceneDocumentV1 {
        let scenes: Vec<_> = scenes
            .iter()
            .enumerate()
            .map(|(i, (template, text))| {
                json!({
                    "scene_id": format!("s{i}"), "template": template, "start_ms": i * 10_000,
                    "duration_ms": 10_000, "narration_segment": text, "visual_prompt": "",
                    "background_asset_id": null, "character_layer": null, "overlay": null,
                    "camera_motion": "static", "transition_out": "cut",
                    "moment": { "word": 1, "effect": "punch" }
                })
            })
            .collect();
        let words: Vec<_> = (0..scenes.len() * 10)
            .map(|s| WordCue {
                word: "word".to_string(),
                start_ms: s as u32 * 1000,
                end_ms: s as u32 * 1000 + 900,
                emphasis: false,
                speaker: None,
            })
            .collect();
        serde_json::from_value(json!({
            "schema_version": "1.0", "video_id": Uuid::nil(), "identity_version_id": Uuid::nil(),
            "canvas": { "width": 1080, "height": 1920, "fps": 30 },
            "style_tokens": {
                "preset": "cinematic_illustration", "surface_color": "#000000",
                "brand_accent": "#ffffff", "highlight_accent": "#ffffff",
                "text_primary": "#ffffff", "font_display": "a", "font_body": "b"
            },
            "audio": {
                "narration_asset_id": Uuid::nil(), "bgm_asset_id": null, "bgm_duck_db": -22,
                "target_lufs": -14
            },
            "captions": {
                "style": "word_highlight_pill", "safe_bottom_px": 320, "max_words_per_chunk": 4,
                "words": words
            },
            "scenes": scenes
        }))
        .unwrap()
    }

    fn film(doc: &mut SceneDocumentV1, scene: usize, asset_id: Uuid, filmed: bool) {
        doc.scenes[scene].background_clip = Some(BackgroundClip {
            asset_id,
            duration_ms: 10_000,
            start_ms: 0,
            filmed,
            still: false,
        });
    }

    const SALT: &str = "Romans paid soldiers with salt because it kept meat good for a very long \
                        time on the road. A bag of it was worth a day of hard work in the sun.";
    const SHARKS: &str = "Sharks swam in the sea before the first tree grew on land. Their teeth \
                          fall out all the time, and a new row moves up from behind to replace them.";

    fn look(script: &str, doc: Option<&SceneDocumentV1>, origins: &Origins) -> Readiness {
        check(&episode(script, doc, origins), &[], &[])
    }

    fn episode<'a>(
        script: &'a str,
        document: Option<&'a SceneDocumentV1>,
        origins: &'a Origins,
    ) -> Episode<'a> {
        Episode {
            title: "An episode",
            topic: "",
            script,
            document,
            source_count: 2,
            notes: "It weighed 1.500 kg and 37,5 percent was lost in 1984.",
            origins,
        }
    }

    fn kinds(readiness: &Readiness) -> Vec<FindingKind> {
        readiness.findings.iter().map(|f| f.kind).collect()
    }

    #[test]
    fn repeating_another_episode_is_found_with_the_scenes_that_do_it() {
        let (doc, none) = (
            document(&[("hook_title_card", SHARKS), ("outro_cta", SALT)]),
            Origins::new(),
        );
        let script = format!("{SHARKS} {SALT}");
        let salt = Earlier {
            id: Uuid::from_u128(7),
            title: "Salt",
            script: SALT,
            document: None,
            origins: &none,
        };
        let earlier = [salt];
        let own = episode(&script, Some(&doc), &none);
        let found = check(&own, &earlier, &[]);
        assert_eq!(kinds(&found), [FindingKind::SameWords]);
        let first = &found.findings[0];
        assert_eq!(first.level, FindingLevel::Fix);
        assert_eq!(first.scene_ids, ["s1"]);
        assert_eq!(first.other.as_ref().unwrap().title, "Salt");
        // Judged once, it stays judged until something about it changes.
        let again = check(&own, &earlier, std::slice::from_ref(&first.key));
        assert!(again.findings[0].accepted);
        assert_eq!(again.findings[0].key, first.key);

        let other = check(&episode(SHARKS, None, &none), &earlier, &[]);
        assert!(other.findings.is_empty() && other.compared_with == 1);
        let opening = format!("Romans paid soldiers with fish. {SHARKS}");
        let same = check(&episode(&opening, None, &none), &earlier, &[]);
        assert_eq!(kinds(&same), [FindingKind::SameOpening]);
    }

    #[test]
    fn the_same_row_of_scenes_is_found() {
        let none = Origins::new();
        let row = [
            ("hook_title_card", ""),
            ("illustrated_pan", ""),
            ("split_compare", ""),
            ("kinetic_stat_callout", ""),
            ("illustrated_pan", ""),
            ("outro_cta", ""),
        ];
        let (doc, theirs) = (document(&row), document(&row));
        let mut mixed = row;
        mixed.reverse();
        let mixed = document(&mixed);
        let with = |document| {
            let earlier = Earlier {
                id: Uuid::nil(),
                title: "",
                script: "",
                document: Some(document),
                origins: &none,
            };
            kinds(&check(&episode("", Some(&doc), &none), &[earlier], &[]))
        };
        assert_eq!(with(&theirs), [FindingKind::SameShape]);
        assert!(with(&mixed).is_empty());
    }

    #[test]
    fn footage_needs_a_licence_and_something_to_say() {
        let mut doc = document(&[("illustrated_pan", ""); 4]);
        let [known, unknown, made] = [1, 2, 3].map(Uuid::from_u128);
        film(&mut doc, 0, known, true);
        film(&mut doc, 1, unknown, true);
        film(&mut doc, 2, made, false);
        doc.captions
            .words
            .retain(|w| w.start_ms < 10_000 || w.start_ms >= 20_000);
        let origins = Origins::from([
            (known, Origin::Library("pexels:1".to_string())),
            (made, Origin::Made),
        ]);
        let found = look("", Some(&doc), &origins);
        assert_eq!(
            kinds(&found),
            [FindingKind::NoLicence, FindingKind::SilentFootage]
        );
        assert!(found.findings.iter().all(|f| f.scene_ids == ["s1"]));
        assert_eq!(found.disclosure.scene_ids, ["s2"]);
        assert!(found.disclosure.needed);

        // The same library clip, kept as another file by another episode.
        let mut theirs = document(&[("illustrated_pan", "")]);
        let copy = Uuid::from_u128(9);
        film(&mut theirs, 0, copy, true);
        let their_origins = Origins::from([(copy, Origin::Library("pexels:1".to_string()))]);
        let earlier = Earlier {
            id: Uuid::nil(),
            title: "",
            script: "",
            document: Some(&theirs),
            origins: &their_origins,
        };
        let found = check(&episode("", Some(&doc), &origins), &[earlier], &[]);
        let reused = found
            .findings
            .iter()
            .find(|f| f.kind == FindingKind::ReusedShots)
            .unwrap();
        assert_eq!(
            (reused.percent, &reused.scene_ids[..]),
            (Some(25), &["s0".to_string()][..])
        );
    }

    #[test]
    fn figures_are_looked_up_in_the_research() {
        let none = Origins::new();
        let known = "It weighed 1,500 kg in 1984, and 37.5 percent was gone in 3 days.";
        assert!(look(known, None, &none).findings.is_empty());
        let found = look("It weighed 1,600 kg, or 1,600 bags of 2.5 kg.", None, &none);
        assert_eq!(found.findings[0].kind, FindingKind::UncheckedFigures);
        assert_eq!(found.findings[0].quotes, ["1,600", "2.5"]);

        let mut alone = episode(known, None, &none);
        alone.source_count = 0;
        let found = check(&alone, &[], &[]);
        assert_eq!(kinds(&found), [FindingKind::NoSources]);
        assert_eq!(found.findings[0].level, FindingLevel::Fix);
    }

    #[test]
    fn careful_subjects_and_invented_experts() {
        let of = |headline: &str, text: &str| -> Vec<Subject> {
            sensitive(headline, text)
                .into_iter()
                .map(|(s, _)| s)
                .collect()
        };
        assert_eq!(
            of("Gejala kanker yang sering diabaikan", ""),
            [Subject::Health]
        );
        assert_eq!(
            of("", "Kasus bunuh diri. Bunuh diri bisa dicegah."),
            [Subject::SelfHarm]
        );
        assert_eq!(of("Why investors fear crypto", ""), [Subject::Money]);
        // Once in passing is not a subject.
        assert!(of("Why sharks lose teeth", "A doctor counted them.").is_empty());

        let none = Origins::new();
        let script = "As a doctor I see this disease every day. This disease is rare.";
        let found = look(script, None, &none);
        assert_eq!(
            kinds(&found),
            [FindingKind::ExpertClaim, FindingKind::Sensitive]
        );
    }

    #[test]
    fn the_first_seconds_need_a_quick_sentence_and_a_change() {
        let none = Origins::new();
        let mut doc = document(&[("hook_title_card", ""), ("motion_canvas", "")]);
        let quick = "An octopus has three hearts. One of them stops.";
        assert!(!kinds(&look(quick, Some(&doc), &none)).contains(&FindingKind::StillOpening));
        doc.scenes[0].moment = None;
        let slow = look(
            "In this video we look at octopuses. They have three hearts.",
            Some(&doc),
            &none,
        );
        let found = kinds(&slow);
        assert!(found.contains(&FindingKind::SlowOpening));
        assert!(found.contains(&FindingKind::StillOpening));
        doc.scenes[0].duration_ms = 3_000;
        assert!(!kinds(&look(quick, Some(&doc), &none)).contains(&FindingKind::StillOpening));
    }

    #[test]
    fn long_enough_for_ad_breaks_or_nearly() {
        let near = document(&[("character_explain", ""); 42]);
        let far = document(&[("character_explain", ""); 30]);
        let none = Origins::new();
        assert_eq!(
            kinds(&look("", Some(&near), &none)),
            [FindingKind::NearAdBreaks]
        );
        assert!(look("", Some(&far), &none).findings.is_empty());
    }
}
