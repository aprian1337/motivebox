import React, { useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import type { IdeaResponse, TopicIdea } from "../../lib/api.js";
import { AD_RISKS, FACTORS, LEVELS, MAX_RATING } from "../../lib/ideas.js";
import { MovingCover } from "../MovingCover.js";
import { t, tx } from "../../lib/i18n.js";

const SUPPORT: Record<TopicIdea["support"], string> = {
  good: t("Backed by three or more sites"),
  some: t("Backed by one or two sites"),
  none: t("No source found, so this is a hunch"),
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="border-t border-line py-7">
    <h3 className="mb-4 font-display text-xl font-extrabold tracking-[-0.03em]">{title}</h3>
    {children}
  </section>
);

const Meter: React.FC<{ rating: number }> = ({ rating }) => (
  <span
    className="mb-rating"
    role="img"
    aria-label={t("{rating} out of {MAXRATING}", { rating, MAXRATING: MAX_RATING })}
  >
    {Array.from({ length: MAX_RATING }, (_, i) => (
      <i key={i} data-on={i < rating} />
    ))}
  </span>
);

/** Everything known about one idea, and what to do with it. */
export const IdeaDetail: React.FC<{
  item: IdeaResponse;
  cover: SceneDocumentV1;
  assetUrls: Record<string, string>;
  /** Why no episode can be made from it here, if so. */
  blocked: string | null;
  onAnswer: (status: IdeaResponse["status"]) => void;
  onMake: () => Promise<void>;
  onOpen: (videoId: string) => void;
}> = ({ item, cover, assetUrls, blocked, onAnswer, onMake, onOpen }) => {
  const { idea } = item;
  const [playing, setPlaying] = useState(false);
  const [making, setMaking] = useState(false);
  const ads = AD_RISKS[idea.ad_risk];
  return (
    <article aria-label={idea.title}>
      <div className="grid gap-x-8 gap-y-6 pb-8 sm:grid-cols-[200px_minmax(0,1fr)]">
        <div
          className="w-[150px] overflow-hidden rounded-lg sm:w-full"
          onPointerEnter={(e) => setPlaying(e.pointerType === "mouse")}
          onPointerLeave={() => setPlaying(false)}
        >
          <MovingCover document={cover} assetUrls={assetUrls} playing={playing} />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.05] font-extrabold tracking-[-0.04em]">
            {idea.title}
          </h2>
          <p className="mt-3 max-w-[52ch] text-[17px] leading-relaxed text-ink-secondary">
            {idea.question}
          </p>
          <div className="mt-6 flex items-end gap-4">
            <span className="mb-potential">{idea.potential}</span>
            <p className="pb-1 text-[15px] leading-snug">
              <span className="block font-bold">
                {tx("{v} potential", { v: LEVELS[idea.level] })}
              </span>
              <span className="text-ink-secondary">{SUPPORT[idea.support]}</span>
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {item.video_id ? (
              <button
                type="button"
                className="mb-btn mb-btn-lg mb-btn-primary"
                onClick={() => onOpen(item.video_id!)}
              >
                {t("Open the episode")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="mb-btn mb-btn-lg mb-btn-primary"
                  disabled={Boolean(blocked) || making}
                  onClick={() => {
                    setMaking(true);
                    void onMake().finally(() => setMaking(false));
                  }}
                >
                  {making ? t("Making it...") : t("Make this episode")}
                </button>
                <button
                  type="button"
                  className="mb-btn mb-btn-lg"
                  onClick={() => onAnswer(item.status === "kept" ? "open" : "kept")}
                >
                  {item.status === "kept" ? t("Remove from saved") : t("Save")}
                </button>
                <button
                  type="button"
                  className="mb-btn mb-btn-lg !bg-transparent hover:!bg-muted"
                  onClick={() => onAnswer(item.status === "dismissed" ? "open" : "dismissed")}
                >
                  {item.status === "dismissed" ? t("Bring it back") : t("Dismiss")}
                </button>
              </>
            )}
          </div>
          {blocked && !item.video_id ? (
            <p className="mt-3 text-sm text-ink-secondary">{blocked}</p>
          ) : null}
        </div>
      </div>

      <Section title={t("Why people would watch")}>
        <dl className="grid gap-4">
          {idea.factors.map((factor) => (
            <div
              key={factor.kind}
              className="grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-x-5 gap-y-1 sm:grid-cols-[88px_96px_minmax(0,1fr)]"
            >
              <dt className="text-[15px] font-semibold">{FACTORS[factor.kind]}</dt>
              <dd>
                <Meter rating={factor.rating} />
              </dd>
              <dd className="text-[15px] leading-snug text-ink-secondary max-sm:col-span-2">
                {factor.reason}
                {factor.lowered ? t(" Counts for less, because no source backs it.") : null}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-[62ch] text-sm text-ink-secondary">
          {t(
            "The number compares your ideas with each other. It is an estimate by AI and does not predict views."
          )}
        </p>
      </Section>

      <Section title={t("What the sources say")}>
        {idea.facts.length > 0 ? (
          <ul className="grid gap-4">
            {idea.facts.map((fact) => {
              const source = idea.sources[fact.source];
              return (
                <li key={fact.text} className="max-w-[66ch] text-[15px] leading-relaxed">
                  {fact.text}{" "}
                  {source ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      title={source.title}
                      className="inline-flex items-center gap-0.5 font-semibold text-accent-text hover:underline"
                    >
                      {source.domain}
                      <ArrowUpRight size={13} weight="bold" aria-hidden="true" />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="max-w-[60ch] text-[15px] text-ink-secondary">
            {t(
              "Nothing was found that backs this idea. If you make it, the episode starts with research of its own."
            )}
          </p>
        )}
      </Section>

      <Section title={t("How to tell it")}>
        <p className="mb-quote">{idea.hook}</p>
        <dl className="mt-6 grid gap-5 text-[15px] leading-relaxed sm:grid-cols-2 sm:gap-x-10">
          <div className="sm:col-span-2">
            <dt className="font-semibold">{t("What makes it different")}</dt>
            <dd className="max-w-[62ch] text-ink-secondary">{idea.angle}</dd>
          </div>
          <div>
            <dt className="font-semibold">{t("Show")}</dt>
            <dd className="text-ink-secondary">
              <ul>
                {idea.shots.map((shot) => (
                  <li key={shot}>{shot}</li>
                ))}
              </ul>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{t("Length")}</dt>
            <dd className="text-ink-secondary">
              {tx("{lengthsec} seconds", { lengthsec: idea.length_sec })}
            </dd>
          </div>
        </dl>
      </Section>

      <Section title={t("Can it earn?")}>
        <p className={`text-[15px] font-semibold ${ads.tone}`}>{ads.label}</p>
        <p className="mt-1 max-w-[62ch] text-[15px] leading-relaxed text-ink-secondary">
          {tx("{adnote} YouTube also asks for original work, so put your own view in the script.", {
            adnote: idea.ad_note,
          })}
        </p>
      </Section>
    </article>
  );
};
