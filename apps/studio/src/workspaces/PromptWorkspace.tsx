import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, MagicWand } from "@phosphor-icons/react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { Cost } from "../components/billing/Cost.js";
import { FinishSummary } from "../components/make/MakeSummary.js";
import { MakeSteps } from "../components/make/MakeSteps.js";
import { VideoPreview } from "../components/make/VideoPreview.js";
import { ApiError, studioApi } from "../lib/api.js";
import { lengthText } from "../lib/chapters.js";
import { LEVELS } from "../lib/levels.js";
import { orderOf, type MediaOrder } from "../lib/mediaJobs.js";
import { videoState } from "../lib/picturePlan.js";
import { STAGE_LABELS } from "../lib/stages.js";
import { useChat, type ChatLine } from "../lib/useChat.js";
import type { Studio } from "../lib/useStudio.js";
import { fromServer, t, tx } from "../lib/i18n.js";

const LOOK_WISHES = [
  t("Brighter colors"),
  t("Calmer, with less on screen"),
  t("More like a hand drawing"),
];
const CHANGES = [
  t("Make the opening more surprising"),
  t("Calmer music"),
  t("Bigger captions"),
  t("Add a fitting sound to every scene"),
];
/** The work that a change can ask for, one scene at a time. */
const SCENE_WORK = ["custom_scene", "scene_voice", "scene_regen"];

const Chips: React.FC<{
  texts: string[];
  disabled: boolean;
  onPick: (text: string) => void;
}> = ({ texts, disabled, onPick }) => (
  <div className="chat-chips">
    {texts.map((text) => (
      <button
        key={text}
        type="button"
        className="make-chip"
        disabled={disabled}
        onClick={() => onPick(text)}
      >
        {text}
      </button>
    ))}
  </div>
);

/** What the AI wants to do about a wish, with what it takes. It waits for a yes. */
const Offer: React.FC<{
  orders: MediaOrder[];
  onYes: () => void;
  onNo: () => void;
}> = ({ orders, onYes, onNo }) => {
  const credits = orders.reduce((sum, { price }) => sum + (price?.credits ?? 0), 0);
  return (
    <div className="chat-card">
      <ul>
        {orders.map(({ name, payload }, i) => (
          <li key={i}>
            <strong>{name}</strong>
            <span>{String(payload.request ?? payload.text ?? payload.prompt)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="mb-btn" onClick={onYes}>
          {t("Yes, do it")}
          <Cost price={{ credits, pass_edit: false, pass_seconds: 0 }} />
        </button>
        <button type="button" className="mb-text-btn" onClick={onNo}>
          {t("No, leave it")}
        </button>
      </div>
    </div>
  );
};

/** A video that is made and changed with words alone: what was said on the left, the video on the right. */
export const PromptWorkspace: React.FC<{
  studio: Studio;
  onOpenEditor: () => void;
}> = ({ studio, onOpenEditor }) => {
  const { production, prices, readOnly, wholeRun, video } = studio;
  const { document, push } = studio.history;
  const chat = useChat(video?.id ?? "");
  const [wish, setWish] = useState("");
  const [asking, setAsking] = useState(false);
  const [planning, setPlanning] = useState(false);
  /** The change that can be taken back: the newest one, as long as nothing came after it. */
  const [last, setLast] = useState<{
    line: string;
    before: SceneDocumentV1;
    after: SceneDocumentV1;
  } | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const state = videoState(studio);
  const working = studio.activeJobs.filter((job) => SCENE_WORK.includes(job.stage));
  const film = studio.activeJobs.find((job) => job.stage === "film");
  const failure =
    wholeRun?.status === "failed"
      ? fromServer(wholeRun.error ?? "")
      : state === "sample"
        ? studio.failureOf("film")
        : null;
  const sceneFailure = SCENE_WORK.map((stage) => studio.failureOf(stage)).find(Boolean);
  const canAsk =
    !readOnly && !asking && (state === "sample" || state === "made" || state === "partly");

  useEffect(() => {
    // The newest is at the bottom, and is read from its first line. The page stays where it is.
    const box = list.current;
    const newest = box?.lastElementChild;
    if (!box || !newest) return;
    const start = newest.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollBy({ top: start - 16 });
  }, [chat.lines.length, asking, state]);

  if (!video) return null;

  const change = async (text: string) => {
    const before = document;
    const {
      proposed_document,
      applied_patches,
      deferred_media_jobs,
      summary_id,
      identity_warnings,
    } = await studioApi.proposeCoEditorEdit(video.id, {
      instruction: text,
      current_document: before,
      selected_scene_id: null,
      narration_duration_ms: production?.narration?.duration_ms ?? null,
      identity_locks: {
        enforce_palette: false,
        require_character_reference: true,
      },
    });
    const line = chat.say({
      from: "ai",
      text: [summary_id, ...identity_warnings.map(fromServer)].join(" "),
      jobs: deferred_media_jobs.length > 0 ? deferred_media_jobs : undefined,
    });
    if (applied_patches.length > 0) {
      push(proposed_document);
      setLast({ line, before, after: proposed_document });
    }
    void studio.reloadBilling().catch(() => undefined);
  };

  const ask = async (text: string) => {
    const said = text.trim();
    if (!said || !canAsk) return;
    chat.say({ from: "you", text: said });
    setWish("");
    if (state === "sample") {
      await studio.run("film", { sample: true, wish: said });
      return;
    }
    setAsking(true);
    try {
      await change(said);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 402)) {
        chat.say({
          from: "problem",
          text: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      setAsking(false);
    }
  };

  const ordersOf = ({ jobs = [] }: ChatLine) =>
    jobs.map((job) => orderOf(job, document, prices)).filter((order) => order !== null);
  const accept = async (line: ChatLine) => {
    chat.answer(line.id);
    for (const { stage, payload } of ordersOf(line)) await studio.run(stage, payload);
  };

  const level = prices?.whole_video.level;
  const rest = prices?.whole_video.options.find((option) => option.level === level)?.price;

  return (
    <div className="chat">
      <section className="chat-side" aria-label={t("Conversation")}>
        <div ref={list} className="chat-lines">
          <p className="chat-you">{video.topic_brief || video.title}</p>
          <p className="chat-facts">
            {[
              level ? t("{name} model", { name: LEVELS[level].name }) : null,
              lengthText(video.target_duration_sec),
              production?.narration ? t("voice recorded") : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>

          {chat.lines.map((line) => {
            const orders = line.answered ? [] : ordersOf(line);
            return (
              <div key={line.id}>
                <p
                  className={line.from === "you" ? "chat-you" : "chat-ai"}
                  data-problem={line.from === "problem" || undefined}
                >
                  {line.text}
                </p>
                {last?.line === line.id && last.after === document ? (
                  <button
                    type="button"
                    className="mb-text-btn"
                    onClick={() => {
                      push(last.before);
                      setLast(null);
                      chat.say({ from: "ai", text: t("Taken back.") });
                    }}
                  >
                    {t("Undo this change")}
                  </button>
                ) : null}
                {orders.length > 0 ? (
                  <Offer
                    orders={orders}
                    onYes={() => void accept(line)}
                    onNo={() => chat.answer(line.id)}
                  />
                ) : null}
              </div>
            );
          })}

          <MakeSteps studio={studio} />
          {state === "making" && wholeRun?.status !== "running" && film ? (
            <div className="chat-card" role="status">
              <p>
                {production?.sample_scene_id
                  ? t("Making the scene again, the way you asked")
                  : t("Making the scenes")}{" "}
                <span className="mb-mono">{film.progressPct}%</span>
              </p>
              <div className="mb-meter">
                <i style={{ width: `${Math.max(4, film.progressPct)}%` }} />
              </div>
            </div>
          ) : null}
          {asking ? (
            <p className="chat-ai" role="status">
              <i className="mb-waiting mr-2 inline-block" />
              {t("Working on it...")}
            </p>
          ) : null}
          {working.map((job) => (
            <p key={job.id} className="chat-ai" role="status">
              {STAGE_LABELS[job.stage]?.running} <span className="mb-mono">{job.progressPct}%</span>
            </p>
          ))}
          {sceneFailure && working.length === 0 && state === "made" ? (
            <p className="chat-ai" data-problem role="alert">
              {tx("That did not work: {failure}", { failure: sceneFailure })}
            </p>
          ) : null}

          {state === "sample" ? (
            <div className="chat-card">
              <h2>{t("This is how it will look. Do you like it?")}</h2>
              <p>
                {t(
                  "One scene is finished, the others follow in the same look. Or say below what should be different."
                )}
              </p>
              {failure ? (
                <p role="alert" className="!text-err">
                  {failure}
                </p>
              ) : null}
              <button
                type="button"
                className="mb-btn mb-btn-primary mb-btn-lg"
                disabled={readOnly}
                onClick={() => void studio.makeVideo("video")}
              >
                {t("Yes, make the rest")}
                <Cost price={rest} />
              </button>
              <Chips texts={LOOK_WISHES} disabled={!canAsk} onPick={(text) => void ask(text)} />
              <p className="chat-price">
                {t("Another look for this scene")} <Cost price={prices?.film_sample} />
              </p>
            </div>
          ) : null}

          {state === "nothing" || state === "draft" || state === "partly" ? (
            <div className="chat-card">
              <h2>
                {failure
                  ? t("It stopped")
                  : state === "partly"
                    ? t("Some scenes still need their pictures")
                    : t("The video is not made yet")}
              </h2>
              <p role={failure ? "alert" : undefined} className={failure ? "!text-err" : undefined}>
                {failure ??
                  (state === "draft"
                    ? t("The words and the scenes are ready. AI still has to film, draw and edit.")
                    : t("AI does everything that is missing, in one go."))}
              </p>
              {failure ? <p>{t("What is done stays. You only pay for what is left.")}</p> : null}
              <button
                type="button"
                className="mb-btn mb-btn-primary mb-btn-lg"
                disabled={readOnly}
                onClick={() =>
                  failure ? void studio.makeVideo(wholeRun?.until ?? "video") : setPlanning(true)
                }
              >
                <MagicWand size={18} aria-hidden="true" />
                {failure ? t("Go on") : t("Make the video")}
                <Cost price={rest} />
              </button>
            </div>
          ) : null}

          {state === "made" ? (
            <div className="chat-card">
              <h2>{t("Your video is ready")}</h2>
              <p>
                {t(
                  "Watch it, then export it at the top right. Anything you want different, just say it."
                )}
              </p>
              <Chips texts={CHANGES} disabled={!canAsk} onPick={(text) => void ask(text)} />
              <button type="button" className="mb-text-btn" onClick={onOpenEditor}>
                {t("Change details by hand")}
              </button>
            </div>
          ) : null}
        </div>

        <form
          className="chat-box"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(wish);
          }}
        >
          <textarea
            aria-label={
              state === "sample" ? t("What should look different?") : t("What should change?")
            }
            rows={1}
            maxLength={2000}
            value={wish}
            disabled={!canAsk}
            placeholder={
              state === "sample"
                ? t("Darker, like a night at sea")
                : canAsk || asking
                  ? t("Make scene 2 show a map instead")
                  : t("You can ask for changes once it is made")
            }
            onChange={(e) => setWish(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void ask(wish);
            }}
          />
          <button type="submit" aria-label={t("Send")} disabled={!canAsk || !wish.trim()}>
            <ArrowUp size={18} weight="bold" aria-hidden="true" />
          </button>
        </form>
      </section>

      <section className="chat-stage" aria-label={t("Your video")}>
        {studio.hasScenes ? (
          <>
            <VideoPreview studio={studio} sceneId={production?.sample_scene_id} />
            {state === "draft" || state === "partly" || (state === "making" && !film) ? (
              <p className="chat-note">
                {t("Only words on simple layouts so far. The pictures come in the last step.")}
              </p>
            ) : null}
          </>
        ) : (
          <p className="chat-empty">
            {state === "making"
              ? t("Your video appears here as soon as its scenes are planned.")
              : t("Your video appears here.")}
          </p>
        )}
      </section>
      {planning ? <FinishSummary studio={studio} onClose={() => setPlanning(false)} /> : null}
    </div>
  );
};
