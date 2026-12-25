import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowSquareOut, ImageSquare, MagicWand, MagnifyingGlass } from "@phosphor-icons/react";
import { shotsOf } from "@motivebox/compositions";
import type { SceneSpec } from "@motivebox/contracts";
import {
  studioApi,
  type FootageClip,
  type FootageSource,
  type OwnMedia,
  type Price,
  type ProductionResponse,
} from "../../lib/api.js";
import { creditLines, creditsInOrder, licenceName, LIBRARIES } from "../../lib/footage.js";
import { Cost } from "../billing/Cost.js";
import type { Studio } from "../../lib/useStudio.js";
import { CopyButton } from "../CopyButton.js";
import { OwnMediaPanel } from "./OwnMediaPanel.js";
import { ShotStrip } from "./ShotStrip.js";
import { t, tx } from "../../lib/i18n.js";

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
const keyOf = (clip: FootageClip) => clip.page_url;

const Library: React.FC<{ source: FootageSource }> = ({ source }) => (
  <a
    href={LIBRARIES[source].url}
    target="_blank"
    rel="noreferrer"
    className="font-semibold text-accent-text hover:underline"
  >
    {LIBRARIES[source].name}
  </a>
);

/** A photo, or a still that plays while a pointer or the keyboard is on it. */
const Tile: React.FC<{
  clip: FootageClip;
  wide: boolean;
  disabled: boolean;
  picked: boolean;
  onPick: () => void;
}> = ({ clip, wide, disabled, picked, onPick }) => {
  const [playing, setPlaying] = useState(false);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const seconds = Math.round(clip.duration_ms / 1000);
  return (
    <button
      type="button"
      className="mb-take"
      data-wide={wide}
      data-picked={picked}
      disabled={disabled}
      aria-label={t("Use {v}, {v2}, by {author}{v3}", {
        v: clip.title || (clip.still ? t("this photo") : t("this clip")),
        v2: clip.still ? t("photo") : `${seconds} seconds`,
        author: clip.author,
        v3: clip.credit_needed ? t(", needs a credit") : "",
      })}
      title={`${clip.title}\n${clip.author}, ${LIBRARIES[clip.source].name}, ${clip.licence_name}`}
      onClick={onPick}
      onPointerEnter={() => setPlaying(!calm)}
      onPointerLeave={() => setPlaying(false)}
      onFocus={() => setPlaying(!calm)}
      onBlur={() => setPlaying(false)}
    >
      <img src={clip.poster_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
      {playing && !clip.still ? (
        <video src={clip.preview_url} autoPlay muted loop playsInline />
      ) : null}
      <span className="mb-take-time">
        {picked ? (
          t("Fetching...")
        ) : clip.still ? (
          <ImageSquare size={14} aria-hidden="true" />
        ) : (
          `${seconds} s`
        )}
      </span>
      {clip.credit_needed ? (
        <span className="mb-take-credit" aria-hidden="true">
          {t("Credit")}
        </span>
      ) : null}
    </button>
  );
};

const FreeFootage: React.FC<{
  videoId: string | null;
  production: ProductionResponse | null;
  scene: SceneSpec;
  /** Where a chosen clip goes, in words. */
  place: string;
  wide: boolean;
  readOnly: boolean;
  price?: Price;
  /** Chooses which AI looks at the finds. */
  level: React.ReactNode;
  /** How far the search for the whole episode is. */
  matching: number | null;
  /** The scenes that are fetching a clip. */
  fetching: boolean;
  problem: string | null;
  onMatch: () => void;
  onPick: (clip: FootageClip) => void;
}> = ({
  videoId,
  production,
  scene,
  place,
  wide,
  readOnly,
  price,
  level,
  matching,
  fetching,
  problem,
  onMatch,
  onPick,
}) => {
  const [words, setWords] = useState("");
  const [asked, setAsked] = useState("");
  const [clips, setClips] = useState<FootageClip[] | null>(null);
  const [photos, setPhotos] = useState(false);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const latest = useRef(0);
  const sources = production?.footage_sources ?? [];

  useEffect(() => {
    if (!fetching) setPicked(null);
  }, [fetching]);

  const search = useCallback(
    async (query: string, photos: boolean, nextPage: number) => {
      const q = query.trim();
      if (!videoId || !q) return;
      const turn = ++latest.current;
      setBusy(true);
      setError(null);
      try {
        const found = await studioApi.searchFootage(
          videoId,
          q,
          photos,
          scene.duration_ms,
          nextPage
        );
        if (turn !== latest.current) return;
        setClips((prev) => {
          const kept = nextPage > 1 && prev ? prev : [];
          const known = new Set(kept.map(keyOf));
          return [...kept, ...found.clips.filter((clip) => !known.has(keyOf(clip)))];
        });
        setAsked(q);
        setPage(nextPage);
        setMore(found.clips.length > 0 && nextPage < 10);
      } catch (err) {
        if (turn === latest.current) setError(messageOf(err));
      } finally {
        if (turn === latest.current) setBusy(false);
      }
    },
    [scene.duration_ms, videoId]
  );

  if (!production || !videoId) {
    return (
      <p className="text-[15px] leading-relaxed text-ink-secondary">
        {t(
          "In your own episodes you search free camera footage here, or let Motivebox find clips for the whole episode. This demo has no connection to the libraries."
        )}
      </p>
    );
  }

  const credits = creditsInOrder(production);
  return (
    <div>
      <button
        type="button"
        className="mb-btn w-full"
        disabled={readOnly || matching !== null}
        onClick={onMatch}
      >
        <MagicWand size={16} aria-hidden="true" />
        {matching === null
          ? t("Find footage for every scene")
          : t("Finding footage, {matching}%", { matching })}
        {matching === null ? <Cost price={price} /> : null}
      </button>
      {level}
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        {matching === null
          ? t("Looks at each find and keeps the drawing where no clip fits. Your own clips stay.")
          : t("Clips appear in the scenes one by one. You can keep working.")}
      </p>
      {problem ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {problem}
        </p>
      ) : null}

      <form
        role="search"
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          void search(words, photos, 1);
        }}
      >
        <label className="mb-label" htmlFor="footage-words">
          {tx("For {place}", { place })}
        </label>
        <div className="flex gap-2">
          <input
            id="footage-words"
            type="search"
            className="mb-input min-w-0"
            placeholder={t("waves at night")}
            maxLength={100}
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
          <button
            type="submit"
            className="mb-icon-btn !h-10 !w-10 !bg-muted"
            aria-label={t("Search footage")}
            disabled={busy || !words.trim()}
          >
            <MagnifyingGlass size={18} aria-hidden="true" />
          </button>
        </div>
        <div role="group" aria-label={t("Kind")} className="mb-segmented mt-2">
          {[false, true].map((kind) => (
            <button
              key={String(kind)}
              type="button"
              aria-pressed={photos === kind}
              onClick={() => {
                if (kind === photos) return;
                setPhotos(kind);
                setClips(null);
                if (words.trim()) void search(words, kind, 1);
              }}
            >
              {kind ? t("Photos") : t("Clips")}
            </button>
          ))}
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {busy
          ? t("Searching")
          : clips
            ? `${clips.length} ${photos ? "photos" : "clips"} for ${asked}`
            : ""}
      </p>

      {clips === null ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          {busy ? t("Searching...") : t("Name what the camera sees. English finds the most.")}
        </p>
      ) : clips.length === 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          {tx('Nothing for "{asked}". Try fewer words, such as one thing and one place.', {
            asked,
          })}
        </p>
      ) : (
        <>
          <div className="mb-takes" data-wide={wide} aria-busy={busy}>
            {clips.map((clip) => (
              <Tile
                key={keyOf(clip)}
                clip={clip}
                wide={wide}
                disabled={readOnly || fetching}
                picked={picked === keyOf(clip)}
                onPick={() => {
                  setPicked(keyOf(clip));
                  onPick(clip);
                }}
              />
            ))}
          </div>
          {more ? (
            <button
              type="button"
              className="mb-btn mt-3 w-full"
              disabled={busy}
              onClick={() => void search(asked, photos, page + 1)}
            >
              {busy ? t("Searching...") : t("More")}
            </button>
          ) : null}
        </>
      )}
      <p className="mt-3 text-[13px] text-ink-secondary">
        {tx("Free clips and photos from {map}, only with licences that let you earn money.{v}", {
          map: sources.map((source, i) => (
            <React.Fragment key={source}>
              {i === 0 ? "" : i === sources.length - 1 ? t(" and ") : ", "}
              <Library source={source} />
            </React.Fragment>
          )),
          v: clips?.some((clip) => clip.credit_needed)
            ? t(
                " Where it says Credit, the author has to be named. Your description does that by itself."
              )
            : "",
        })}
      </p>

      {credits.length > 0 ? (
        <section aria-labelledby="footage-credits" className="mt-6 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-3">
            <h3 id="footage-credits" className="text-[15px] font-bold">
              {t("In this episode")}
            </h3>
            <CopyButton
              text={creditLines(production).join("\n")}
              label={t("Copy the credits")}
              className="mb-btn"
            />
          </div>
          <ul className="mt-2">
            {credits.map((credit) => (
              <li key={credit.page_url} className="flex items-center justify-between gap-3">
                <a
                  href={credit.page_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 min-w-0 items-center gap-1 text-sm font-semibold hover:text-accent-text"
                >
                  <span className="truncate">{credit.author}</span>
                  <ArrowSquareOut size={14} className="shrink-0" aria-hidden="true" />
                </a>
                <a
                  href={credit.licence_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 shrink-0 items-center text-sm text-ink-secondary hover:text-ink hover:underline"
                >
                  {tx("{credit} license", { credit: licenceName(credit) })}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};

/** What plays behind the open scene: free footage, or the creator's own clips and photos. */
export const FootagePanel: React.FC<
  Omit<
    React.ComponentProps<typeof FreeFootage>,
    "place" | "videoId" | "production" | "readOnly"
  > & {
    studio: Studio;
    number: number;
    shot: number;
    onSelectShot: (shot: number) => void;
    onAdd: (files: File[]) => void;
    onUse: (media: OwnMedia) => void;
  }
> = ({ studio, number, shot, onSelectShot, onAdd, onUse, ...free }) => {
  const { assetUrls, production, readOnly, videoId } = studio;
  const [own, setOwn] = useState(false);
  const several = shotsOf(free.scene).length > 0;
  return (
    <div>
      {several ? (
        <div className="mb-field">
          <p className="mb-label">{tx("Scene {number}", { number })}</p>
          <ShotStrip
            scene={free.scene}
            assetUrls={assetUrls}
            selected={shot}
            readOnly={readOnly}
            onSelect={onSelectShot}
          />
        </div>
      ) : null}
      {production && videoId ? (
        <div role="group" aria-label={t("Where from")} className="mb-segmented mb-5">
          {[false, true].map((mine) => (
            <button
              key={String(mine)}
              type="button"
              className="whitespace-nowrap"
              aria-pressed={own === mine}
              onClick={() => setOwn(mine)}
            >
              {mine ? t("Your files") : t("Free library")}
            </button>
          ))}
        </div>
      ) : null}
      {own && production && videoId ? (
        <OwnMediaPanel studio={studio} wide={free.wide} onAdd={onAdd} onUse={onUse} />
      ) : (
        <FreeFootage
          {...free}
          videoId={videoId}
          production={production}
          readOnly={readOnly}
          place={
            several ? t("scene {number}, shot {v}", { number, v: shot + 1 }) : `scene ${number}`
          }
        />
      )}
    </div>
  );
};
