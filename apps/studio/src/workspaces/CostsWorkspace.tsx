import React, { useCallback, useEffect, useState } from "react";
import { ArrowsClockwise, Receipt, Warning } from "@phosphor-icons/react";
import { formatIdr, studioApi, type CostSummaryResponse } from "../lib/api.js";

export interface CostsWorkspaceProps {
  serverOnline: boolean;
}

const USD_TO_IDR = 18_500;
const PHASE0_COGS_CEILING_IDR = 13_500;

const CREDIT_SCHEDULE: Array<{ operation: string; stage: string; rate: string; notes: string }> = [
  {
    operation: "Cited Web Research",
    stage: "research",
    rate: "4 cr",
    notes: "Retrieves verifiable domain literature before script drafting",
  },
  {
    operation: "Spoken Script & 3 Hook Variants",
    stage: "script",
    rate: "8 cr",
    notes: "Structured narration segments aligned to SceneDocumentV1",
  },
  {
    operation: "Voice Synthesis & Word Alignment",
    stage: "voice",
    rate: "5 to 10 cr / 500 chars",
    notes: "Millisecond word_cues[] for karaoke highlight captions",
  },
  {
    operation: "Cmd+K Co-Editor Dry-Run Patch",
    stage: "co_editor",
    rate: "1 cr",
    notes: "Instant JSON patch diff on canvas; visual regen opt-in only",
  },
  {
    operation: "Single-Scene Visual Regeneration",
    stage: "scene_regen",
    rate: "8 cr",
    notes: "Rebuilds one scene while locking neighboring timeline clips",
  },
  {
    operation: "1080p MP4 Broadcast Master",
    stage: "render",
    rate: "6 cr / 30s",
    notes: "30 fps Remotion render + two-pass FFmpeg -14.0 LUFS loudnorm",
  },
];

export const CostsWorkspace: React.FC<CostsWorkspaceProps> = ({ serverOnline }) => {
  const [data, setData] = useState<CostSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCosts = useCallback(async () => {
    if (!serverOnline) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await studioApi.getCosts();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cost ledger");
    } finally {
      setLoading(false);
    }
  }, [serverOnline]);

  useEffect(() => {
    void loadCosts();
  }, [loadCosts]);

  const totalUsd = data ? Number.parseFloat(data.total_usd_cost) || 0 : 0;
  const totalIdr = totalUsd * USD_TO_IDR;

  return (
    <section
      aria-label="Production Cost Ledger"
      className="flex min-h-0 flex-1 flex-col bg-canvas"
    >
      {/* Top Ledger Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div>
          <h1 className="font-display text-base font-semibold tracking-[-0.02em] text-ink sm:text-lg">
            Production Cost &amp; COGS Ledger
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Direct provider spend recorded in PostgreSQL <code>usage_cost_events</code> against the
            Phase 0 COGS ceiling.
          </p>
        </div>

        <button
          type="button"
          className="mb-btn"
          disabled={loading || !serverOnline}
          onClick={() => void loadCosts()}
        >
          <ArrowsClockwise size={14} aria-hidden="true" />
          <span>{loading ? "Refreshing..." : "Refresh Ledger"}</span>
        </button>
      </div>

      {/* 4-Cell Contiguous Hairline Telemetry Strip (Real State Only, Zero Invented Spend) */}
      <dl className="grid grid-cols-1 divide-y divide-line border-b border-line bg-surface sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="px-4 py-3.5 md:px-6">
          <dt className="font-mono text-[11px] text-ink-muted">LEDGER SOURCE</dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-ink">
            {serverOnline ? "PostgreSQL · Live" : "Offline Preview Mode"}
          </dd>
        </div>

        <div className="px-4 py-3.5 md:px-6">
          <dt className="font-mono text-[11px] text-ink-muted">RECORDED DIRECT SPEND</dt>
          <dd className="mb-tabular mt-1 font-mono text-sm font-semibold text-accent-text">
            {serverOnline && data
              ? `$${totalUsd.toFixed(4)} · ${formatIdr(totalIdr)}`
              : "Rp 0 (No live calls)"}
          </dd>
        </div>

        <div className="px-4 py-3.5 md:px-6">
          <dt className="font-mono text-[11px] text-ink-muted">PHASE 0 COGS CEILING</dt>
          <dd className="mb-tabular mt-1 font-mono text-sm font-semibold text-ink">
            &lt;= {formatIdr(PHASE0_COGS_CEILING_IDR)} / 60s
          </dd>
        </div>

        <div className="px-4 py-3.5 md:px-6">
          <dt className="font-mono text-[11px] text-ink-muted">FX REFERENCE</dt>
          <dd className="mb-tabular mt-1 font-mono text-sm font-semibold text-ink">
            {formatIdr(USD_TO_IDR)} / 1 USD
          </dd>
        </div>
      </dl>

      {/* Main Ledger Body: Offline Preview, Error, Loading Skeleton, Empty, or Populated Table */}
      <div className="flex-1 p-4 md:p-6">
        {!serverOnline ? (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 rounded-sm border border-line bg-surface p-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Receipt size={16} className="text-accent-text" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-ink">
                    Local backend offline (Preview Mode)
                  </h2>
                </div>
                <p className="max-w-[68ch] text-xs leading-relaxed text-ink-secondary">
                  Start PostgreSQL and <code>motivebox-server</code> locally to record live per-call
                  USD and IDR usage events from your configured BYOK providers.
                </p>
                <pre className="mt-2 overflow-x-auto rounded-sm border border-line bg-inset p-3 font-mono text-[11px] text-ink-secondary">
                  docker compose up -d postgres{"\n"}cargo run --manifest-path backend/Cargo.toml --bin motivebox-server
                </pre>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-ink-muted">
                <span>PUBLISHED OPERATION CREDIT SCHEDULE</span>
                <span>1 CREDIT = RP 200 BASE</span>
              </div>
              <div className="overflow-x-auto border border-line bg-surface">
                <table className="mb-table">
                  <thead>
                    <tr>
                      <th>Operation</th>
                      <th>Stage Key</th>
                      <th>PAYG Rate</th>
                      <th>Scope</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CREDIT_SCHEDULE.map((row) => (
                      <tr key={row.stage}>
                        <td className="font-medium text-ink">{row.operation}</td>
                        <td className="mb-mono text-ink-secondary">{row.stage}</td>
                        <td className="mb-mono font-semibold text-accent-text">{row.rate}</td>
                        <td className="text-ink-secondary">{row.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : error ? (
          <div className="rounded-sm border border-err/35 bg-surface p-6">
            <div className="flex items-start gap-3">
              <Warning size={20} className="mt-0.5 shrink-0 text-err" aria-hidden="true" />
              <div className="space-y-2">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Could not load usage_cost_events ledger
                </h2>
                <p className="text-xs text-ink-secondary">{error}</p>
                <button type="button" className="mb-btn" onClick={() => void loadCosts()}>
                  Retry query
                </button>
              </div>
            </div>
          </div>
        ) : loading && !data ? (
          <div
            aria-busy="true"
            aria-label="Loading cost ledger"
            className="border border-line bg-surface"
          >
            <div className="border-b border-line px-4 py-3 font-mono text-xs text-ink-muted">
              Loading usage_cost_events from PostgreSQL...
            </div>
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="grid grid-cols-4 gap-4 border-b border-line px-4 py-3 last:border-b-0"
              >
                <div className="h-3.5 rounded-sm bg-elevated" />
                <div className="h-3.5 rounded-sm bg-elevated" />
                <div className="h-3.5 rounded-sm bg-elevated" />
                <div className="h-3.5 rounded-sm bg-elevated" />
              </div>
            ))}
          </div>
        ) : data && data.breakdown.length === 0 ? (
          <div className="rounded-sm border border-line bg-surface p-6">
            <div className="flex items-start gap-3">
              <Receipt size={20} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
              <div className="space-y-1.5">
                <h2 className="font-display text-sm font-semibold text-ink">
                  No provider spend recorded yet
                </h2>
                <p className="max-w-[58ch] text-xs leading-relaxed text-ink-secondary">
                  Trigger Cited Research, Script, Voice Synthesis, or Scene Regeneration from Story
                  &amp; Voice or Studio Canvas to log real per-provider USD and IDR events here.
                </p>
              </div>
            </div>
          </div>
        ) : data ? (
          <div className="overflow-x-auto border border-line bg-surface">
            <table className="mb-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Provider</th>
                  <th>Model</th>
                  <th>Billing Mode</th>
                  <th>Calls</th>
                  <th>USD Cost</th>
                  <th>Est. IDR</th>
                </tr>
              </thead>
              <tbody>
                {data.breakdown.map((row, idx) => {
                  const usd = Number.parseFloat(row.total_usd_cost) || 0;
                  return (
                    <tr key={`${row.provider}-${row.model}-${idx}`}>
                      <td className="mb-mono text-ink">{row.capability}</td>
                      <td>{row.provider}</td>
                      <td className="mb-mono text-ink-secondary">{row.model}</td>
                      <td>
                        <span className="mb-badge mb-mono">{row.billing_mode}</span>
                      </td>
                      <td className="mb-mono mb-tabular">{row.event_count}</td>
                      <td className="mb-mono mb-tabular">${usd.toFixed(5)}</td>
                      <td className="mb-mono mb-tabular font-semibold text-ink">
                        {formatIdr(usd * USD_TO_IDR)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
};
