import React, { useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { adminApi, type AuditRow } from "../api.js";
import { ACTIONS, when } from "../format.js";
import { ListState, PageTitle, Pager, useLoad } from "../shared.js";

const shown = (value: unknown): string =>
  value && typeof value === "object"
    ? Object.values(value).map(shown).join(" until ")
    : String(value);

const detail = (row: AuditRow) =>
  Object.entries((row.detail_json ?? {}) as Record<string, unknown>)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${key.replace(/_/g, " ")}: ${shown(value)}`)
    .join(", ");

export const AuditTable: React.FC<{ rows: AuditRow[] }> = ({ rows }) => (
  <div className="con-scroll">
    <table className="mb-table">
      <thead>
        <tr>
          <th>When</th>
          <th>Who</th>
          <th>What</th>
          <th>Details</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="align-top">
            <td className="text-ink-secondary">{when(row.created_at)}</td>
            <td>{row.actor}</td>
            <td className="font-semibold">{ACTIONS[row.action] ?? row.action}</td>
            <td className="min-w-[220px] !whitespace-normal text-ink-secondary">
              {[row.target, detail(row)].filter(Boolean).join(", ")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const DAY_MS = 24 * 60 * 60 * 1000;

/** The rows of a period as a file, for an accountant or a lawyer. */
const Download: React.FC = () => {
  const [from, setFrom] = useState(() => isoDay(new Date(Date.now() - 30 * DAY_MS)));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const ready = from && to && from <= to;
  const day = "mb-input !w-auto";
  return (
    <div className="mb-8 flex flex-wrap items-end gap-3">
      <label className="mb-label">
        From
        <input
          type="date"
          className={`${day} mt-1.5 block`}
          max={to}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label className="mb-label">
        Until
        <input
          type="date"
          className={`${day} mt-1.5 block`}
          min={from}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <a
        className="mb-btn mb-1.5"
        aria-disabled={!ready}
        href={
          ready
            ? adminApi.auditExportUrl(
                new Date(`${from}T00:00:00+07:00`),
                new Date(new Date(`${to}T00:00:00+07:00`).getTime() + DAY_MS)
              )
            : undefined
        }
      >
        <DownloadSimple size={18} aria-hidden="true" />
        Download
      </a>
    </div>
  );
};

export const AuditPage: React.FC<{ canExport: boolean }> = ({ canExport }) => {
  const [page, setPage] = useState(0);
  const { data, error, reload } = useLoad(() => adminApi.auditLogs(page), String(page));
  return (
    <>
      <PageTitle title="Audit log" />
      <p className="-mt-3 mb-6 max-w-[60ch] text-[15px] text-ink-secondary">
        Every change made here. The database refuses to edit or delete these rows.
      </p>
      {canExport ? <Download /> : null}
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && "Nothing yet."}
        onRetry={reload}
      />
      {data?.length ? <AuditTable rows={data} /> : null}
      <Pager page={page} rows={data?.length ?? 0} onPage={setPage} />
    </>
  );
};
