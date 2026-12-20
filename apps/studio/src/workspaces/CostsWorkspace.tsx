import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { formatIdr, studioApi, type CostSummaryResponse } from "../lib/api.js";

export interface CostsWorkspaceProps {
  serverOnline: boolean;
}

const USD_TO_IDR = 18_500;
const PHASE0_COGS_CEILING_IDR = 13_500;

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
      setData(await studioApi.getCosts());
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
  const totalEvents = data?.breakdown.reduce((sum, row) => sum + row.event_count, 0) ?? 0;
  const spendRows = (data?.breakdown ?? [])
    .map((row) => ({
      ...row,
      usd: Number.parseFloat(row.total_usd_cost) || 0,
    }))
    .sort((a, b) => b.usd - a.usd);

  return (
    <main className="mb-workspace mb-costs-workspace" aria-label="Production cost ledger">
      <header className="mb-workspace-header mb-editorial-workspace-header">
        <div className="mb-workspace-intro">
          <span className="mb-workspace-eyebrow">04 / PRODUCTION ACCOUNTING</span>
          <h1 className="mb-workspace-title">Know what each cut costs.</h1>
          <p className="mb-workspace-desc">
            Provider charges recorded in <code>usage_cost_events</code>, grouped by production capability.
          </p>
        </div>
        <button
          type="button"
          className="mb-btn"
          disabled={loading || !serverOnline}
          onClick={() => void loadCosts()}
          title={!serverOnline ? "Connect the local server to refresh recorded costs" : "Refresh recorded costs"}
        >
          <RefreshCw size={14} aria-hidden="true" />
          <span>{loading ? "Refreshing..." : "Refresh ledger"}</span>
        </button>
      </header>

      {!serverOnline ? (
        <section className="mb-ledger-state" aria-live="polite">
          <span className="mb-ledger-state-index">NO LIVE CONNECTION</span>
          <h2>Cost records are not available in preview mode.</h2>
          <p>
            Start PostgreSQL and the Motivebox server to record and inspect provider charges.
            This view will populate from the production cost ledger.
          </p>
          <code>docker compose up postgres</code>
          <code>cargo run --manifest-path backend/Cargo.toml --bin motivebox-server</code>
        </section>
      ) : error ? (
        <section className="mb-ledger-state mb-ledger-state-error" role="alert">
          <TriangleAlert size={18} aria-hidden="true" />
          <span className="mb-ledger-state-index">LEDGER UNAVAILABLE</span>
          <h2>Could not load cost records.</h2>
          <p>{error}</p>
          <button type="button" className="mb-btn" onClick={() => void loadCosts()}>
            Retry request
          </button>
        </section>
      ) : loading && !data ? (
        <section className="mb-ledger-state" role="status" aria-live="polite">
          <span className="mb-ledger-state-index">LOADING LEDGER</span>
          <h2>Retrieving provider charges…</h2>
          <p>Waiting for the cost summary from the local server.</p>
        </section>
      ) : data && data.breakdown.length === 0 ? (
        <section className="mb-ledger-state">
          <span className="mb-ledger-state-index">NO RECORDS YET</span>
          <h2>The ledger is ready for its first production event.</h2>
          <p>
            Run a supported research, script, voice, or scene visual job to record its provider usage here.
          </p>
        </section>
      ) : data ? (
        <>
          <section className="mb-costs-summary" aria-label="Recorded cost summary">
            <div className="mb-costs-summary-primary">
              <span className="mb-ledger-state-index">TOTAL RECORDED COST</span>
              <strong className="mb-costs-total mb-mono">${totalUsd.toFixed(4)} <small>USD</small></strong>
              <span className="mb-costs-converted">{formatIdr(totalIdr)} estimated</span>
            </div>
            <div className="mb-costs-summary-item">
              <span>Usage events</span>
              <strong className="mb-mono">{totalEvents.toLocaleString("en-US")}</strong>
            </div>
            <div className="mb-costs-summary-item">
              <span>Capabilities</span>
              <strong className="mb-mono">{data.breakdown.length}</strong>
            </div>
            <div className="mb-costs-summary-item">
              <span>FX reference</span>
              <strong className="mb-mono">Rp 18,500 / USD</strong>
            </div>
          </section>

          <section className="mb-cost-composition" aria-labelledby="cost-composition-title">
            <div className="mb-cost-composition-heading">
              <div>
                <span className="mb-workspace-eyebrow">SPEND COMPOSITION</span>
                <h2 id="cost-composition-title">Where the spend goes</h2>
              </div>
              <span className="mb-mono">{spendRows.length} capabilities</span>
            </div>
            <div className="mb-cost-composition-list">
              {spendRows.map((row, index) => {
                const share = totalUsd > 0 ? (row.usd / totalUsd) * 100 : 0;
                return (
                  <div className="mb-cost-composition-row" key={`${row.provider}-${row.model}-${row.capability}-${index}`}>
                    <div className="mb-cost-composition-label">
                      <strong>{row.capability}</strong>
                      <span>{row.provider} / {row.model}</span>
                    </div>
                    <div
                      className="mb-cost-composition-track"
                      role="progressbar"
                      aria-label={`${row.capability} share of recorded cost`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Number(share.toFixed(1))}
                    >
                      <span style={{ width: `${share}%` }} />
                    </div>
                    <div className="mb-cost-composition-value">
                      <strong className="mb-mono">${row.usd.toFixed(5)}</strong>
                      <span className="mb-mono">{share.toFixed(1)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mb-ledger-section" aria-labelledby="ledger-breakdown-title">
            <div className="mb-ledger-section-heading">
              <div>
                <span className="mb-workspace-eyebrow">COST BREAKDOWN</span>
                <h2 id="ledger-breakdown-title">By production capability</h2>
              </div>
              <span className="mb-ledger-record-count">{data.breakdown.length} rows</span>
            </div>

            <div className="mb-ledger-table-wrap">
              <table className="mb-table mb-ledger-table">
                <caption className="sr-only">Recorded AI and render costs by provider and model</caption>
                <thead>
                  <tr>
                    <th scope="col">Capability</th>
                    <th scope="col">Provider</th>
                    <th scope="col">Model</th>
                    <th scope="col">Billing mode</th>
                    <th scope="col">Calls</th>
                    <th scope="col">USD cost</th>
                    <th scope="col">Est. IDR</th>
                  </tr>
                </thead>
                <tbody>
                  {data.breakdown.map((row, index) => {
                    const usd = Number.parseFloat(row.total_usd_cost) || 0;
                    return (
                      <tr key={`${row.provider}-${row.model}-${index}`}>
                        <td>{row.capability}</td>
                        <td>{row.provider}</td>
                        <td className="mb-mono">{row.model}</td>
                        <td><span className="mb-ledger-mode">{row.billing_mode}</span></td>
                        <td className="mb-mono">{row.event_count.toLocaleString("en-US")}</td>
                        <td className="mb-mono">${usd.toFixed(5)}</td>
                        <td className="mb-mono">{formatIdr(usd * USD_TO_IDR)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mb-ledger-footnote">
              IDR values are estimates using the fixed reference rate of Rp {USD_TO_IDR.toLocaleString("en-US")} per USD.
              The USD totals remain the recorded source values.
            </p>
          </section>

          <p className="mb-ledger-target-note">
            Phase 0 reference: average direct COGS target of {formatIdr(PHASE0_COGS_CEILING_IDR)} per 60 second video.
          </p>
        </>
      ) : null}
    </main>
  );
};
