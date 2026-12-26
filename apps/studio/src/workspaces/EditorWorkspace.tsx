import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ChatText,
  ChatsCircle,
  FilmStrip,
  MusicNote,
  MagicWand,
  Palette,
  SlidersHorizontal,
  Subtitles,
  TextAlignLeft,
} from "@phosphor-icons/react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
  entersByItself,
  shotsOf,
  AUDIO_TAGS,
} from "@motivebox/compositions";
import type { SceneSpec, StyleTokens } from "@motivebox/contracts";
import { Cost } from "../components/billing/Cost.js";
import { AskPanel } from "../components/editor/AskPanel.js";
import { CaptionsPanel } from "../components/editor/CaptionsPanel.js";
import { LevelMenu, LevelPicker } from "../components/LevelPicker.js";
import { DraftBar } from "../components/make/DraftBar.js";
import { DrawPanel } from "../components/editor/DrawPanel.js";
import { PointLayer, shapesOn, useThings } from "../components/editor/PointLayer.js";
import { FootagePanel } from "../components/editor/FootagePanel.js";
import { MomentPicker } from "../components/editor/MomentPicker.js";
import { MusicPanel } from "../components/editor/MusicPanel.js";
import { PicturePlanCard } from "../components/editor/PicturePlanCard.js";
import { ReviewPanel } from "../components/editor/ReviewPanel.js";
import { SceneSettings, type Host } from "../components/editor/SceneSettings.js";
import { SceneVoice } from "../components/editor/SceneVoice.js";
import { ScriptPanel } from "../components/editor/ScriptPanel.js";
import { SoundtrackCard } from "../components/editor/SoundtrackCard.js";
import { StylePanel } from "../components/editor/StylePanel.js";
import { Timeline } from "../components/editor/Timeline.js";
import { UndoButtons } from "../components/editor/UndoButtons.js";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { SafeZoneOverlay, type SafeZonePlatform } from "../components/SafeZoneOverlay.js";
import { studioApi, type CoEditorProposeResponse, type OwnMedia, type Work } from "../lib/api.js";
import { SOUNDS_URL } from "../lib/audioCatalog.js";
import { LONG_EPISODE_SEC } from "../lib/chapters.js";
import { episodeDefaults, finishOf } from "../lib/episodeDefaults.js";
import { proposeLocalCoEditorEdit } from "../lib/localCoEditor.js";
import { STARTER_SPRITES } from "../lib/sampleProject.js";
import { orderOf } from "../lib/mediaJobs.js";
import { picturePlan } from "../lib/picturePlan.js";
import { MAX_SHOTS, patchScene, placeShot, totalMs, type SceneEdit } from "../lib/sceneEdits.js";
import { useMedia } from "../lib/useMedia.js";
import { useReview } from "../lib/useReview.js";
import type { Studio } from "../lib/useStudio.js";
import { t, tx } from "../lib/i18n.js";

type Panel =
  "script" | "scene" | "draw" | "footage" | "style" | "captions" | "music" | "ask" | "review";

const PANELS: Array<{
  id: Panel;
  label: string;
  title: string;
  icon: typeof ChatText;
}> = [
  { id: "script", label: t("Script"), title: t("Script"), icon: TextAlignLeft },
  {
    id: "scene",
    label: t("Scene"),
    title: t("Scene"),
    icon: SlidersHorizontal,
  },
  { id: "draw", label: t("Draw"), title: t("Draw a scene"), icon: MagicWand },
  { id: "footage", label: t("Footage"), title: t("Footage"), icon: FilmStrip },
  { id: "style", label: t("Style"), title: t("Style"), icon: Palette },
  {
    id: "captions",
    label: t("Captions"),
    title: t("Captions"),
    icon: Subtitles,
  },
  { id: "music", label: t("Music"), title: t("Music"), icon: MusicNote },
  { id: "ask", label: t("Ask"), title: t("Ask for an edit"), icon: ChatText },
  { id: "review", label: t("Review"), title: t("Review"), icon: ChatsCircle },
];

const DEMO_HOST: Host = {
  id: "01950100-0000-7000-8000-000000000020",
  name: "Raka",
  sprites: STARTER_SPRITES,
};

/** Late enough for the opening scene to have drawn itself. */
const FIRST_FRAME = 45;
const EDIT_RULES = { enforce_palette: true, require_character_reference: true };

/** Where the editor opens: at a scene, with a panel. */
export interface EditorStart {
  sceneId: string;
  panel: "script" | "draw" | "footage";
}

export const EditorWorkspace: React.FC<{
  studio: Studio;
  start?: EditorStart | null;
  onOpenPrompt: () => void;
}> = ({ studio, start, onOpenPrompt }) => {
  const { assetUrls, characters, demo, identity, production, videoId } = studio;
  const { document, push } = studio.history;
  const latest = useRef(document);
  latest.current = document;
  const wide = useMedia("(min-width: 960px)");
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const [selectedId, setSelectedId] = useState(start?.sceneId ?? document.scenes[0].scene_id);
  const [panel, setPanel] = useState<Panel>(start?.panel ?? "script");
  const [guides, setGuides] = useState<SafeZonePlatform>("off");
  const [notice, setNotice] = useState<string | null>(null);

  // A link to a computer at home would open for nobody, so reviews need accounts.
  const reviewed = studio.account ? videoId : null;
  const review = useReview(reviewed);

  const [instruction, setInstruction] = useState("");
  const [proposing, setProposing] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<CoEditorProposeResponse | null>(null);
  const [accepted, setAccepted] = useState<number[]>([]);

  // On wide screens the scene settings have a column of their own.
  const openPanel: Panel = wide && panel === "scene" ? "script" : panel;
  const shown = proposal?.proposed_document ?? document;
  const { fps, width, height } = shown.canvas;
  const horizontal = width > height;
  const selectedIndex = Math.max(
    0,
    shown.scenes.findIndex((s) => s.scene_id === selectedId)
  );
  const scene = shown.scenes[selectedIndex];

  const stage = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const things = useThings(stage, openPanel === "draw" && scene.custom ? scene.scene_id : null);
  useEffect(() => setPointed(null), [scene.scene_id, scene.custom?.code, openPanel]);

  // One past the last shot stands for a new one.
  const [openShot, setOpenShot] = useState({ sceneId: "", shot: 0 });
  const shot = Math.min(
    openShot.sceneId === scene.scene_id ? openShot.shot : 0,
    shotsOf(scene).length,
    MAX_SHOTS - 1
  );
  const selectShot = (next: number) => {
    setOpenShot({ sceneId: scene.scene_id, shot: next });
    const count = shotsOf(scene).length;
    if (next < count && !player?.isPlaying()) {
      const each = scene.duration_ms / count;
      seek(scene.start_ms + each * next + Math.min(1500, each * 0.6));
    }
  };

  const putOwn = (media: OwnMedia, sceneId = scene.scene_id, at = shot) => {
    // Edits may have come in while the file was on its way.
    const now = latest.current;
    const index = now.scenes.findIndex((s) => s.scene_id === sceneId);
    if (index < 0) return;
    const { id: asset_id, duration_ms, still } = media;
    const placed = placeShot(now.scenes[index], at, {
      asset_id,
      duration_ms,
      still,
      filmed: true,
    });
    push(patchScene(now, index, placed));
  };

  const addFiles = async (files: File[]) => {
    if (!videoId) return;
    const target = files.length === 1 ? { sceneId: scene.scene_id, shot } : null;
    const [photo] = await studio.ownMedia.add(videoId, files, target);
    if (photo && target) putOwn(photo, target.sceneId, target.shot);
  };

  const cast = useMemo<Host[]>(
    () =>
      demo
        ? [DEMO_HOST]
        : characters.map((c) => ({
            id: c.id,
            name: c.name,
            sprites: c.approved_sprite_ids_json as Record<string, string>,
          })),
    [characters, demo]
  );
  const host =
    cast.find((c) => c.id === scene.character_layer?.character_id) ??
    cast.find((c) => Object.keys(c.sprites).length > 0);

  const working = useCallback(
    (stage: "scene_regen" | "scene_clip" | "scene_footage" | "scene_voice", sceneId: string) =>
      studio.activeJobs.some((job) => job.stage === stage && job.sceneId === sceneId),
    [studio.activeJobs]
  );
  const drawing = useCallback((sceneId: string) => working("scene_regen", sceneId), [working]);
  const plan = picturePlan(demo || studio.readOnly ? [] : document.scenes);
  const filmJob = studio.activeJobs.find((job) => job.stage === "film");
  const soundJob = studio.activeJobs.find((job) => job.stage === "soundtrack");
  const planned = plan.camera.length + plan.mixed.length + plan.drawing.length > 0;

  const seek = useCallback(
    (ms: number) =>
      player?.seekTo(Math.round((Math.max(0, Math.min(totalMs(shown) - 1, ms)) / 1000) * fps)),
    [fps, player, shown]
  );

  const opened = useRef(start?.sceneId ?? null);
  useEffect(() => {
    if (!player || !opened.current) return;
    const target = latest.current.scenes.find((s) => s.scene_id === opened.current);
    opened.current = null;
    if (target) seek(target.start_ms + Math.min(1500, target.duration_ms * 0.6));
  }, [player, seek]);

  const select = (next: SceneSpec) => {
    setSelectedId(next.scene_id);
    if (!wide && panel !== "script") setPanel("scene");
    // Past the entrance, so the scene is seen as it will look.
    if (!player?.isPlaying()) seek(next.start_ms + Math.min(1500, next.duration_ms * 0.6));
    else seek(next.start_ms);
  };

  const edit = ({ document: next, selectedId: id }: SceneEdit) => {
    push(next);
    setSelectedId(id);
  };

  const draw = (target: SceneSpec) =>
    studio.run("scene_regen", {
      scene_id: target.scene_id,
      prompt: target.visual_prompt,
    });

  const discard = useCallback(() => {
    setProposal(null);
    setAccepted([]);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPanel("ask");
        return;
      }
      if (e.key === "Escape") {
        discard();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        e.code !== "Space" ||
        target?.closest("input, textarea, select, button, a, [role=dialog]")
      )
        return;
      e.preventDefault();
      player?.toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [discard, player]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const propose = async (text: string) => {
    setProposing(true);
    setProposalError(null);
    try {
      setProposal(
        videoId
          ? await studioApi.proposeCoEditorEdit(videoId, {
              instruction: text,
              current_document: document,
              selected_scene_id: scene.scene_id,
              narration_duration_ms: production?.narration?.duration_ms ?? null,
              identity_locks: EDIT_RULES,
            })
          : proposeLocalCoEditorEdit(document, text, scene.scene_id, EDIT_RULES)
      );
      setAccepted([]);
      void studio.reloadBilling().catch(() => undefined);
    } catch (err) {
      setProposalError(err instanceof Error ? err.message : t("That did not work. Try again."));
    } finally {
      setProposing(false);
    }
  };

  const apply = async () => {
    if (!proposal) return;
    const next = proposal.proposed_document;
    push(next);
    setProposal(null);
    setAccepted([]);
    setInstruction("");
    setNotice(t("Applied."));
    for (const index of accepted) {
      const order = orderOf(proposal.deferred_media_jobs[index], next, studio.prices);
      if (order) await studio.run(order.stage, order.payload);
    }
  };

  const drawingJob = studio.activeJobs.find(
    (job) => job.stage === "custom_scene" && job.sceneId === scene.scene_id
  );
  const { custom } = scene;
  const pointAt = ({ name, ...box }: { name: string; left: number; top: number }) => {
    player?.pause();
    setPointed(name);
    // Words are quicker to type than to ask for.
    const words = shapesOn(stage.current, scene.scene_id)?.texts.find(
      (text) => text.name === name && text.left === box.left && text.top === box.top
    )?.words;
    const control = custom?.controls?.find((c) => c.kind === "text" && c.value === words);
    if (control) {
      window.document.querySelector<HTMLInputElement>(`[data-control="${control.key}"]`)?.focus();
    }
  };

  const levelOf = (work: Work, disabled = false) =>
    demo ? null : <LevelPicker studio={studio} work={work} disabled={disabled} />;

  const settings = (
    <SceneSettings
      scene={scene}
      number={selectedIndex + 1}
      upright={!horizontal}
      chapters={
        totalMs(shown) >= LONG_EPISODE_SEC * 1000 || shown.scenes.some((s) => Boolean(s.chapter))
      }
      last={selectedIndex === shown.scenes.length - 1}
      nextEnters={entersByItself(shown.scenes[selectedIndex + 1])}
      soundAt={() => {
        const at = Math.round(((player?.getCurrentFrame() ?? 0) / fps) * 1000) - scene.start_ms;
        return at >= 0 && at < scene.duration_ms ? at : 0;
      }}
      onHear={() => player?.pause()}
      host={host}
      drawing={drawing(scene.scene_id)}
      canDraw={!demo && !studio.readOnly}
      price={studio.prices?.scene_visual}
      drawError={studio.failureOf("scene_regen")}
      onChange={(patch) => push(patchScene(document, selectedIndex, patch))}
      onDraw={() => void draw(scene)}
      filming={working("scene_clip", scene.scene_id)}
      clipPrice={
        (
          studio.prices?.scene_clips.find((c) => c.seconds * 1000 >= scene.duration_ms) ??
          studio.prices?.scene_clips.at(-1)
        )?.price
      }
      clipError={studio.failureOf("scene_clip")}
      credit={production?.footage_credits[shotsOf(scene)[shot]?.asset_id ?? ""]}
      assetUrls={assetUrls}
      readOnly={studio.readOnly}
      shot={shot}
      onSelectShot={selectShot}
      moment={
        <MomentPicker
          scene={scene}
          words={document.captions.words}
          readOnly={studio.readOnly}
          onChange={(patch) => push(patchScene(document, selectedIndex, patch))}
          onTry={(ms) => {
            seek(ms);
            player?.play();
          }}
        />
      }
      onFindFootage={() => setPanel("footage")}
      onOpenDrawing={() => setPanel("draw")}
      onFilm={() =>
        void studio.run("scene_clip", {
          scene_id: scene.scene_id,
          prompt: scene.visual_prompt,
        })
      }
    />
  );

  const renderPanel = () => {
    switch (openPanel) {
      case "script":
        return (
          <>
            {planned || filmJob ? (
              <PicturePlanCard
                plan={plan}
                footagePrice={studio.prices?.footage}
                progress={filmJob?.progressPct ?? null}
                problem={studio.failureOf("film")}
                numberOf={(s) => document.scenes.indexOf(s) + 1}
                onSelect={select}
                onFootage={() => void studio.run("footage")}
              />
            ) : null}
            <ScriptPanel
              document={shown}
              player={player}
              selectedIndex={selectedIndex}
              drawing={drawing}
              voice={(open, said) =>
                demo || studio.readOnly || proposal || !production?.narration ? null : (
                  <SceneVoice
                    key={open.scene_id}
                    text={said}
                    cast={production.video.cast ?? null}
                    price={studio.prices?.scene_voice}
                    minutePrice={studio.prices?.recording_minute}
                    working={working("scene_voice", open.scene_id)}
                    problem={studio.failureOf("scene_voice")}
                    onSay={(text) =>
                      studio.run("scene_voice", {
                        scene_id: open.scene_id,
                        text,
                      })
                    }
                    onUpload={(recording) => studio.uploadNarration(recording, open.scene_id)}
                  />
                )
              }
              onSelect={select}
              onSeek={(ms) => {
                const at = shown.scenes.filter((s) => s.start_ms <= ms).at(-1);
                if (at) setSelectedId(at.scene_id);
                seek(ms);
              }}
            />
          </>
        );
      case "scene":
        return settings;
      case "draw":
        return (
          <DrawPanel
            key={scene.scene_id}
            document={document}
            scene={scene}
            number={selectedIndex + 1}
            videoId={videoId}
            assetUrls={assetUrls}
            canAsk={!demo && !studio.readOnly}
            readOnly={studio.readOnly}
            price={studio.prices?.custom_scene}
            progress={drawingJob ? drawingJob.progressPct : null}
            problem={studio.failureOf("custom_scene")}
            things={things}
            pointed={pointed}
            onPoint={setPointed}
            onSeek={(ms) => {
              if (!player?.isPlaying()) seek(ms);
            }}
            onAsk={(request, change, over) =>
              void studio.run("custom_scene", {
                scene_id: scene.scene_id,
                request,
                change,
                over,
              })
            }
            onChange={(next) => push(patchScene(document, selectedIndex, { custom: next }))}
          />
        );
      case "footage":
        return (
          <FootagePanel
            studio={studio}
            scene={scene}
            number={selectedIndex + 1}
            shot={shot}
            onSelectShot={selectShot}
            onAdd={(files) => void addFiles(files)}
            onUse={putOwn}
            wide={horizontal}
            price={studio.prices?.footage}
            level={levelOf(
              "footage",
              studio.activeJobs.some((job) => job.stage === "footage")
            )}
            matching={studio.activeJobs.find((job) => job.stage === "footage")?.progressPct ?? null}
            fetching={working("scene_footage", scene.scene_id)}
            problem={studio.failureOf("footage") ?? studio.failureOf("scene_footage")}
            onMatch={() => void studio.run("footage")}
            onPick={({ source, source_id, still }) =>
              void studio.run("scene_footage", {
                scene_id: scene.scene_id,
                shot,
                source,
                source_id,
                photo: still,
              })
            }
          />
        );
      case "style":
        return (
          <StylePanel
            styleTokens={document.style_tokens}
            identityStyle={(identity?.style_bible_json as StyleTokens | undefined) ?? null}
            onChangeStyle={(patch) =>
              push({
                ...document,
                style_tokens: { ...document.style_tokens, ...patch },
              })
            }
            locked={
              (identity?.locks_json as { enforce_palette?: boolean } | undefined)
                ?.enforce_palette === true
            }
            newerIdentity={
              identity && !demo && studio.video?.identity_version_id !== identity.id
                ? {
                    version: identity.version_num,
                    onUse: () => studio.adoptIdentity(identity.id),
                  }
                : null
            }
            finish={finishOf(document)}
            projectFinish={finishOf(episodeDefaults(identity))}
            logos={studio.logos}
            onUploadLogo={demo ? null : studio.addLogo}
            onChangeFinish={(patch) => push({ ...latest.current, ...patch })}
            onUseProjectLook={() =>
              push({
                ...document,
                ...finishOf(episodeDefaults(identity)),
                style_tokens: {
                  ...document.style_tokens,
                  ...(identity?.style_bible_json as Partial<StyleTokens> | undefined),
                },
              })
            }
            onSaveToIdentity={
              demo
                ? null
                : async () => {
                    const next = await studio.saveIdentity({
                      style: document.style_tokens,
                      storytelling: {
                        episode_defaults: {
                          ...episodeDefaults(identity),
                          ...finishOf(document),
                        },
                      },
                    });
                    await studio.adoptIdentity(next.id);
                    setNotice(t("New episodes will start with this look."));
                  }
            }
          />
        );
      case "captions":
        return (
          <CaptionsPanel
            document={document}
            player={player}
            onChange={(captions) => push({ ...document, captions })}
            onSeek={seek}
          />
        );
      case "music":
        return (
          <>
            <MusicPanel
              audio={document.audio}
              onChange={(patch) => push({ ...document, audio: { ...document.audio, ...patch } })}
              onListen={() => player?.pause()}
            />
            {demo ? null : (
              <SoundtrackCard
                scenes={document.scenes}
                price={studio.prices?.soundtrack}
                progress={soundJob?.progressPct ?? null}
                disabled={studio.readOnly || Boolean(proposal) || Boolean(filmJob)}
                problem={studio.failureOf("soundtrack")}
                onMake={() => void studio.run("soundtrack")}
              />
            )}
          </>
        );
      case "review":
        return reviewed ? (
          <ReviewPanel
            videoId={reviewed}
            review={review}
            player={player}
            fps={fps}
            readOnly={studio.readOnly}
            onSeek={seek}
          />
        ) : null;
      case "ask":
        return (
          <AskPanel
            price={studio.prices?.ai_edit}
            level={levelOf("edits", proposing)}
            instruction={instruction}
            onInstructionChange={setInstruction}
            onSubmit={(text) => void propose(text)}
            loading={proposing}
            error={proposalError}
            proposal={proposal}
            orders={(proposal?.deferred_media_jobs ?? []).map((job) =>
              orderOf(job, proposal?.proposed_document ?? document, studio.prices)
            )}
            accepted={accepted}
            onToggleAccepted={(index) =>
              setAccepted((prev) =>
                prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
              )
            }
          />
        );
    }
  };

  // A phone closes a background page sooner while it still plays.
  useEffect(() => {
    const pause = () => window.document.hidden && player?.pause();
    window.document.addEventListener("visibilitychange", pause);
    return () => window.document.removeEventListener("visibilitychange", pause);
  }, [player]);

  const setHorizontal = (next: boolean) => {
    if (next === horizontal) return;
    push({
      ...document,
      canvas: { ...document.canvas, width: height, height: width },
    });
  };

  // A preview of a proposed edit must not be edited: the change would land on the old version.
  const frozen = Boolean(proposal) && openPanel !== "ask";

  return (
    <div className="ed">
      <div role="tablist" aria-label={t("Editor panels")} className="ed-dock">
        {PANELS.filter(({ id }) => (id === "scene" ? !wide : id !== "review" || reviewed)).map(
          ({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={openPanel === id}
              aria-controls="editor-panel"
              onClick={() => setPanel(id)}
            >
              <Icon size={22} weight={openPanel === id ? "fill" : "regular"} aria-hidden="true" />
              {label}
              {id === "review" && review.openNotes > 0 ? (
                <b>
                  {review.openNotes}
                  <span className="sr-only">{t(" open notes")}</span>
                </b>
              ) : null}
            </button>
          )
        )}
      </div>

      <div id="editor-panel" role="tabpanel" className="ed-panel" inert={frozen}>
        <div key={openPanel}>
          {openPanel === "scene" ? null : (
            <h2 className="ed-title">{PANELS.find(({ id }) => id === openPanel)?.title}</h2>
          )}
          <ErrorBoundary>{renderPanel()}</ErrorBoundary>
        </div>
      </div>

      <div className="ed-stage">
        <DraftBar studio={studio} onOpenPrompt={onOpenPrompt} />
        <div className="flex items-center justify-between gap-1 px-3 py-2">
          <select
            aria-label={t("Platform guides")}
            className="mb-select !w-auto !bg-transparent font-medium"
            value={guides}
            onChange={(e) => setGuides(e.target.value as SafeZonePlatform)}
          >
            <option value="off">{t("No guides")}</option>
            <option value="tiktok">{t("TikTok guide")}</option>
            <option value="reels">{t("Reels guide")}</option>
            <option value="shorts">{t("Shorts guide")}</option>
          </select>
          {demo ? null : (
            <LevelMenu
              levels={studio.prices?.whole_video}
              label={t("AI model for the whole video")}
              disabled={studio.readOnly}
              onChange={(level) => void studio.chooseVideoLevel(level)}
            />
          )}
          <span className="ml-auto flex md:hidden">
            <UndoButtons history={studio.history} />
          </span>
          <div role="group" aria-label={t("Format")} className="flex" inert={Boolean(proposal)}>
            {(["9:16", "16:9"] as const).map((ratio) => {
              const on = horizontal === (ratio === "16:9");
              return (
                <button
                  key={ratio}
                  type="button"
                  aria-pressed={on}
                  className={`min-h-10 px-3 text-sm font-semibold ${
                    on ? "text-ink" : "text-ink-muted hover:text-ink"
                  }`}
                  onClick={() => setHorizontal(ratio === "16:9")}
                >
                  {ratio}
                </button>
              );
            })}
          </div>
        </div>

        <div className="ed-viewport">
          <div ref={stage} className="ed-frame" data-aspect={horizontal ? "16:9" : "9:16"}>
            <ErrorBoundary title={t("The preview could not be shown.")}>
              <Player
                ref={setPlayer}
                component={MotiveboxComposition}
                inputProps={{
                  document: shown,
                  assetUrls,
                  includeAudioPreview: true,
                  soundsUrl: SOUNDS_URL,
                }}
                numberOfSharedAudioTags={AUDIO_TAGS}
                initialFrame={FIRST_FRAME}
                durationInFrames={calculateDurationInFrames(shown)}
                fps={fps}
                compositionWidth={width}
                compositionHeight={height}
                acknowledgeRemotionLicense
                clickToPlay
                style={{ width: "100%", height: "100%" }}
                loop
              />
            </ErrorBoundary>
            {openPanel === "draw" && custom ? (
              <PointLayer
                sceneId={scene.scene_id}
                width={width}
                height={height}
                pointed={pointed}
                onPoint={pointAt}
                onMiss={() => player?.toggle()}
              />
            ) : null}
            <SafeZoneOverlay platform={guides} isHorizontal={horizontal} />
          </div>
        </div>

        {proposal ? (
          <div role="status" className="ed-notice">
            <span>{t("Preview of your edit")}</span>
            <span className="flex">
              <button type="button" onClick={discard}>
                {t("Discard")}
              </button>
              <button type="button" data-main onClick={() => void apply()}>
                {t("Apply")}
              </button>
            </span>
          </div>
        ) : notice ? (
          <div role="status" className="ed-notice !pr-5">
            {notice}
          </div>
        ) : null}
      </div>

      {wide ? (
        <aside aria-label={t("Scene settings")} className="ed-scene" inert={Boolean(proposal)}>
          <ErrorBoundary resetKey={String(selectedIndex)}>{settings}</ErrorBoundary>
        </aside>
      ) : null}

      <ErrorBoundary>
        <Timeline
          document={shown}
          assetUrls={assetUrls}
          player={player}
          selectedIndex={selectedIndex}
          narration={production?.narration ?? null}
          locked={Boolean(proposal)}
          onSelect={select}
          onEdit={edit}
          onChange={push}
          onSeek={seek}
          onAsk={
            demo || studio.readOnly
              ? undefined
              : (target) => {
                  select(target);
                  setPanel("draw");
                }
          }
        />
      </ErrorBoundary>
    </div>
  );
};
