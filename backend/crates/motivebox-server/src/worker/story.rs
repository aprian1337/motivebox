//! Writes the script of a story: who is in it, how they sound, what they say and what happens
//! while nobody speaks.

use super::*;
use motivebox_core::director::Part;
use motivebox_core::story::{
    self, Cast, DraftLine, StoryDraft, cast_schema, lines_schema, voice_list, write_lines,
};

/// Characters leave room for looks and reactions, so they say less in a minute than a narrator.
const WORDS_PER_MINUTE: u32 = 115;

pub(super) async fn write(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    video: &VideoContext,
) -> Result<StageOutcome> {
    let video_id = require_video(job)?;
    let seconds = video.target_duration_sec.unsigned_abs();
    let known = match video.cast() {
        Some(cast) => Some(cast),
        None => channel_cast(&ctx.pool, job.organization_id, video.project_id).await?,
    };
    let written = if seconds >= LONG_SCRIPT_SEC {
        write_long(ctx, job, video, known.as_ref()).await?
    } else {
        write_short(ctx, job, video, known.as_ref()).await?
    };
    let (cast, script) = written;
    if !story::has_speakers(&script) {
        return Err(MotiveboxError::provider_transient(
            "script",
            "the model wrote a story in which nobody speaks",
        ));
    }
    // An opening line to swap has no place where characters answer each other.
    save_new_script(
        ctx,
        job,
        video_id,
        Direction::Story,
        &script,
        Some(&cast),
        json!([]),
    )
    .await?;
    Ok(StageOutcome::Completed(json!({
        "words": words_in(&spoken(&script)),
        "characters": cast.characters.len()
    })))
}

fn guide(video: &VideoContext, known: Option<&Cast>) -> String {
    let cast = match known {
        Some(cast) if !cast.characters.is_empty() => format!(
            "\nThe characters of this channel, with their voices:\n{}\nThe narrator so far: {}\n",
            json!(cast.characters),
            json!(cast.narrator)
        ),
        _ => String::new(),
    };
    format!(
        "{}\nThe voices:\n{}{cast}\nWrite in {}. Wishes of this channel, which win over \
         the rules above: {}{}",
        Direction::Story.guide(Part::Script),
        voice_list(),
        video.language_name(),
        video.tone_rules(),
        video.content_rules()
    )
}

/// The cast and the script of a draft. Only those who say something are kept.
fn finished(
    narrator: story::Voice,
    characters: Vec<story::Character>,
    lines: &[DraftLine],
) -> (Cast, String) {
    let mut cast = Cast {
        narrator,
        characters,
    }
    .mended();
    let script = write_lines(lines, &cast);
    let speaks = |name: &str| {
        lines.iter().any(|l| {
            l.who
                .as_deref()
                .is_some_and(|who| who.trim().eq_ignore_ascii_case(name))
        })
    };
    cast.characters.retain(|c| speaks(&c.name));
    (cast, script)
}

async fn write_short(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    video: &VideoContext,
    known: Option<&Cast>,
) -> Result<(Cast, String)> {
    let seconds = video.target_duration_sec.unsigned_abs();
    let words = (seconds * WORDS_PER_MINUTE / 60).max(15);
    let (narrator, characters) = cast_schema();
    let schema = json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["narrator", "characters", "lines"],
        "properties": {
            "narrator": narrator,
            "characters": characters,
            "lines": lines_schema()
        }
    });
    let question = |user_prompt: String, temperature: f32| StructuredLlmRequest {
        system_prompt: guide(video, known),
        user_prompt,
        json_schema_name: "StoryV1".to_string(),
        json_schema: schema.clone(),
        temperature: Some(temperature),
        images: vec![],
    };
    let length = format!(
        "{seconds} seconds, which is about {words} spoken words with their pauses and actions"
    );
    let title = &video.title;
    let brief = &video.topic_brief;
    let draft: StoryDraft = ask(
        ctx,
        job,
        "llm",
        question(
            format!(
                "Title: {title}\nWhat the creator wants: {brief}\n\nWrite the story for {length}."
            ),
            0.8,
        ),
    )
    .await?;
    let (cast, script) = finished(draft.narrator, draft.characters, &draft.lines);
    if script.is_empty() {
        return Err(MotiveboxError::provider_transient(
            "script",
            "the model returned an empty story",
        ));
    }
    ctx.jobs
        .mark_progress(job.id, job.attempt, 60, Some("reading_again"), None)
        .await?;
    let second: Result<StoryDraft> = ask(
        ctx,
        job,
        "edit",
        question(
            format!(
                "Title: {title}\nWhat the creator wants: {brief}\n\nA colleague wrote this draft for \
                 {length}. A name stands in front of who speaks, > in front of what happens in \
                 silence, and the rest is the narrator:\n{script}\n\nIts cast:\n{}\nIts narrator: {}\n\n\
                 You owe it nothing. Read it aloud and mend what makes a viewer leave: a slow start, a \
                 line that explains, two characters who talk alike, a joke without room, a narrator who \
                 is not needed, an ending that was clear from the start. Keep what is good. Return the \
                 whole story.",
                json!(cast.characters),
                json!(cast.narrator)
            ),
            0.5,
        ),
    )
    .await;
    match second {
        Ok(edited) => {
            let better = finished(edited.narrator, edited.characters, &edited.lines);
            // An editor that cuts half of it has misunderstood the job.
            let kept = words_in(&spoken(&better.1)) * 3 >= words_in(&spoken(&script)) * 2;
            Ok(if kept && story::has_speakers(&better.1) {
                better
            } else {
                (cast, script)
            })
        }
        Err(err) => {
            warn!(job_id = %job.id, error = %err, "keeping the first draft of the story");
            Ok((cast, script))
        }
    }
}

/// The whole plot and the cast first, then one chapter after the other.
async fn write_long(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    video: &VideoContext,
    known: Option<&Cast>,
) -> Result<(Cast, String)> {
    #[derive(Deserialize, Serialize)]
    struct PlannedChapter {
        title: String,
        happens: String,
    }
    #[derive(Deserialize)]
    struct Outline {
        narrator: story::Voice,
        characters: Vec<story::Character>,
        chapters: Vec<PlannedChapter>,
    }
    #[derive(Deserialize)]
    struct Written {
        lines: Vec<DraftLine>,
    }
    let seconds = video.target_duration_sec.unsigned_abs();
    let count = chapter_count(seconds);
    let words = seconds * WORDS_PER_MINUTE / 60 / count;
    let text = json!({ "type": "string" });
    let (narrator, characters) = cast_schema();
    let question = |name: &str, user_prompt: String, json_schema| StructuredLlmRequest {
        system_prompt: guide(video, known),
        user_prompt,
        json_schema_name: name.to_string(),
        json_schema,
        temperature: Some(0.8),
        images: vec![],
    };
    let brief = format!(
        "Title: {}\nWhat the creator wants: {}",
        video.title, video.topic_brief
    );
    let outline: Outline = ask(
        ctx,
        job,
        "outline",
        question(
            "StoryOutlineV1",
            format!(
                "{brief}\n\nPlan a story of {} minutes in {count} chapters. Return the cast and the \
                 chapters: a title of 2 to 6 words that gives nothing away, and what happens, in 2 to 4 \
                 sentences: what somebody tries, what goes wrong and what is different afterwards. Each \
                 chapter ends worse or stranger than it began, until the last one pays off the first.",
                seconds.div_ceil(60)
            ),
            json!({
                "type": "object",
                "additionalProperties": false,
                "required": ["narrator", "characters", "chapters"],
                "properties": {
                    "narrator": narrator,
                    "characters": characters,
                    "chapters": { "type": "array", "items": {
                        "type": "object",
                        "additionalProperties": false,
                        "required": ["title", "happens"],
                        "properties": { "title": text, "happens": text }
                    } }
                }
            }),
        ),
    )
    .await?;
    let cast = Cast {
        narrator: outline.narrator,
        characters: outline.characters,
    }
    .mended();
    if outline.chapters.is_empty() || cast.characters.is_empty() {
        return Err(MotiveboxError::provider_transient(
            "script",
            "the model returned no plot",
        ));
    }
    let plan = json!(outline.chapters);
    let total = outline.chapters.len();
    let mut script = String::new();
    for (i, chapter) in outline.chapters.iter().enumerate() {
        ctx.jobs
            .mark_progress(
                job.id,
                job.attempt,
                (15 + 80 * i / total) as i16,
                Some("writing_chapters"),
                None,
            )
            .await?;
        let so_far = script.chars().count();
        let before: String = script.chars().skip(so_far.saturating_sub(2_500)).collect();
        let place = match i {
            0 => "It opens the video.".to_string(),
            _ => format!("The story so far ends with:\n{before}\n\nGo on from there."),
        };
        let written: Written = ask(
            ctx,
            job,
            &format!("chapter_{i}"),
            question(
                "StoryChapterV1",
                format!(
                    "{brief}\n\nThe cast, which stays as it is:\n{}\nThe chapters:\n{plan}\n\n{place}\n\
                     Write chapter {} of {total}, \"{}\", with about {words} spoken words. {}",
                    json!(cast.characters),
                    i + 1,
                    chapter.title,
                    if i + 1 == total {
                        "It ends the story."
                    } else {
                        "It stops where the viewer has to know what happens next."
                    }
                ),
                json!({
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["lines"],
                    "properties": { "lines": lines_schema() }
                }),
            ),
        )
        .await?;
        let lines = write_lines(&written.lines, &cast);
        if spoken(&lines).trim().is_empty() {
            return Err(MotiveboxError::provider_transient(
                "script",
                "the model returned an empty chapter",
            ));
        }
        let title = chapter.title.trim().trim_start_matches('#').trim();
        if i > 0 {
            script.push_str("\n\n");
        }
        script.push_str(&format!("## {title}\n\n{lines}"));
    }
    Ok((cast, script))
}
