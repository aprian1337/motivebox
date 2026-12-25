import React, { useCallback, useEffect, useRef, useState } from "react";
import { CaretLeft, CaretRight, Check, Copy } from "@phosphor-icons/react";
import type { IssuedLink } from "./api.js";
import { when } from "./format.js";

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Loads data for a screen, again whenever `key` changes or `reload` is called. */
export function useLoad<T>(load: () => Promise<T>, key: string, everyMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    let current = true;
    const run = () =>
      latest
        .current()
        .then((next) => {
          if (!current) return;
          setData(next);
          setError(null);
        })
        .catch((err) => current && setError(messageOf(err)));
    void run();
    const timer = everyMs
      ? setInterval(() => document.visibilityState === "visible" && void run(), everyMs)
      : undefined;
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [key, version, everyMs]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, setData, error, setError, reload };
}

export const PageTitle: React.FC<{ title: string; children?: React.ReactNode }> = ({
  title,
  children,
}) => (
  <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
    <h1 className="font-display text-[40px] leading-none font-extrabold tracking-[-0.04em]">
      {title}
    </h1>
    {children}
  </div>
);

/** What a list shows before it has rows. */
export const ListState: React.FC<{
  loading: boolean;
  error: string | null;
  empty: string | false;
  onRetry: () => void;
}> = ({ loading, error, empty, onRetry }) => {
  if (error) {
    return (
      <p role="alert" className="py-6 text-[15px] text-err">
        {error}{" "}
        <button type="button" className="mb-text-btn ml-2" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  }
  if (loading) {
    return (
      <p role="status" className="py-6 text-[15px] text-ink-secondary">
        Loading...
      </p>
    );
  }
  return empty ? <p className="py-6 text-[15px] text-ink-secondary">{empty}</p> : null;
};

export const PAGE_SIZE = 50;

export const Pager: React.FC<{ page: number; rows: number; onPage: (page: number) => void }> = ({
  page,
  rows,
  onPage,
}) =>
  page > 0 || rows === PAGE_SIZE ? (
    <div className="mt-6 flex items-center gap-2 text-sm text-ink-secondary">
      <button
        type="button"
        className="mb-icon-btn"
        aria-label="Newer"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
      >
        <CaretLeft size={18} aria-hidden="true" />
      </button>
      Page {page + 1}
      <button
        type="button"
        className="mb-icon-btn"
        aria-label="Older"
        disabled={rows < PAGE_SIZE}
        onClick={() => onPage(page + 1)}
      >
        <CaretRight size={18} aria-hidden="true" />
      </button>
    </div>
  ) : null;

/** A one-time link to pass on. It cannot be shown again. */
export const LinkBox: React.FC<{ link: IssuedLink; text: string }> = ({ link, text }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-[15px] leading-relaxed text-ink-secondary">
        {text} It works once, until {when(link.expires_at)}, and is not shown again.
      </p>
      <div className="mt-4 flex gap-2">
        <input
          readOnly
          aria-label="One-time link"
          className="mb-input mb-mono"
          value={link.url}
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          className="mb-btn mb-btn-primary"
          onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true))}
        >
          {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
};

/** Runs `submit` and keeps the reason when it fails. */
export function useSubmit(submit: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await submit();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, onSubmit };
}

export const FormError: React.FC<{ error: string | null }> = ({ error }) =>
  error ? (
    <p role="alert" className="mb-4 text-[15px] text-err">
      {error}
    </p>
  ) : null;

export const AI_ACCESS: Record<string, string> = {
  byok: "Their own keys",
  managed: "Our accounts",
  credits: "Our plans and credits",
};
