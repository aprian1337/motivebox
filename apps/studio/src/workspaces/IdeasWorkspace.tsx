import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check } from "@phosphor-icons/react";
import { Cost } from "../components/billing/Cost.js";
import { LevelMenu } from "../components/LevelPicker.js";
import { IdeaDetail } from "../components/ideas/IdeaDetail.js";
import { Raka } from "../components/Raka.js";
import { SceneStill } from "../components/SceneStill.js";
import type { IdeaBoard, IdeaResponse, Level, TopicIdea } from "../lib/api.js";
import { identityStyle } from "../lib/episodeDefaults.js";
import { LEVELS, LOOKS_AT, MAX_RATING, ideaCover } from "../lib/ideas.js";
import { STARTER_ASSET_URLS } from "../lib/sampleProject.js";
import { useIdeas } from "../lib/useIdeas.js";
import type { Studio } from "../lib/useStudio.js";
import { t, tx } from "../lib/i18n.js";

type Filter = IdeaResponse["status"];

const FILTERS: Array<{ id: Filter; label: string; empty: string }> = [
  { id: "open", label: t("New"), empty: t("You answered every idea. Look for more above.") },
  {
    id: "kept",
    label: t("Saved"),
    empty: t("Nothing saved yet. Save an idea to come back to it."),
  },
  { id: "dismissed", label: t("Dismissed"), empty: t("Nothing dismissed.") },
];

const STARTS = [
  t("Something people get wrong"),
  t("News from this month"),
  t("Questions beginners ask"),
];

/** What the channel is about, for the ideas to follow. */
const About: React.FC<{ studio: Studio }> = ({ studio }) => {
  const about = studio.project?.about ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (studio.demo) {
    return (
      <p className="mt-2 text-[15px] text-ink-secondary">
        {t("Everyday questions about the body")}
      </p>
    );
  }
  if (draft === null) {
    return (
      <p className="mt-2 max-w-[70ch] text-[15px] text-ink-secondary">
        {about || t("Say what this channel is about, and the ideas fit better.")}{" "}
        {studio.readOnly ? null : (
          <button type="button" className="mb-text-btn" onClick={() => setDraft(about)}>
            {about ? t("Change") : t("Describe it")}
          </button>
        )}
      </p>
    );
  }
  return (
    <form
      className="mt-3 max-w-[620px]"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        studio.updateProject({ about: draft }).then(
          () => setDraft(null),
          (err: Error) => setError(err.message)
        );
      }}
    >
      <textarea
        aria-label={t("What this channel is about")}
        className="mb-textarea"
        maxLength={400}
        autoFocus
        value={draft}
        placeholder={t("Everyday questions about the body, for people who hated biology class")}
        onChange={(e) => setDraft(e.target.value)}
      />
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex gap-2">
        <button type="submit" className="mb-btn">
          {t("Save")}
        </button>
        <button type="button" className="mb-btn !bg-transparent" onClick={() => setDraft(null)}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
};

/** The search while it runs: what it looks up, and how far it is. */
const Looking: React.FC<{ search: NonNullable<IdeaBoard["search"]> }> = ({ search }) => {
  const weighing = search.looks.length > 0 && search.looked >= search.looks.length;
  return (
    <section
      aria-label={t("Finding topics")}
      className="mb-10 rounded-lg bg-accent-soft p-6 md:p-7"
    >
      <h2 role="status" className="font-display text-xl font-extrabold tracking-[-0.03em]">
        {search.looks.length === 0
          ? t("Reading your channel")
          : weighing
            ? t("Weighing what {sources} sources say", { sources: search.sources })
            : t("Looking around the web")}
      </h2>
      {search.looks.length > 0 ? (
        <ol className="mt-4 grid gap-3">
          {search.looks.map((look, i) => {
            const done = i < search.looked;
            return (
              <li key={look.kind} className="flex items-start gap-3 text-[15px]">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center">
                  {done ? (
                    <Check size={16} weight="bold" aria-label={t("Done")} />
                  ) : i === search.looked ? (
                    <i className="mb-waiting" />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="font-semibold">{LOOKS_AT[look.kind]}</span>
                  <span className="block text-ink-secondary">{look.query}</span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
      <div className="mb-meter mt-5">
        <i style={{ width: `${Math.max(4, search.progress_pct)}%` }} />
      </div>
      <p className="mt-3 text-sm text-ink-secondary">
        {t("You can leave this page, it keeps going.")}
      </p>
    </section>
  );
};

/** The six ratings as bars, to tell ideas apart at a glance. */
const Shape: React.FC<{ factors: TopicIdea["factors"] }> = ({ factors }) => (
  <span className="mb-shape" aria-hidden="true">
    {factors.map((f) => (
      <i key={f.kind} style={{ height: `${10 + (90 * f.rating) / MAX_RATING}%` }} />
    ))}
  </span>
);

const FirstTime: React.FC = () => (
  <section className="relative grid min-h-[380px] overflow-hidden rounded-xl bg-film-violet text-night md:grid-cols-2">
    <div className="z-10 p-7 md:p-12">
      <h2 className="font-display text-[clamp(2rem,4vw,3.25rem)] leading-none font-extrabold tracking-[-0.04em]">
        {t("No topic yet? Good.")}
      </h2>
      <p className="mt-5 max-w-[38ch] text-lg leading-snug">
        {t(
          "We look at what people ask, what is new and what others already made. You get up to five ideas with their sources, and how strong each one looks."
        )}
      </p>
    </div>
    <div className="relative min-h-[260px]">
      <div className="absolute inset-0">
        <Raka expression="curious" />
      </div>
    </div>
  </section>
);

export const IdeasWorkspace: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { demo } = studio;
  const { board, search, looking, error, find, answer, makeEpisode, retry } = useIdeas(studio);
  const [wish, setWish] = useState("");
  const [level, setLevel] = useState<Level | null>(null);
  const [asking, setAsking] = useState(false);
  const [filter, setFilter] = useState<Filter>("open");
  const [selected, setSelected] = useState<string | null>(null);
  /** On a phone the list and the idea take turns. */
  const [opened, setOpened] = useState(false);
  const detail = useRef<HTMLDivElement>(null);

  const all = useMemo(() => board?.ideas ?? [], [board]);
  const shown = all.filter((item) => item.status === filter);
  const current = shown.find((item) => item.id === selected) ?? shown[0];

  // New ideas are what someone waited for, so show them.
  const newest = all[0]?.job_id;
  useEffect(() => {
    setFilter("open");
    setSelected(null);
    setOpened(false);
  }, [newest]);

  const style = useMemo(() => identityStyle(studio.identity), [studio.identity]);
  const host = studio.characters.find((c) => Object.keys(c.sprite_urls).length > 0);
  const covers = useMemo(
    () => new Map(all.map((item, i) => [item.id, ideaCover(item.idea, style, host, i)])),
    [all, host, style]
  );
  const assetUrls = useMemo(
    () => ({ ...STARTER_ASSET_URLS, ...studio.assetUrls }),
    [studio.assetUrls]
  );

  const reply = (item: IdeaResponse, status: Filter) => {
    const next = shown[shown.indexOf(item) + 1] ?? shown[shown.indexOf(item) - 1];
    setSelected(next?.id ?? null);
    setOpened(false);
    void answer(item, status);
  };

  const busy = looking || asking;
  const offered = demo ? undefined : studio.billing?.topic_ideas;
  const wanted = level ?? search?.level ?? offered?.usual ?? "balanced";
  const price = offered?.options.find((option) => option.level === wanted)?.price;
  return (
    <>
      <div className={opened ? "max-[1199px]:hidden" : ""}>
        <h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-tight font-extrabold tracking-[-0.04em]">
          {t("Ideas")}
        </h1>
        <About key={studio.project?.id} studio={studio} />

        <form
          className="mt-7 mb-10"
          onSubmit={(e) => {
            e.preventDefault();
            setAsking(true);
            void find(wish, wanted).finally(() => setAsking(false));
          }}
        >
          <div className="flex flex-wrap gap-2">
            <input
              aria-label={t("A topic or a mood to start from")}
              className="mb-input !min-h-12 !w-auto min-w-0 flex-[1_1_320px] !text-base"
              value={wish}
              maxLength={300}
              disabled={demo || studio.readOnly}
              placeholder={t("Anything in mind? Leave it empty to be surprised")}
              onChange={(e) => setWish(e.target.value)}
            />
            <button
              type="submit"
              className={`mb-btn mb-btn-lg max-sm:w-full ${current ? "" : "mb-btn-primary"}`}
              disabled={demo || studio.readOnly || busy || !board}
            >
              {busy ? t("Looking...") : all.length > 0 ? t("Find more") : t("Find topics")}
              {busy ? null : <Cost price={price} />}
            </button>
            <LevelMenu
              levels={offered && { ...offered, level: wanted }}
              label={t("AI that finds the ideas")}
              disabled={studio.readOnly || busy}
              onChange={setLevel}
            />
          </div>
          {demo || studio.readOnly ? null : (
            <p className="mt-2 flex flex-wrap gap-x-5">
              {STARTS.map((start) => (
                <button
                  key={start}
                  type="button"
                  className="mb-text-btn text-sm"
                  onClick={() => setWish(start)}
                >
                  {start}
                </button>
              ))}
            </p>
          )}
        </form>
      </div>

      {error ? (
        <p role="alert" className="mb-8 text-[15px] text-err">
          {error}{" "}
          {board ? null : (
            <button type="button" className="mb-text-btn" onClick={() => void retry()}>
              {t("Try again")}
            </button>
          )}
        </p>
      ) : null}
      {search && looking ? <Looking search={search} /> : null}
      {search && !looking && ["failed", "dead_letter"].includes(search.status) ? (
        <p role="alert" className="mb-8 text-[15px] text-err">
          {tx("The last search stopped. {lasterror}", { lasterror: search.last_error })}
        </p>
      ) : null}

      {!board ? (
        error ? null : (
          <p role="status" className="py-16 text-[15px] text-ink-secondary">
            {t("Opening your ideas...")}
          </p>
        )
      ) : all.length === 0 ? (
        looking ? null : (
          <FirstTime />
        )
      ) : (
        <div className="grid items-start gap-x-12 min-[1200px]:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
          <div className={opened ? "max-[1199px]:hidden" : ""}>
            <div role="group" aria-label={t("Show")} className="mb-filters">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => {
                    setFilter(id);
                    setSelected(null);
                  }}
                >
                  {label}{" "}
                  <span className="mb-mono">{all.filter((i) => i.status === id).length}</span>
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <p className="py-10 text-[15px] text-ink-secondary">
                {FILTERS.find((f) => f.id === filter)?.empty}
              </p>
            ) : (
              <ul className="grid gap-1">
                {shown.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="mb-idea"
                      aria-current={current?.id === item.id ? "true" : undefined}
                      onClick={() => {
                        setSelected(item.id);
                        setOpened(true);
                        detail.current?.scrollIntoView({ block: "nearest" });
                      }}
                    >
                      <span className="block w-14 shrink-0 overflow-hidden rounded-sm">
                        <SceneStill
                          document={covers.get(item.id)!}
                          assetUrls={assetUrls}
                          atMs={2000}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 leading-snug font-bold">
                          {item.idea.title}
                        </span>
                        <span className="mt-1 block text-sm text-ink-secondary">
                          {item.video_id ? t("Episode made") : LEVELS[item.idea.level]}
                        </span>
                      </span>
                      <span className="grid shrink-0 justify-items-end gap-1.5">
                        <span className="mb-mono text-[15px] font-semibold">
                          <span className="sr-only">{t("Potential ")}</span>
                          {item.idea.potential}
                        </span>
                        <Shape factors={item.idea.factors} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div ref={detail} className={`scroll-mt-6 ${opened ? "" : "max-[1199px]:hidden"}`}>
            <button
              type="button"
              className="mb-btn mb-6 min-[1200px]:hidden"
              onClick={() => setOpened(false)}
            >
              <ArrowLeft size={16} weight="bold" aria-hidden="true" />
              {t("All ideas")}
            </button>
            {current ? (
              <IdeaDetail
                key={current.id}
                item={current}
                cover={covers.get(current.id)!}
                assetUrls={assetUrls}
                blocked={
                  demo
                    ? "The demo cannot make episodes."
                    : studio.readOnly
                      ? "This project is archived."
                      : null
                }
                onAnswer={(status) => reply(current, status)}
                onMake={() => makeEpisode(current)}
                onOpen={(id) => void studio.openVideo(id)}
              />
            ) : null}
          </div>
        </div>
      )}
    </>
  );
};
