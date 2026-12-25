//! Filmed clips and photos from free stock libraries: which ones fit a scene, and what to say about them.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;

use crate::director::Direction;
use crate::scene_dsl::{SceneDocumentV1, SceneSpec, SceneTemplate};

/// A clip outside these lengths is too short to use or too heavy to keep.
const MIN_CLIP_MS: u32 = 2_000;
pub const MAX_CLIP_MS: u32 = 60_000;
/// The short side a file needs to stay sharp in a 1080p export.
const SHARP_PX: u32 = 1080;
const USABLE_PX: u32 = 720;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum FootageSource {
    Pexels,
    Pixabay,
    Commons,
    Nasa,
}

impl FootageSource {
    pub fn name(self) -> &'static str {
        match self {
            Self::Pexels => "Pexels",
            Self::Pixabay => "Pixabay",
            Self::Commons => "Wikimedia Commons",
            Self::Nasa => "NASA",
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pexels => "pexels",
            Self::Pixabay => "pixabay",
            Self::Commons => "commons",
            Self::Nasa => "nasa",
        }
    }

    /// The one licence of a stock library.
    pub fn stock_licence(self) -> FootageLicence {
        let (name, url) = match self {
            Self::Pixabay => ("Pixabay", "https://pixabay.com/service/license-summary/"),
            _ => ("Pexels", "https://www.pexels.com/license/"),
        };
        FootageLicence {
            licence_name: name.to_string(),
            licence_url: url.to_string(),
            credit_needed: false,
        }
    }
}

/// On what terms a clip may be used. Only those that allow earning money and changes get this far.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FootageLicence {
    /// Such as "CC BY 4.0". Empty in proof from before this was kept.
    #[serde(default)]
    pub licence_name: String,
    pub licence_url: String,
    /// The author has to be named where the video is published.
    #[serde(default)]
    pub credit_needed: bool,
}

/// One size a clip can be downloaded in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FootageFile {
    pub url: String,
    pub width: u32,
    pub height: u32,
}

impl FootageFile {
    fn short_side(&self) -> u32 {
        self.width.min(self.height)
    }
}

/// A clip or a photo in a stock library.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FootageClip {
    pub source: FootageSource,
    /// The id within the library.
    pub source_id: String,
    /// What the library says it shows.
    pub title: String,
    pub page_url: String,
    pub author: String,
    pub author_url: String,
    #[serde(flatten)]
    pub licence: FootageLicence,
    pub width: u32,
    pub height: u32,
    /// Zero for a photo.
    pub duration_ms: u32,
    /// A photo instead of a clip.
    pub still: bool,
    /// A still of the clip, or a small version of the photo.
    pub poster_url: String,
    /// A small file to watch it before choosing. A photo repeats its small version here.
    pub preview_url: String,
    #[serde(skip)]
    #[schema(ignore)]
    pub files: Vec<FootageFile>,
}

impl FootageClip {
    fn is_wide(&self) -> bool {
        self.width > self.height
    }

    /// The lightest file that stays sharp, then smaller ones in case it is too heavy.
    pub fn files_to_try(&self) -> Vec<&FootageFile> {
        let mut files: Vec<_> = self.files.iter().collect();
        files.sort_by_key(|f| f.short_side());
        let best = files
            .iter()
            .position(|f| f.short_side() >= SHARP_PX)
            .unwrap_or(files.len().saturating_sub(1));
        files.truncate(best + 1);
        files.reverse();
        files.retain(|f| f.short_side() >= USABLE_PX || f.short_side() == files_max(&self.files));
        files
    }

    pub fn credit(&self) -> FootageCredit {
        FootageCredit {
            source: self.source,
            source_id: self.source_id.clone(),
            page_url: self.page_url.clone(),
            author: self.author.clone(),
            author_url: self.author_url.clone(),
            licence: self.licence.clone(),
        }
    }
}

fn files_max(files: &[FootageFile]) -> u32 {
    files.iter().map(FootageFile::short_side).max().unwrap_or(0)
}

/// Where a clip in an episode came from. Kept with the file as proof of its licence.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FootageCredit {
    pub source: FootageSource,
    pub source_id: String,
    pub page_url: String,
    pub author: String,
    pub author_url: String,
    #[serde(flatten)]
    pub licence: FootageLicence,
}

/// How many shots the automatic search gives a scene.
pub fn shots_for(scene_ms: u32, direction: Direction) -> usize {
    (scene_ms / direction.shot_ms()).clamp(1, 3) as usize
}

/// Puts the clips that need no loop, no hard crop and no upscaling first. The library's own order,
/// which follows the search words, decides between equals.
pub fn rank(mut clips: Vec<FootageClip>, wide: bool, scene_ms: u32) -> Vec<FootageClip> {
    clips.retain(|c| {
        let usable = c.still || (MIN_CLIP_MS..=MAX_CLIP_MS).contains(&c.duration_ms);
        usable && !c.files.is_empty()
    });
    clips.sort_by_key(|c| {
        let wrong_way = c.is_wide() != wide;
        // A wide clip cut to an upright frame keeps a third of its width.
        let sharp = if wrong_way && c.is_wide() {
            c.height
        } else {
            c.width.min(c.height)
        } >= SHARP_PX;
        u8::from(wrong_way) * 2 + u8::from(!c.still && c.duration_ms < scene_ms) + u8::from(!sharp)
    });
    clips
}

/// Takes turns between libraries, so that neither hides the other.
pub fn interleave(lists: Vec<Vec<FootageClip>>) -> Vec<FootageClip> {
    let mut lists: Vec<_> = lists.into_iter().map(Vec::into_iter).collect();
    let mut out = Vec::new();
    loop {
        let before = out.len();
        out.extend(lists.iter_mut().filter_map(Iterator::next));
        if out.len() == before {
            return out;
        }
    }
}

/// Whether the search for a whole episode may touch a scene. A comparison covers most of its picture.
pub fn wants_footage(scene: &SceneSpec) -> bool {
    scene.background_clip.is_none() && scene.template != SceneTemplate::SplitCompare
}

/// What to look for, for the scenes that camera footage suits.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct FootagePlan {
    pub scenes: Vec<FootageWish>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FootageWish {
    pub scene_id: String,
    /// A photo suits it better than a clip.
    #[serde(default)]
    pub photo: bool,
    /// The first is exact, the second simpler.
    pub queries: Vec<String>,
}

impl FootagePlan {
    pub fn llm_schema() -> serde_json::Value {
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["scenes"],
            "properties": { "scenes": { "type": "array", "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["scene_id", "photo", "queries"],
                "properties": {
                    "scene_id": { "type": "string" },
                    "photo": { "type": "boolean" },
                    "queries": { "type": "array", "items": { "type": "string" } }
                }
            } } }
        })
    }

    /// Drops scenes that do not exist, already have a clip or come twice, and empty searches.
    pub fn for_document(self, doc: &SceneDocumentV1) -> Vec<FootageWish> {
        let mut open: HashSet<&str> = doc
            .scenes
            .iter()
            .filter(|s| wants_footage(s))
            .map(|s| s.scene_id.as_str())
            .collect();
        self.scenes
            .into_iter()
            .filter_map(|wish| {
                let queries: Vec<String> = wish
                    .queries
                    .iter()
                    .map(|q| q.split_whitespace().take(8).collect::<Vec<_>>().join(" "))
                    .filter(|q| !q.is_empty())
                    .take(2)
                    .collect();
                (!queries.is_empty() && open.remove(wish.scene_id.as_str()))
                    .then_some(FootageWish { queries, ..wish })
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clip(id: &str, width: u32, height: u32, duration_ms: u32) -> FootageClip {
        FootageClip {
            source: FootageSource::Pexels,
            source_id: id.to_string(),
            title: String::new(),
            page_url: String::new(),
            author: String::new(),
            author_url: String::new(),
            licence: FootageSource::Pexels.stock_licence(),
            width,
            height,
            duration_ms,
            still: false,
            poster_url: String::new(),
            preview_url: String::new(),
            files: vec![FootageFile {
                url: id.to_string(),
                width,
                height,
            }],
        }
    }

    fn ids(clips: &[FootageClip]) -> Vec<&str> {
        clips.iter().map(|c| c.source_id.as_str()).collect()
    }

    #[test]
    fn upright_sharp_and_long_enough_clips_come_first() {
        let found = vec![
            clip("wide", 1920, 1080, 9_000),
            clip("short", 1080, 1920, 3_000),
            clip("fits", 1080, 1920, 9_000),
            clip("blink", 1080, 1920, 900),
            clip("endless", 1080, 1920, 90_000),
            clip("fits too", 2160, 3840, 9_000),
            clip("wide and soft", 1280, 720, 9_000),
        ];
        assert_eq!(
            ids(&rank(found, false, 5_000)),
            ["fits", "fits too", "short", "wide", "wide and soft"]
        );
    }

    #[test]
    fn a_photo_has_no_length_to_be_judged_by() {
        let photo = |id, width, height| FootageClip {
            still: true,
            ..clip(id, width, height, 0)
        };
        let found = vec![photo("wide", 2560, 1700), photo("upright", 1700, 2560)];
        assert_eq!(ids(&rank(found, false, 5_000)), ["upright", "wide"]);
    }

    #[test]
    fn takes_the_lightest_sharp_file_and_smaller_ones_after_it() {
        let mut c = clip("c", 2160, 3840, 9_000);
        c.files = [(2160, 3840), (360, 640), (1080, 1920), (720, 1280)]
            .map(|(width, height)| FootageFile {
                url: width.to_string(),
                width,
                height,
            })
            .to_vec();
        let urls = |c: &FootageClip| -> Vec<String> {
            c.files_to_try().iter().map(|f| f.url.clone()).collect()
        };
        assert_eq!(urls(&c), ["1080", "720"]);
        c.files.retain(|f| f.width == 360);
        assert_eq!(urls(&c), ["360"], "the only file is better than none");
    }

    #[test]
    fn libraries_take_turns() {
        let a = vec![
            clip("a1", 1, 1, 1),
            clip("a2", 1, 1, 1),
            clip("a3", 1, 1, 1),
        ];
        let b = vec![clip("b1", 1, 1, 1)];
        assert_eq!(ids(&interleave(vec![a, b])), ["a1", "b1", "a2", "a3"]);
    }
}
