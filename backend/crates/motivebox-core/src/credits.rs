use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Base retail anchor from MOTIVEBOX.md Section 5.1: 1 Credit = Rp 200.
pub const CREDIT_BASE_IDR: i64 = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum VoiceQualityTier {
    Fast,
    Studio,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum BillableOperation {
    TopicResearch,
    /// Three searches and the ideas made from them, each with its own research.
    TopicIdeas,
    ScriptAndHooks {
        seconds: u32,
    },
    ScenePlan {
        seconds: u32,
    },
    /// The words of a whole episode in another language.
    Translation {
        seconds: u32,
    },
    AiCoEditorPatch,
    VoiceTts {
        tier: VoiceQualityTier,
        char_count: u32,
    },
    /// One short line to judge a voice by.
    VoicePreview {
        tier: VoiceQualityTier,
    },
    SceneImage,
    /// A video clip of this length, without sound.
    SceneClip {
        seconds: u32,
    },
    /// A scene drawn from scratch: written, looked at and corrected.
    CustomScene,
    /// A whole episode, edited in code: what its scenes share, the search for footage, and each scene.
    Film {
        scenes: u32,
        /// Whether what the scenes share has to be built first.
        world: bool,
    },
    /// Every sound of an episode, chosen anew. Part of the price of a film.
    Soundtrack {
        seconds: u32,
    },
    /// Camera footage for a whole episode: what to look for, and a look at the finds for each scene.
    FootageMatch {
        seconds: u32,
    },
    /// Titles, a description, tags and lines for a thumbnail.
    PublishKit,
    /// The parts of a long episode that stand on their own.
    ShortMoments,
    CharacterTurnaroundSheet,
    ImageVisionCheck,
    SttAlignment {
        duration_sec: u32,
    },
    PaygExport1080p {
        duration_sec: u32,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CreditLineItem {
    pub label: String,
    pub credits: i64,
    pub retail_idr: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct VideoCreditEstimate {
    pub items: Vec<CreditLineItem>,
    pub total_credits: i64,
    pub total_retail_idr: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct VideoEstimateInput {
    pub include_research: bool,
    pub include_script: bool,
    pub include_scene_plan: bool,
    pub voice_tier: Option<VoiceQualityTier>,
    pub narration_chars: u32,
    pub image_generations: u32,
    pub include_payg_export: bool,
    pub duration_sec: u32,
}

/// For every started half minute of a finished video.
pub const EXPORT_PER_HALF_MINUTE: i64 = 2;

/// Up to this length an episode costs the base price. Longer ones take more questions.
const INCLUDED_SEC: u32 = 120;

/// The base price, and `per_minute` for every started minute above what is included.
fn by_length(base: i64, per_minute: i64, seconds: u32) -> i64 {
    base + per_minute * i64::from(seconds.saturating_sub(INCLUDED_SEC).div_ceil(60))
}

/// Deterministic credit pricing matching MOTIVEBOX.md Section 5.1.
pub fn estimate_operation_credits(op: BillableOperation) -> i64 {
    match op {
        BillableOperation::TopicResearch => 3,
        BillableOperation::TopicIdeas => 24,
        BillableOperation::ScriptAndHooks { seconds } => by_length(8, 3, seconds),
        BillableOperation::ScenePlan { seconds } => by_length(8, 6, seconds),
        BillableOperation::Translation { seconds } => by_length(8, 4, seconds),
        BillableOperation::AiCoEditorPatch => 1,
        BillableOperation::VoiceTts { tier, char_count } => {
            if char_count == 0 {
                return 0;
            }
            let blocks_500 = i64::from(char_count.div_ceil(500));
            let per_block = match tier {
                VoiceQualityTier::Fast => 5,
                VoiceQualityTier::Studio => 10,
            };
            blocks_500 * per_block
        }
        BillableOperation::VoicePreview { tier } => match tier {
            VoiceQualityTier::Fast => 2,
            VoiceQualityTier::Studio => 4,
        },
        BillableOperation::SceneImage => 8,
        BillableOperation::SceneClip { seconds } => i64::from(seconds) * 7,
        BillableOperation::CustomScene => 30,
        BillableOperation::Film { scenes, world } => 30 * (i64::from(world) + i64::from(scenes)),
        BillableOperation::Soundtrack { seconds } => by_length(40, 10, seconds),
        BillableOperation::FootageMatch { seconds } => by_length(6, 4, seconds),
        BillableOperation::PublishKit => 5,
        BillableOperation::ShortMoments => 6,
        BillableOperation::CharacterTurnaroundSheet => 20,
        BillableOperation::ImageVisionCheck => 1,
        BillableOperation::SttAlignment { duration_sec } => {
            if duration_sec == 0 {
                return 0;
            }
            i64::from(duration_sec.div_ceil(60)) * 2
        }
        BillableOperation::PaygExport1080p { duration_sec } => {
            if duration_sec == 0 {
                return 0;
            }
            i64::from(duration_sec.div_ceil(30)) * EXPORT_PER_HALF_MINUTE
        }
    }
}

/// Narration of a minute, spaces included.
const CHARS_PER_MINUTE: u32 = 950;

/// What the better ElevenLabs voice takes for an episode of this length.
pub fn elevenlabs_episode_credits(minutes: u32) -> i64 {
    estimate_operation_credits(BillableOperation::VoiceTts {
        tier: VoiceQualityTier::Studio,
        char_count: minutes * CHARS_PER_MINUTE,
    })
}

/// What an episode of this length usually takes from topic to export: every step once at its usual
/// level, camera footage, and the built-in voice, which is free. For people who choose a pack.
pub fn typical_episode_credits(minutes: u32) -> i64 {
    let seconds = minutes * 60;
    [
        BillableOperation::TopicResearch,
        BillableOperation::ScriptAndHooks { seconds },
        BillableOperation::ScenePlan { seconds },
        BillableOperation::FootageMatch { seconds },
        BillableOperation::PublishKit,
        BillableOperation::PaygExport1080p {
            duration_sec: seconds,
        },
    ]
    .into_iter()
    .map(estimate_operation_credits)
    .sum()
}

/// About how many scenes an episode of this length gets, before they are planned.
pub fn usual_scenes(seconds: u32) -> u32 {
    seconds.div_ceil(5)
}

/// What it takes when AI edits an episode of this length itself, instead of the camera footage that
/// is counted above.
pub fn film_episode_credits(minutes: u32) -> i64 {
    estimate_operation_credits(BillableOperation::Film {
        scenes: usual_scenes(minutes * 60),
        world: true,
    })
}

pub fn estimate_video_credits(input: &VideoEstimateInput) -> VideoCreditEstimate {
    let mut items = Vec::new();
    let mut push = |label: &str, credits: i64| {
        if credits > 0 {
            items.push(CreditLineItem {
                label: label.to_string(),
                credits,
                retail_idr: credits * CREDIT_BASE_IDR,
            });
        }
    };

    if input.include_research {
        push(
            "Topic Research",
            estimate_operation_credits(BillableOperation::TopicResearch),
        );
    }
    if input.include_script {
        push(
            "Script & Hook Variations",
            estimate_operation_credits(BillableOperation::ScriptAndHooks {
                seconds: input.duration_sec,
            }),
        );
    }
    if input.include_scene_plan {
        push(
            "Scene Plan (SceneDocumentV1)",
            estimate_operation_credits(BillableOperation::ScenePlan {
                seconds: input.duration_sec,
            }),
        );
    }
    if let Some(tier) = input.voice_tier {
        let cr = estimate_operation_credits(BillableOperation::VoiceTts {
            tier,
            char_count: input.narration_chars,
        });
        let label = match tier {
            VoiceQualityTier::Fast => "Voice Synthesis (Fast)",
            VoiceQualityTier::Studio => "Voice Synthesis (Studio)",
        };
        push(label, cr);
    }
    if input.image_generations > 0 {
        let cr = i64::from(input.image_generations)
            * estimate_operation_credits(BillableOperation::SceneImage);
        push(
            &format!("Scene Visuals ({} images)", input.image_generations),
            cr,
        );
    }
    if input.include_payg_export {
        let cr = estimate_operation_credits(BillableOperation::PaygExport1080p {
            duration_sec: input.duration_sec,
        });
        push("1080p MP4 Export (PAYG)", cr);
    }

    let total_credits: i64 = items.iter().map(|i| i.credits).sum();
    VideoCreditEstimate {
        items,
        total_credits,
        total_retail_idr: total_credits * CREDIT_BASE_IDR,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commerce::CreditPack;

    #[test]
    fn matches_spec_worked_example_sprite_reuse_60s_video() {
        // Independent spec literal from MOTIVEBOX.md Section 5.1:
        // Research(3) + Script(8) + ScenePlan(8) + Fast Voice 60s(10) + 6 images(48) + Export 60s(4) = 81 cr (Rp 16,200)
        let est = estimate_video_credits(&VideoEstimateInput {
            include_research: true,
            include_script: true,
            include_scene_plan: true,
            voice_tier: Some(VoiceQualityTier::Fast),
            narration_chars: 950,
            image_generations: 6,
            include_payg_export: true,
            duration_sec: 60,
        });

        assert_eq!(est.total_credits, 81);
        assert_eq!(est.total_retail_idr, 16_200);
    }

    #[test]
    fn matches_spec_worked_example_full_illustrated_60s_video_with_regens() {
        // Independent spec literal from MOTIVEBOX.md Section 5.1:
        // Research(3) + Script(8) + ScenePlan(8) + Studio Voice 60s(20) + 12 images(96) + Export 60s(4) = 139 cr (Rp 27,800)
        let est = estimate_video_credits(&VideoEstimateInput {
            include_research: true,
            include_script: true,
            include_scene_plan: true,
            voice_tier: Some(VoiceQualityTier::Studio),
            narration_chars: 950,
            image_generations: 12,
            include_payg_export: true,
            duration_sec: 60,
        });

        assert_eq!(est.total_credits, 139);
        assert_eq!(est.total_retail_idr, 27_800);
    }

    #[test]
    fn a_long_pack_makes_thirty_four_episodes_of_ten_minutes() {
        assert_eq!(
            [1, 3, 5, 10].map(typical_episode_credits),
            [34, 55, 89, 174]
        );
        assert_eq!(CreditPack::Long.credits() / typical_episode_credits(10), 34);
    }

    #[test]
    fn a_sample_and_the_rest_cost_what_the_whole_film_costs() {
        let film =
            |scenes, world| estimate_operation_credits(BillableOperation::Film { scenes, world });
        assert_eq!(film(1, true) + film(11, false), film(12, true));
        assert_eq!(film_episode_credits(1), film(12, true));
    }

    #[test]
    fn long_episodes_pay_by_the_minute_and_short_ones_as_before() {
        let plan = |seconds| estimate_operation_credits(BillableOperation::ScenePlan { seconds });
        assert_eq!([plan(0), plan(60), plan(120)], [8, 8, 8]);
        assert_eq!([plan(121), plan(180), plan(600)], [14, 14, 56]);
        let script = BillableOperation::ScriptAndHooks { seconds: 600 };
        assert_eq!(estimate_operation_credits(script), 32);
        let footage = BillableOperation::FootageMatch { seconds: 480 };
        assert_eq!(estimate_operation_credits(footage), 30);
    }
}
