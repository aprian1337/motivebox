//! Edits an episode in code: first what its scenes share, then footage, then every scene. Each is
//! played by the renderer, looked at and corrected before it reaches the episode.

use std::sync::atomic::{AtomicUsize, Ordering};

use super::publishing::stored_scenes;
use super::soundtrack::lay_sounds;
use super::*;
use motivebox_core::custom_scene::{
    CustomScene, OVER_FOOTAGE_GUIDE, SceneTools, ToolPackage, is_open,
};
use motivebox_core::director::Part;
use motivebox_core::film::{
    SceneDraft, WorldDraft, brief_with_wish, scene_guide, storyboard, unmade, wants_camera,
    world_guide,
};
use motivebox_core::scene_dsl::{StyleTokens, VisualStylePreset, World};

/// How often a scene may be written: once, once more after looking at it, and twice to fix what is
/// still wrong.
const SCENE_ROUNDS: usize = 4;
const WORLD_ROUNDS: usize = 3;
/// The length of the scene that shows the world to whoever builds it.
const SHEET_MS: u32 = 4_000;
const SCENES_AT_ONCE: usize = 4;
/// Looks at a scene take turns on a small renderer, and an export goes first.
const RENDERER_PATIENCE: Duration = Duration::from_secs(20 * 60);
/// How often one question is asked before the whole job starts again.
const ASKED: usize = 3;
/// Pictures of one clip, in one image of four by three.
const CLIP_FRAMES: usize = 12;

/// What the renderer saw when it played a scene.
#[derive(Debug, Deserialize)]
struct SceneCheck {
    problems: Vec<String>,
    /// JPEG in base64, from the start of the scene to its end.
    pictures: Vec<String>,
}

/// What the renderer made of the packages that some code imports.
#[derive(Debug, Deserialize)]
struct PackedTools {
    /// Why the code cannot run, for whoever wrote it.
    problems: Vec<String>,
    packages: Vec<ToolPackage>,
    /// Empty when nothing is imported.
    code: String,
}

type Lease = watch::Receiver<LeaseStatus>;

fn still_wanted(lease: &Lease) -> Result<()> {
    if *lease.borrow() == LeaseStatus::Active {
        return Ok(());
    }
    Err(MotiveboxError::Conflict(
        "job canceled or lease lost".to_string(),
    ))
}

/// One scene that shows what the film will look like, before the others are made.
#[derive(Deserialize)]
struct Sample {
    scene_id: String,
    /// What the creator wants to be different from the last sample.
    wish: Option<String>,
}

/// Makes everything that is not made yet, or a sample of it. Scenes that somebody made by hand stay.
pub(super) async fn run(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    lease: Lease,
) -> Result<StageOutcome> {
    let video_id = require_video(job)?;
    let org = job.organization_id;
    let doc = stored_scenes(ctx, org, video_id).await?;
    let video = load_context(&ctx.pool, org, video_id).await?;

    let sample: Option<Sample> = serde_json::from_value(job.payload_json["sample"].clone())
        .map_err(|_| MotiveboxError::Validation("the sample has no scene".to_string()))?;
    let wish = sample.as_ref().and_then(|sample| sample.wish.as_deref());

    let without_world = doc.world.as_ref().is_none_or(|world| world.code.is_empty());
    if without_world || wish.is_some() {
        let mut asked = doc.clone();
        if let Some(wish) = wish {
            let world = asked.world.get_or_insert_with(|| World {
                brief: String::new(),
                code: String::new(),
                tools: None,
            });
            world.brief = brief_with_wish(&world.brief, wish);
        }
        match build_world(ctx, job, &asked, &video, &lease).await? {
            Some(world) => {
                set_world(&ctx.pool, org, video_id, &world).await?;
            }
            None if wish.is_some() => {
                return Err(MotiveboxError::Validation(
                    "the new look did not come out right, so it stays as it was; say it in other words"
                        .to_string(),
                ));
            }
            None => {}
        }
    }
    still_wanted(&lease)?;

    let wanted = |scene: &&SceneSpec| {
        sample
            .as_ref()
            .is_none_or(|sample| sample.scene_id == scene.scene_id)
    };
    let for_camera: Vec<&SceneSpec> = unmade(&doc)
        .into_iter()
        .filter(wanted)
        .filter(|scene| wants_camera(scene) && scene.background_clip.is_none())
        .collect();
    if !for_camera.is_empty() {
        match_footage(ctx, job, &doc, &for_camera, 15..35).await?;
    }
    still_wanted(&lease)?;

    let doc = stored_scenes(ctx, org, video_id).await?;
    let open: Vec<String> = match &sample {
        Some(sample) => vec![sample.scene_id.clone()],
        None => unmade(&doc).iter().map(|s| s.scene_id.clone()).collect(),
    };
    let total = open.len().max(1);
    let finished = AtomicUsize::new(0);
    let mut waiting = Vec::with_capacity(open.len());
    for scene_id in &open {
        let (doc, video, lease, finished) = (&doc, &video, &lease, &finished);
        waiting.push(async move {
            let made = make_planned(ctx, job, doc, video, scene_id, wish, lease).await;
            let done = finished.fetch_add(1, Ordering::Relaxed) + 1;
            ctx.jobs
                .mark_progress(
                    job.id,
                    job.attempt,
                    (35 + 55 * done / total) as i16,
                    Some("Editing the scenes"),
                    None,
                )
                .await?;
            made
        });
    }
    ctx.jobs
        .mark_progress(job.id, job.attempt, 35, Some("Editing the scenes"), None)
        .await?;
    let made: Vec<bool> = futures_util::stream::iter(waiting)
        .buffer_unordered(SCENES_AT_ONCE)
        .try_collect()
        .await?;
    let made = made.into_iter().filter(|made| *made).count();
    if made == 0 && !open.is_empty() {
        return Err(MotiveboxError::Validation(
            "none of the scenes came out right, so they stay as they were; try again".to_string(),
        ));
    }
    // Scenes from before may have been worked on by hand.
    let new = (open.len() < doc.scenes.len()).then_some(open.as_slice());
    let sounds = lay_sounds(ctx, job, new).await?;
    Ok(StageOutcome::Completed(
        json!({ "sounds": sounds, "made": made, "left": open.len() - made }),
    ))
}

/// One scene the way it was planned. False when no version of it could be shown.
async fn make_planned(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    doc: &SceneDocumentV1,
    video: &VideoContext,
    scene_id: &str,
    wish: Option<&str>,
    lease: &Lease,
) -> Result<bool> {
    let video_id = require_video(job)?;
    let Some(alone) = doc.clone().scene_alone(scene_id) else {
        return Ok(false);
    };
    let scene = &alone.scenes[0];
    let clips = look_at_clips(ctx, job, scene, lease).await?;
    let mut idea = format!("What this scene shows: {}", scene.visual_prompt);
    if wants_camera(scene) && clips.is_empty() {
        idea.push_str("\nNo footage was found for it, so draw it.");
    }
    if let Some(wish) = wish {
        idea.push_str(&format!(
            "\nThe creator saw an earlier version and wants this to be different: {wish}"
        ));
    }
    let order = Order {
        task: scene_task(&alone, doc, video, &clips, &idea),
        // A plan may be longer than a wish.
        request: scene.visual_prompt.chars().take(600).collect(),
        clips,
        over: false,
        direction: doc.direction,
        base_tools: None,
        step: format!("{scene_id}-"),
    };
    let Some((custom, draft)) = make_scene(ctx, job, &alone, order, lease, None).await? else {
        return Ok(false);
    };
    set_scene_custom(
        &ctx.pool,
        job.organization_id,
        video_id,
        scene_id,
        &custom,
        &draft,
    )
    .await
}

/// One scene that a creator asked for in words, or a change to one.
pub(super) async fn run_scene(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    lease: Lease,
) -> Result<StageOutcome> {
    #[derive(Deserialize)]
    struct Wanted {
        scene_id: String,
        request: String,
        /// The drawing to change. Absent when a new one is wanted.
        base: Option<CustomScene>,
        /// The footage stays in it.
        #[serde(default)]
        over: bool,
    }
    let wanted: Wanted = serde_json::from_value(job.payload_json.clone())
        .map_err(|_| MotiveboxError::Validation("say what the scene shows".to_string()))?;
    let video_id = require_video(job)?;
    let org = job.organization_id;
    let doc = stored_scenes(ctx, org, video_id).await?;
    let video = load_context(&ctx.pool, org, video_id).await?;
    let gone = || MotiveboxError::Validation("this scene is gone".to_string());
    let alone = doc.clone().scene_alone(&wanted.scene_id).ok_or_else(gone)?;
    // Drawings from before scenes could place footage themselves lie on top of it.
    let over = wanted.base.as_ref().is_some_and(|base| base.over)
        && alone.scenes[0].background_clip.is_some();
    let clips = look_at_clips(ctx, job, &alone.scenes[0], &lease).await?;
    let mut idea = match &wanted.base {
        None => format!("What the creator wants to see: {}", wanted.request),
        Some(base) => format!(
            "The scene exists already. What the creator wants changed: {}\nChange that and keep the \
             rest, with the same keys for the same controls and the values they have now.\n\
             Its code:\n{}\nIts controls:\n{}\nWhat happens in it:\n{}\nIts silence: {}\nIts captions \
             are hidden: {}",
            wanted.request,
            base.code,
            json!(base.controls),
            json!(base.happens),
            json!(alone.scenes[0].silence),
            alone.scenes[0].hide_captions,
        ),
    };
    if wanted.over && !clips.is_empty() && !over {
        idea.push_str("\nThe footage stays the main thing that is seen.");
    }
    if over {
        idea.push_str("\n\n");
        idea.push_str(OVER_FOOTAGE_GUIDE);
    }
    let order = Order {
        task: scene_task(&alone, &doc, &video, &clips, &idea),
        request: wanted.request,
        clips,
        over,
        direction: doc.direction,
        base_tools: wanted.base.and_then(|base| base.tools),
        step: String::new(),
    };
    let progress = Some([10, 40, 60, 80]);
    let Some((custom, draft)) = make_scene(ctx, job, &alone, order, &lease, progress).await? else {
        return Err(MotiveboxError::Validation(
            "none of the drawings came out right, so the scene stays as it was; ask for one simpler picture"
                .to_string(),
        ));
    };
    let used =
        set_scene_custom(&ctx.pool, org, video_id, &wanted.scene_id, &custom, &draft).await?;
    if used && !over {
        lay_sounds(ctx, job, Some(std::slice::from_ref(&wanted.scene_id))).await?;
    }
    Ok(StageOutcome::Completed(json!({
        "scene_id": wanted.scene_id,
        "custom": custom,
        "used": used,
    })))
}

/// Stripes, for a scene that is not made yet.
const STAND_IN: &str = r#"function draw() {
  return [
    rect(0, 0, scene.w, scene.h, { fill: mix("bg", "accent", 0.25) }),
    Array.from({ length: 24 }, (_, i) => line(i * 200 - 1600, scene.h, i * 200, 0, { stroke: fade("ink", 0.35), width: 60 })),
  ];
}"#;

struct Order {
    task: String,
    request: String,
    clips: Vec<ClipLook>,
    over: bool,
    direction: Option<Direction>,
    /// The packages of the scene that is changed, which keep their versions.
    base_tools: Option<SceneTools>,
    /// What the names of its saved answers start with.
    step: String,
}

/// Has a scene written, plays it, shows what it looks like and has it corrected. None when no
/// version was without a problem.
async fn make_scene(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    alone: &SceneDocumentV1,
    order: Order,
    lease: &Lease,
    progress: Option<[i16; SCENE_ROUNDS]>,
) -> Result<Option<(CustomScene, SceneDraft)>> {
    let mut latest: Option<(CustomScene, SceneCheck)> = None;
    let mut good = None;
    for round in 0..SCENE_ROUNDS {
        still_wanted(lease)?;
        if let Some(progress) = progress {
            let doing = match &latest {
                None => "Writing the scene",
                Some((_, check)) if check.problems.is_empty() => "Looking at the result",
                Some(_) => "Fixing what it saw",
            };
            ctx.jobs
                .mark_progress(job.id, job.attempt, progress[round], Some(doing), None)
                .await?;
        }
        let request = scene_request(&order, latest.as_ref());
        let step = format!("{}drawing-{round}", order.step);
        let draft: SceneDraft = ask_with_pictures(ctx, job, &step, request).await?;
        if draft.done && good.is_some() {
            break;
        }
        let mut custom = CustomScene {
            request: order.request.clone(),
            code: draft.code.clone(),
            controls: draft.controls.clone(),
            over: order.over,
            tools: None,
            happens: vec![],
        };
        let packed = match custom.problem() {
            Some(problem) => Err(vec![problem]),
            None => {
                let base = order.base_tools.as_ref();
                pack_tools(ctx, job, &custom.code, alone.world.as_ref(), base, lease).await?
            }
        };
        let check = match packed {
            Err(problems) => refused(problems),
            Ok(tools) => {
                custom.tools = tools;
                let mut doc = alone.clone();
                doc.scenes[0].custom = Some(custom.clone());
                if !order.over {
                    // As it is kept: the code does what the plan left to the player.
                    doc.scenes[0].moment = None;
                    doc.scenes[0].hide_captions = draft.hide_captions;
                }
                let before = scene_before(ctx, job, &doc.scenes[0].scene_id).await?;
                play(ctx, job.organization_id, &doc, before.as_ref(), lease).await?
            }
        };
        let passed = check.problems.is_empty();
        if passed {
            good = Some((custom.clone(), draft));
        }
        // The first one is always looked at. A later one has been.
        if passed && round > 0 {
            break;
        }
        latest = Some((custom, check));
    }
    if good.is_none() {
        let problems = latest.map(|(_, check)| check.problems).unwrap_or_default();
        warn!(job_id = %job.id, step = order.step, ?problems, "no custom scene passed");
    }
    Ok(good)
}

/// Has the shared code of an episode written and corrected. None when nothing usable came out: the
/// scenes are then drawn without it.
async fn build_world(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    doc: &SceneDocumentV1,
    video: &VideoContext,
    lease: &Lease,
) -> Result<Option<World>> {
    let brief = doc.world.as_ref().map(|w| w.brief.as_str()).unwrap_or("");
    let task = format!(
        "{}\nWhat the director wants the film to look like: {}\n\nThe film, scene by scene:\n{}",
        film_facts(doc, video),
        if brief.is_empty() {
            "not said, so decide it"
        } else {
            brief
        },
        storyboard(doc, ""),
    );
    let mut latest: Option<(WorldDraft, SceneCheck)> = None;
    let mut good = None;
    for round in 0..WORLD_ROUNDS {
        still_wanted(lease)?;
        ctx.jobs
            .mark_progress(
                job.id,
                job.attempt,
                [2, 6, 10][round],
                Some("Building the world"),
                None,
            )
            .await?;
        let mut user_prompt = task.clone();
        let mut images = vec![];
        if let Some((draft, check)) = &latest {
            user_prompt += &format!(
                "\n\nYou wrote this:\n{}\nwith this sheet:\n{}\n{}",
                draft.code,
                draft.sheet,
                verdict(
                    check,
                    "Would somebody know the subject at once, from its outline alone? Is it \
                     beautiful, or only correct? Does it look like the film that is described?",
                    "the whole improved code and sheet"
                )
            );
            images = pictures(check);
        }
        let request = StructuredLlmRequest {
            system_prompt: world_guide(doc.direction),
            user_prompt,
            images,
            json_schema_name: "WorldV1".to_string(),
            json_schema: WorldDraft::schema(),
            temperature: Some(0.6),
        };
        let draft: WorldDraft =
            ask_with_pictures(ctx, job, &format!("world-{round}"), request).await?;
        if draft.done && good.is_some() {
            break;
        }
        let packed = match draft.problem() {
            Some(problem) => Err(vec![problem]),
            None => pack_world(ctx, job, &draft, lease).await?,
        };
        let mut shared = None;
        let mut check = match packed {
            Err(problems) => refused(problems),
            Ok((world_tools, sheet_tools)) => match sheet_of(doc, &draft, sheet_tools) {
                Some(sheet) => {
                    shared = world_tools;
                    play(ctx, job.organization_id, &sheet, None, lease).await?
                }
                None => return Ok(None),
            },
        };
        // Nobody sees the sheet: what the rules say about its words and its motion is no fault.
        check.problems.retain(|problem| !about_the_sheet(problem));
        let passed = check.problems.is_empty();
        if passed {
            good = Some(World {
                brief: brief.to_string(),
                code: draft.code.clone(),
                tools: shared,
            });
        }
        if passed && round > 0 {
            break;
        }
        latest = Some((draft, check));
    }
    if good.is_none() {
        let problems = latest.map(|(_, check)| check.problems).unwrap_or_default();
        warn!(job_id = %job.id, ?problems, "the scenes share no world");
    }
    Ok(good)
}

/// The packages of a world, and those of the scene that shows it. Both are read with one version.
type WorldTools = (Option<SceneTools>, Option<SceneTools>);

async fn pack_world(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    draft: &WorldDraft,
    lease: &Lease,
) -> Result<Checked<WorldTools>> {
    let mut world = World {
        brief: String::new(),
        code: draft.code.clone(),
        tools: None,
    };
    world.tools = match pack_tools(ctx, job, "", Some(&world), None, lease).await? {
        Ok(tools) => tools,
        Err(problems) => return Ok(Err(problems)),
    };
    let sheet = pack_tools(ctx, job, &draft.sheet, Some(&world), None, lease).await?;
    Ok(sheet.map(|sheet| (world.tools, sheet)))
}

/// Either what was asked for, or what is wrong with the code, for whoever wrote it.
type Checked<T> = std::result::Result<T, Vec<String>>;

/// Has the renderer fetch what code imports and pack it into one file, which stays the same for as
/// long as the scene exists. Packages that the world or the older scene has keep their versions.
async fn pack_tools(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    code: &str,
    world: Option<&World>,
    base: Option<&SceneTools>,
    lease: &Lease,
) -> Result<Checked<Option<SceneTools>>> {
    let shared = world.map_or("", |world| world.code.as_str());
    if !is_open(code) && !is_open(shared) {
        return Ok(Ok(None));
    }
    let of_world = world.and_then(|world| world.tools.as_ref());
    let versions: serde_json::Map<String, serde_json::Value> = base
        .into_iter()
        .chain(of_world)
        .flat_map(|tools| &tools.packages)
        .map(|package| (package.name.clone(), json!(package.version)))
        .collect();
    let question = json!({ "code": code, "world": shared, "versions": versions });
    let resp = ask_patiently(ctx, "tools", &question, Duration::from_secs(4 * 60), lease).await?;
    let status = resp.status();
    if !status.is_success() {
        return Err(MotiveboxError::provider_transient(
            "renderer",
            format!("packing the tools of a scene answered HTTP {status}"),
        ));
    }
    let packed: PackedTools = resp.json().await.map_err(|err| lost_renderer(&err))?;
    if !packed.problems.is_empty() {
        return Ok(Err(packed.problems));
    }
    if packed.code.is_empty() {
        return Ok(Ok(None));
    }
    let asset_id = keep_tools(ctx, job, packed.code.into_bytes(), &packed.packages).await?;
    Ok(Ok(Some(SceneTools {
        asset_id,
        packages: packed.packages,
    })))
}

/// Saves packed tools once for a workspace, however many scenes use them.
async fn keep_tools(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    bytes: Vec<u8>,
    packages: &[ToolPackage],
) -> Result<Uuid> {
    let org = job.organization_id;
    let failed =
        |err: sqlx::Error| MotiveboxError::Internal(format!("failed to save tools: {err}"));
    let digest = hex::encode(Sha256::digest(&bytes));
    let known: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM assets WHERE organization_id = $1 AND sha256 = $2 AND kind = $3 LIMIT 1",
    )
    .bind(org)
    .bind(&digest)
    .bind(AssetKind::SceneTools.as_str())
    .fetch_optional(&ctx.pool)
    .await
    .map_err(failed)?;
    if let Some(id) = known {
        return Ok(id);
    }
    let video = load_context(&ctx.pool, org, require_video(job)?).await?;
    let asset_id = Uuid::now_v7();
    let stored = ctx
        .storage
        .put_bytes(&format!("{org}/tools/{asset_id}.txt"), bytes)
        .await?;
    // Plain text, because nothing outside the page of a scene may run it.
    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, 'text/plain; charset=utf-8', $6, $7, $8)
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .bind(video.project_id)
    .bind(AssetKind::SceneTools.as_str())
    .bind(&stored.storage_key)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "packages": packages }))
    .execute(&ctx.pool)
    .await
    .map_err(failed)?;
    Ok(asset_id)
}

/// The renderer says about a text what is wrong with it by its words, in quotes.
fn about_the_sheet(problem: &str) -> bool {
    problem.starts_with('"')
        || problem.contains("words are on the screen")
        || problem.starts_with("Almost nothing moves")
}

/// An episode of one scene that shows what the shared code can draw.
fn sheet_of(
    doc: &SceneDocumentV1,
    draft: &WorldDraft,
    tools: Option<SceneTools>,
) -> Option<SceneDocumentV1> {
    let first = doc.scenes.first()?.scene_id.clone();
    let mut sheet = doc.clone().only_scene(&first)?;
    sheet.captions.words.clear();
    sheet.logo = None;
    sheet.world = Some(World {
        brief: String::new(),
        code: draft.code.clone(),
        tools: None,
    });
    let scene = sheet.scenes.first_mut()?;
    scene.duration_ms = SHEET_MS;
    scene.moment = None;
    scene.custom = Some(CustomScene {
        request: "What the scenes share".to_string(),
        code: draft.sheet.clone(),
        controls: vec![],
        over: false,
        tools,
        happens: vec![],
    });
    Some(sheet)
}

/// [`ask`], again after a hiccup, and without the pictures when the model takes none.
pub(super) async fn ask_with_pictures<T: serde::de::DeserializeOwned>(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    step: &str,
    request: StructuredLlmRequest,
) -> Result<T> {
    let mut asked = 0;
    let err = loop {
        asked += 1;
        match ask(ctx, job, step, request.clone()).await {
            Err(err) if err.is_retryable() && asked < ASKED => {
                warn!(job_id = %job.id, step, error = %err, "asking again");
                tokio::time::sleep(Duration::from_secs(3)).await;
            }
            Err(err) => break err,
            answer => return answer,
        }
    };
    if request.images.is_empty() || err.is_retryable() {
        return Err(err);
    }
    // The list of problems is worth something too.
    warn!(job_id = %job.id, step, error = %err, "asking without the pictures");
    let blind = StructuredLlmRequest {
        images: vec![],
        ..request
    };
    ask(ctx, job, step, blind).await
}

fn refused(problems: Vec<String>) -> SceneCheck {
    SceneCheck {
        problems,
        pictures: vec![],
    }
}

fn pictures(check: &SceneCheck) -> Vec<String> {
    check
        .pictures
        .iter()
        .map(|picture| format!("data:image/jpeg;base64,{picture}"))
        .collect()
}

/// What the maker reads about what was just played.
fn verdict(check: &SceneCheck, look: &str, answer: &str) -> String {
    let shown = if check.pictures.is_empty() {
        String::new()
    } else {
        format!(
            "\nThe last {} pictures show it from its start to its end, evenly spread.\n",
            check.pictures.len()
        )
    };
    if check.problems.is_empty() {
        format!(
            "{shown}\nNo rule is broken. Look at the pictures the way a demanding director will. \
             {look} Look for what is cut off, floats, overlaps or hides something. Answer with \
             done: true and everything else empty only when you would be proud of it. Else answer \
             with {answer}."
        )
    } else {
        format!(
            "{shown}\nThis is wrong with it:\n- {}\n\nFix all of it and whatever else the pictures \
             show, and answer with {answer}.",
            check.problems.join("\n- ")
        )
    }
}

/// What everybody who works on the film needs to know about it.
pub(super) fn film_facts(doc: &SceneDocumentV1, video: &VideoContext) -> String {
    let cast = match video.cast() {
        Some(cast) => format!("\nIts characters:\n{}", cast.described()),
        None => String::new(),
    };
    let style = &doc.style_tokens;
    let family = |stack: &str| {
        let first = stack.split(',').next().unwrap_or(stack);
        first.replace(['\'', '"'], "").replace(" Variable", "")
    };
    format!(
        "Film: {}\nLanguage of the narration, and of every word on the screen: {}\n\
         Size: {} x {} ({})\n\
         Colors: bg {}, ink {}, accent {}, highlight {}\nType: {} (display) and {} (body)\n\
         How things are drawn in this look: {}{cast}",
        video.title,
        video.language_name(),
        doc.canvas.width,
        doc.canvas.height,
        if doc.canvas.width > doc.canvas.height {
            "wide"
        } else {
            "upright, watched on a phone"
        },
        style.surface_color,
        style.text_primary,
        style.brand_accent,
        style.highlight_accent,
        family(&style.font_display),
        family(&style.font_body),
        art_of(style),
    )
}

fn art_of(style: &StyleTokens) -> &str {
    match &style.art {
        Some(art) if !art.trim().is_empty() => art,
        _ => match style.preset {
            VisualStylePreset::Editorial2d => {
                "a modern magazine illustration: strong simple masses, soft gradients for volume, \
                 one clear light, small precise details, much calm space"
            }
            VisualStylePreset::CleanMotionGraphics => {
                "precise motion graphics: exact geometry, thin even lines, flat colors, everything \
                 moves on a grid and lands exactly"
            }
            VisualStylePreset::PaperCutout => {
                "cut paper: flat pieces with slightly uneven edges, a soft drop shadow under each \
                 layer, pieces that slide, fold and turn like paper"
            }
            VisualStylePreset::CinematicIllustration => {
                "a painted film still: deep space, strong light from one side, glow and haze, rich \
                 dark tones, silhouettes in front"
            }
        },
    }
}

/// What one scene is about, as its maker reads it.
fn scene_task(
    alone: &SceneDocumentV1,
    whole: &SceneDocumentV1,
    video: &VideoContext,
    clips: &[ClipLook],
    idea: &str,
) -> String {
    let scene = &alone.scenes[0];
    let seconds = |ms: u32| f64::from(ms) / 1000.0;
    let words: String = alone
        .captions
        .words
        .iter()
        .map(|cue| match &cue.speaker {
            Some(name) => format!("{:.2} {} ({name})\n", seconds(cue.start_ms), cue.word),
            None => format!("{:.2} {}\n", seconds(cue.start_ms), cue.word),
        })
        .collect();
    let world = match &whole.world {
        Some(world) if !world.code.is_empty() => format!(
            "\nThe world of this film: {}\nIts code has run already. Use its functions for the \
             place and the subject, so that the scenes belong together, and draw only what is \
             missing:\n{}\n",
            world.brief, world.code
        ),
        _ => String::new(),
    };
    let footage: String = clips
        .iter()
        .enumerate()
        .map(|(i, clip)| match &clip.at {
            None => format!("Clip {} is a photo: picture {}.\n", i + 1, i + 1),
            Some(at) => format!(
                "Clip {}, {:.1} seconds: picture {} shows its frames, row by row, at {} s.\n",
                i + 1,
                clip.seconds,
                i + 1,
                at.iter()
                    .map(|at| format!("{at:.1}"))
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
        })
        .collect();
    format!(
        "{}\n{world}\nThe film, scene by scene. The arrow is the one you make:\n{}\n\
         Length of this scene: {:.2} seconds. It starts at {:.1} s of the film.\n\
         When each word is said, in seconds:\n{words}\nFootage of this scene: {}\n{idea}",
        film_facts(alone, video),
        storyboard(whole, &scene.scene_id),
        seconds(scene.duration_ms),
        whole
            .scenes
            .iter()
            .find(|s| s.scene_id == scene.scene_id)
            .map_or(0.0, |s| seconds(s.start_ms)),
        if footage.is_empty() {
            "none\n"
        } else {
            footage.as_str()
        },
    )
}

/// The question for the first version, or about the one that was just played.
fn scene_request(
    order: &Order,
    latest: Option<&(CustomScene, SceneCheck)>,
) -> StructuredLlmRequest {
    let mut user_prompt = order.task.clone();
    let mut images: Vec<String> = order.clips.iter().map(|clip| clip.sheet.clone()).collect();
    if let Some((custom, check)) = latest {
        let told = order.direction.map_or("", |d| d.guide(Part::Check));
        user_prompt += &format!(
            "\n\nYou wrote this:\n{}\nwith these controls:\n{}\n{}",
            custom.code,
            json!(custom.controls),
            verdict(
                check,
                &format!(
                    "Would somebody without sound understand what happens? Does something decisive \
                     change, or do only the words change? Does the subject fill the picture? Is it \
                     composed, or only correct? Would they stop scrolling? {told}"
                ),
                "the whole improved scene, what happens in it included"
            )
        );
        images.extend(pictures(check));
    }
    StructuredLlmRequest {
        system_prompt: scene_guide(order.direction),
        user_prompt,
        images,
        json_schema_name: "CustomSceneV1".to_string(),
        json_schema: SceneDraft::schema(),
        temperature: Some(0.6),
    }
}

/// One clip as somebody sees it who cannot play it.
#[derive(Debug, Serialize, Deserialize)]
struct ClipLook {
    seconds: f64,
    /// The seconds of the clip at which its pictures were taken. Absent for a photo.
    at: Option<Vec<f64>>,
    /// A picture, as a data URL.
    sheet: String,
}

/// Takes pictures from every clip of a scene. One that cannot be read ends up without a place.
async fn look_at_clips(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    scene: &SceneSpec,
    lease: &Lease,
) -> Result<Vec<ClipLook>> {
    let mut looks = vec![];
    for clip in scene.shots() {
        let step = format!("clip-{}", clip.asset_id);
        if let Some(look) = ctx.jobs.load_checkpoint(job.id, &step).await? {
            looks.push(look);
            continue;
        }
        let seconds = f64::from(clip.duration_ms) / 1000.0;
        let at: Option<Vec<f64>> = (!clip.still).then(|| {
            (0..CLIP_FRAMES)
                .map(|i| (i as f64 + 0.5) / CLIP_FRAMES as f64 * seconds)
                .collect()
        });
        let url = ctx.storage.signed_media_url(
            "GET",
            job.organization_id,
            clip.asset_id,
            RENDER_URL_SECONDS,
        );
        let question = json!({ "source_url": url, "at": at.clone().unwrap_or_default() });
        let resp =
            ask_patiently(ctx, "sheet", &question, Duration::from_secs(3 * 60), lease).await?;
        let status = resp.status();
        if !status.is_success() {
            return Err(MotiveboxError::provider_transient(
                "renderer",
                format!("looking at a clip answered HTTP {status}"),
            ));
        }
        let picture = resp.bytes().await.map_err(|err| lost_renderer(&err))?;
        let look = ClipLook {
            seconds,
            at,
            sheet: format!(
                "data:image/jpeg;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(&picture)
            ),
        };
        ctx.jobs.save_checkpoint(job.id, &step, &look).await?;
        looks.push(look);
    }
    Ok(looks)
}

/// The scene that is seen before this one, as far as it is made. The scenes of a film are made at the
/// same time, so until then something that cannot be mistaken for a fault stands in for it.
async fn scene_before(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    scene_id: &str,
) -> Result<Option<SceneSpec>> {
    let mut doc = stored_scenes(ctx, job.organization_id, require_video(job)?).await?;
    let index = doc.scenes.iter().position(|s| s.scene_id == scene_id);
    let Some(before) = index.and_then(|index| index.checked_sub(1)) else {
        return Ok(None);
    };
    let mut scene = doc.scenes.swap_remove(before);
    if scene.custom.is_none() {
        scene.custom = Some(CustomScene {
            request: String::new(),
            code: STAND_IN.to_string(),
            controls: vec![],
            over: false,
            tools: None,
            happens: vec![],
        });
    }
    Ok(Some(scene))
}

/// Has the renderer play a document with one custom scene.
async fn play(
    ctx: &StageContext<'_>,
    org: Uuid,
    doc: &SceneDocumentV1,
    before: Option<&SceneSpec>,
    lease: &Lease,
) -> Result<SceneCheck> {
    let scenes = || doc.scenes.iter().chain(before);
    let clips = scenes().flat_map(SceneSpec::shots).map(|c| c.asset_id);
    let of_scenes = scenes().filter_map(|scene| scene.custom.as_ref()?.tools.as_ref());
    let of_world = doc.world.iter().filter_map(|world| world.tools.as_ref());
    let tools = of_scenes.chain(of_world).map(|tools| tools.asset_id);
    let asset_urls: serde_json::Map<String, serde_json::Value> = clips
        .chain(tools)
        .map(|id| {
            let url = ctx
                .storage
                .signed_media_url("GET", org, id, RENDER_URL_SECONDS);
            (id.to_string(), json!(url))
        })
        .collect();
    let question = json!({ "scene_document": doc, "asset_urls": asset_urls, "before": before });
    let resp = ask_patiently(ctx, "check", &question, Duration::from_secs(5 * 60), lease).await?;
    match resp.status() {
        status if status.is_success() => resp.json().await.map_err(|err| lost_renderer(&err)),
        status => Err(MotiveboxError::provider_transient(
            "renderer",
            format!("checking a scene answered HTTP {status}"),
        )),
    }
}

/// [`ask_renderer`], and again while it has others to serve.
async fn ask_patiently(
    ctx: &StageContext<'_>,
    path: &str,
    question: &serde_json::Value,
    patience: Duration,
    lease: &Lease,
) -> Result<reqwest::Response> {
    let since = std::time::Instant::now();
    loop {
        let resp = ask_renderer(ctx, path, question, patience).await?;
        if resp.status() != reqwest::StatusCode::TOO_MANY_REQUESTS {
            return Ok(resp);
        }
        still_wanted(lease)?;
        if since.elapsed() > RENDERER_PATIENCE {
            return Err(MotiveboxError::provider_transient(
                "renderer",
                "is busy with other work".to_string(),
            ));
        }
        tokio::time::sleep(Duration::from_secs(BUSY_RENDERER_SECONDS as u64)).await;
    }
}
