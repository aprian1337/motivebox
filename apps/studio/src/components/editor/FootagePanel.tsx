import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowSquareOut, MagicWand, MagnifyingGlass } from "@phosphor-icons/react";
import type { SceneSpec } from "@motivebox/contracts";
import {
  studioApi,
  type FootageClip,
  type FootageSource,
  type Price,
  type ProductionResponse,
} from "../../lib/api.js";
import { creditLines, creditsInOrder, LIBRARIES } from "../../lib/footage.js";
import { Cost } from "../billing/Cost.js";
import { CopyButton } from "../CopyButton.js";

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
const keyOf = (clip: FootageClip) => `${clip.source}:${clip.source_id}`;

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

/** A still that plays while a pointer or the keyboard is on it. */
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
      aria-label={`Use ${clip.title || "this clip"}, ${seconds} seconds, by ${clip.author}`}
      onClick={onPick}
      onPointerEnter={() => setPlaying(!calm)}
      onPointerLeave={() => setPlaying(false)}
      onFocus={() => setPlaying(!calm)}
      onBlur={() => setPlaying(false)}
    >
      <img src={clip.poster_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
      {playing ? <video src={clip.preview_url} autoPlay muted loop playsInline /> : null}
      <span className="mb-take-time">{picked ? "Fetching..." : `${seconds} s`}</span>
    </button>
  );
};

/** Camera footage: for the whole episode in one go, or one clip for the open scene. */
export const FootagePanel: React.FC<{
  videoId: string | null;
  production: ProductionResponse | null;
  scene: SceneSpec;
  number: number;
  wide: boolean;
  readOnly: boolean;
  price?: Price;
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
  number,
  wide,
  readOnly,
  price,
  matching,
  fetching,
  problem,
  onMatch,
  onPick,
}) => {
  const [words, setWords] = useState("");
  const [asked, setAsked] = useState("");
  const [clips, setClips] = useState<FootageClip[] | null>(null);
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
    async (query: string, nextPage: number) => {
      const q = query.trim();
      if (!videoId || !q) return;
      const turn = ++latest.current;
      setBusy(true);
      setError(null);
      try {
        const found = await studioApi.searchFootage(videoId, q, scene.duration_ms, nextPage);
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
        In your own episodes you search free camera footage here, or let Motivebox find clips for
        the whole episode. This demo has no connection to the libraries.
      </p>
    );
  }
  if (sources.length === 0) {
    return (
      <p className="text-[15px] leading-relaxed text-ink-secondary">
        Camera footage is not set up on this server yet. It needs a free key from{" "}
        <Library source="pexels" /> or <Library source="pixabay" />.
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
        {matching === null ? "Find footage for every scene" : `Finding footage, ${matching}%`}
        {matching === null ? <Cost price={price} /> : null}
      </button>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        {matching === null
          ? "Looks at each find and keeps the drawing where no clip fits. Your own clips stay."
          : "Clips appear in the scenes one by one. You can keep working."}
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
          void search(words, 1);
        }}
      >
        <label className="mb-label" htmlFor="footage-words">
          For scene {number}
        </label>
        <div className="flex gap-2">
          <input
            id="footage-words"
            type="search"
            className="mb-input min-w-0"
            placeholder="waves at night"
            maxLength={100}
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
          <button
            type="submit"
            className="mb-icon-btn !h-10 !w-10 !bg-muted"
            aria-label="Search footage"
            disabled={busy || !words.trim()}
          >
            <MagnifyingGlass size={18} aria-hidden="true" />
          </button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {busy ? "Searching" : clips ? `${clips.length} clips for ${asked}` : ""}
      </p>

      {clips === null ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          {busy ? "Searching..." : "Name what the camera sees. English finds the most."}
        </p>
      ) : clips.length === 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          Nothing for "{asked}". Try fewer words, such as one thing and one place.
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
              onClick={() => void search(asked, page + 1)}
            >
              {busy ? "Searching..." : "More"}
            </button>
          ) : null}
        </>
      )}
      <p className="mt-3 text-[13px] text-ink-secondary">
        Free videos from{" "}
        {sources.map((source, i) => (
          <React.Fragment key={source}>
            {i > 0 ? " and " : ""}
            <Library source={source} />
          </React.Fragment>
        ))}
        .
      </p>

      {credits.length > 0 ? (
        <section aria-labelledby="footage-credits" className="mt-6 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-3">
            <h3 id="footage-credits" className="text-[15px] font-bold">
              In this episode
            </h3>
            <CopyButton
              text={creditLines(production).join("\n")}
              label="Copy the credits"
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
                  {LIBRARIES[credit.source].name} license
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};
