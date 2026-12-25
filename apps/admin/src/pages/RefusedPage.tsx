import React, { useState } from "react";
import { adminApi, type RefusedText } from "../api.js";
import { STAGES, ago } from "../format.js";
import { ListState, PageTitle, Pager, messageOf, useLoad } from "../shared.js";

const LONG = 400;

const Refused: React.FC<{
  row: RefusedText;
  canDecide: boolean;
  onOpenWorkspace: (id: string) => void;
  onDecided: () => void;
}> = ({ row, canDecide, onOpenWorkspace, onDecided }) => {
  const [whole, setWhole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const decide = (allow: boolean) => {
    setBusy(true);
    setError(null);
    adminApi
      .decideRefused(row.id, allow)
      .then(onDecided, (err) => setError(messageOf(err)))
      .finally(() => setBusy(false));
  };
  const long = row.content.length > LONG;
  return (
    <li className="grid gap-x-10 gap-y-4 border-t border-line py-6 md:grid-cols-[minmax(0,1fr)_240px]">
      <div className="min-w-0">
        <p className="text-[17px] leading-snug font-bold">{row.reason}</p>
        <blockquote className="mt-3 max-w-[68ch] rounded-md bg-muted px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">
          {long && !whole ? `${row.content.slice(0, LONG).trimEnd()}...` : row.content}
        </blockquote>
        {long ? (
          <button type="button" className="mb-text-btn mt-2" onClick={() => setWhole(!whole)}>
            {whole ? "Show less" : "Read all of it"}
          </button>
        ) : null}
      </div>
      <div className="text-sm text-ink-secondary">
        <button
          type="button"
          className="text-left text-[15px] font-semibold text-ink hover:underline"
          onClick={() => onOpenWorkspace(row.organization_id)}
        >
          {row.organization_name}
        </button>
        <p>
          {STAGES[row.stage] ?? row.stage}, {ago(row.created_at).toLowerCase()}
        </p>
        {row.tries > 1 ? <p>Tried {row.tries} times</p> : null}
        {row.decision ? (
          <p className="mt-2">
            <span className={row.decision === "allowed" ? "text-ok" : ""}>
              {row.decision === "allowed" ? "Allowed" : "Stays refused"}
            </span>{" "}
            by {row.decided_by}
          </p>
        ) : null}
        {canDecide ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {row.decision === "allowed" ? null : (
              <button type="button" className="mb-btn" disabled={busy} onClick={() => decide(true)}>
                Allow it
              </button>
            )}
            {row.decision === "refused" ? null : (
              <button
                type="button"
                className="mb-btn"
                disabled={busy}
                onClick={() => decide(false)}
              >
                Keep refused
              </button>
            )}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-err">
            {error}
          </p>
        ) : null}
      </div>
    </li>
  );
};

/** Texts that the content check refused. It is sometimes wrong, so a person can overrule it. */
export const RefusedPage: React.FC<{
  canDecide: boolean;
  onOpenWorkspace: (id: string) => void;
}> = ({ canDecide, onOpenWorkspace }) => {
  const [decided, setDecided] = useState(false);
  const [page, setPage] = useState(0);
  const { data, error, setData, reload } = useLoad(
    () => adminApi.refusedTexts(decided, page),
    `${decided}${page}`
  );
  const show = (next: boolean) => {
    if (next === decided) return;
    setData(null);
    setPage(0);
    setDecided(next);
  };
  return (
    <>
      <PageTitle title="Refused texts" />
      <p className="-mt-3 mb-6 max-w-[64ch] text-[15px] text-ink-secondary">
        What the content check did not let through. A text you allow works for everybody when it is
        tried again. For somebody who keeps trying, open the workspace and suspend it.
      </p>
      <div role="group" aria-label="Which texts" className="mb-filters">
        <button type="button" aria-pressed={!decided} onClick={() => show(false)}>
          Waiting
        </button>
        <button type="button" aria-pressed={decided} onClick={() => show(true)}>
          Decided
        </button>
      </div>
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && (decided ? "Nothing yet." : "Nothing waits for you.")}
        onRetry={reload}
      />
      {data?.length ? (
        <ul className="border-b border-line">
          {data.map((row) => (
            <Refused
              key={row.id}
              row={row}
              canDecide={canDecide}
              onOpenWorkspace={onOpenWorkspace}
              onDecided={reload}
            />
          ))}
        </ul>
      ) : null}
      <Pager page={page} rows={data?.length ?? 0} onPage={setPage} />
    </>
  );
};
