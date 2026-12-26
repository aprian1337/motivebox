//! Lays the sounds of an episode. One question sees the whole film, so that a sound comes back
//! because it means something and not because every scene chose it for itself.

use super::film::{ask_with_pictures, film_facts};
use super::publishing::stored_scenes;
use super::*;
use crate::productions::set_soundtrack;
use motivebox_core::sounds::{SoundtrackDraft, sound_guide};

pub(super) async fn run(ctx: &StageContext<'_>, job: &JobRecord) -> Result<StageOutcome> {
    let sounds = write_track(ctx, job, None).await?;
    Ok(StageOutcome::Completed(json!({ "sounds": sounds })))
}

/// The last step of a film, or of one new scene. The scenes that are not in `new` keep their sounds. A film without sounds is worth more than none, so
/// this never fails because of them. The answer is how many there are now.
pub(super) async fn lay_sounds(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    new: Option<&[String]>,
) -> Result<Option<usize>> {
    match write_track(ctx, job, new).await {
        Ok(sounds) => Ok(Some(sounds)),
        Err(err @ MotiveboxError::Conflict(_)) => Err(err),
        Err(err) => {
            warn!(job_id = %job.id, error = %err, "the film stays without new sounds");
            Ok(None)
        }
    }
}

async fn write_track(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    new: Option<&[String]>,
) -> Result<usize> {
    let video_id = require_video(job)?;
    let org = job.organization_id;
    let doc = stored_scenes(ctx, org, video_id).await?;
    let video = load_context(&ctx.pool, org, video_id).await?;
    let progress = async |pct: i16, doing: &str| {
        ctx.jobs
            .mark_progress(job.id, job.attempt, pct, Some(doing), None)
            .await
    };
    progress(90, "Choosing the sounds").await?;
    let task = task(&doc, &video, new);
    let ask = async |step: &str, user_prompt: String| -> Result<SoundtrackDraft> {
        let request = StructuredLlmRequest {
            system_prompt: sound_guide(),
            user_prompt,
            images: vec![],
            json_schema_name: "SoundtrackV1".to_string(),
            json_schema: SoundtrackDraft::schema(),
            temperature: Some(0.7),
        };
        ask_with_pictures(ctx, job, step, request).await
    };
    let first = ask("sounds-0", task.clone()).await?;
    progress(95, "Listening to the sounds").await?;
    let again = format!(
        "{task}\n\nYou laid this. Your idea: {}\n\n{}\nGo through the film once more from its first \
         second, as somebody who hears it on a phone. Which sounds would they not miss? Which one \
         do they hear too often, or too loudly? Where would the real thing sound different? Is \
         there one moment they remember? Answer with the whole track as it should be.",
        first.idea,
        first.listened_to(&doc),
    );
    let track = ask("sounds-1", again).await?;
    let mut tracks = track.tracks(&doc);
    if let Some(new) = new {
        tracks.retain(|track| new.contains(&track.scene_id));
    }
    set_soundtrack(&ctx.pool, org, video_id, &tracks).await?;
    Ok(tracks.iter().map(|track| track.sounds.len()).sum())
}

/// Everything about the film that decides what is heard, in seconds of the film.
fn task(doc: &SceneDocumentV1, video: &VideoContext, new: Option<&[String]>) -> String {
    let seconds = |ms: u32| f64::from(ms) / 1000.0;
    let mut text = format!(
        "{}\nMusic: {}\n",
        film_facts(doc, video),
        if doc.audio.bgm_asset_id.is_some() {
            "plays quietly under everything"
        } else {
            "none"
        }
    );
    for (i, scene) in doc.scenes.iter().enumerate() {
        let end = scene.start_ms + scene.duration_ms;
        text += &format!(
            "\n## Scene {}, {:.2} to {:.2} s\nShows: {}\nLeaves with: {}\nSaid: ",
            i + 1,
            seconds(scene.start_ms),
            seconds(end),
            scene.visual_prompt,
            json!(scene.transition_out).as_str().unwrap_or("cut"),
        );
        let said = doc.captions.words.iter();
        let mut speaker = None;
        for word in said.filter(|word| (scene.start_ms..end).contains(&word.start_ms)) {
            if speaker != word.speaker.as_deref() {
                speaker = word.speaker.as_deref();
                text += &format!("({}) ", speaker.unwrap_or("narrator"));
            }
            text += &format!("[{:.2}] {} ", seconds(word.start_ms), word.word);
        }
        text.push('\n');
        if let Some(silence) = &scene.silence {
            text += &format!(
                "The music stops at {:.2} s for {:.1} s.\n",
                seconds(scene.start_ms + silence.at_ms),
                seconds(silence.for_ms)
            );
        }
        match &scene.custom {
            Some(custom) if !custom.happens.is_empty() => {
                text.push_str("Happens in the picture:\n");
                for it in &custom.happens {
                    text += &format!("[{:.2}] {}\n", seconds(scene.start_ms + it.at_ms), it.what);
                }
            }
            // Drawn before scenes said what happens in them.
            Some(custom) => {
                text += &format!(
                    "Drawn by this code, where t = 0 is {:.2} s of the film:\n{}\n",
                    seconds(scene.start_ms),
                    custom.code
                );
            }
            None => {
                let shown = scene.motion_elements.iter().map(|it| json!(it).to_string());
                text += &format!("On the screen: {}\n", shown.collect::<Vec<_>>().join(" "));
            }
        }
        let theirs = new.is_some_and(|new| !new.contains(&scene.scene_id));
        if theirs && !scene.sounds.is_empty() {
            text += &format!("Its sounds, from its start: {}\n", json!(scene.sounds));
        }
    }
    if let Some(new) = new {
        let numbers = (doc.scenes.iter().enumerate())
            .filter(|(_, scene)| new.contains(&scene.scene_id))
            .map(|(i, _)| (i + 1).to_string());
        text += &format!(
            "\nNew here: scene {}. The sounds of the others stay, so lay only what starts in a new \
             one.\n",
            numbers.collect::<Vec<_>>().join(", ")
        );
    }
    text
}
