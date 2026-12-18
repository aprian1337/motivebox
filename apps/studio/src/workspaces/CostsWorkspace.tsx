import React, { useCallback, useEffect, useState } from "react";
import { Receipt, RefreshCw, TriangleAlert } from "lucide-react";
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
    <main className="mb-workspace" aria-label="Production Cost Ledger">
      <div className="mb-workspace-header">
        <div>
          <h1 className="mb-workspace-title">AI & Render Cost Ledger</h1>
          <p className="mb-workspace-desc">
            Authoritative spend recorded in PostgreSQL <code>usage_cost_events</code>. Phase 0
            target: average direct COGS ≤ {formatIdr(PHASE0_COGS_CEILING_IDR)} per 60s video.
          </p>
        </div>

        <button
          type="button"
          className="mb-btn"
          disabled={loading || !serverOnline}
          onClick={() => void loadCosts()}
        >
          <RefreshCw size={14} strokeWidth={1.75} />
          <span>{loading ? "Refreshing..." : "Refresh Ledger"}</span>
        </button>
      </div>

      {!serverOnline ? (
        <section className="mb-panel">
          <div className="mb-empty">
            <Receipt size={28} strokeWidth={1.5} />
            <strong>Local server offline (Preview Mode)</strong>
            <p style={{ margin: 0, maxWidth: 480, fontSize: 13 }}>
              Start <code>docker compose up postgres</code> and{" "}
              <code>cargo run --manifest-path backend/Cargo.toml --bin motivebox-server</code> to
              record and audit live provider costs per capability.
            </p>
          </div>
        </section>
      ) : error ? (
        <section className="mb-panel">
          <div className="mb-empty">
            <TriangleAlert size={28} strokeWidth={1.5} style={{ color: "var(--mb-semantic-danger)" }} />
            <strong>Could not load cost ledger</strong>
            <p style={{ margin: 0, fontSize: 13 }}>{error}</p>
            <button type="button" className="mb-btn" onClick={() => void loadCosts()}>
              Retry
            </button>
          </div>
        </section>
      ) : loading && !data ? (
        <section className="mb-panel">
          <div className="mb-empty">
            <span>Loading usage_cost_events...</span>
          </div>
        </section>
      ) : data && data.breakdown.length === 0 ? (
        <section className="mb-panel">
          <div className="mb-empty">
            <Receipt size={28} strokeWidth={1.5} />
            <strong>No provider spend recorded yet</strong>
            <p style={{ margin: 0, maxWidth: 460, fontSize: 13 }}>
              Run Research, Script, Voice, or Scene Visual generation from Story & Voice or Timeline
              Studio to log real per-provider USD and IDR costs here.
            </p>
          </div>
        </section>
      ) : data ? (
        <>
          <div className="mb-inline-banner">
            <div>
              <span style={{ color: "var(--mb-ink-secondary)", marginRight: 12 }}>
                Total Recorded Direct Cost
              </span>
              <strong className="mb-mono" style={{ fontSize: 16, color: "var(--mb-accent-ochre)" }}>
                ${totalUsd.toFixed(4)} USD · {formatIdr(totalIdr)}
              </strong>
            </div>
            <span className="mb-badge mb-mono">FX Ref: Rp 18.500 / USD</span>
          </div>

          <section className="mb-panel" style={{ padding: 0, overflowX: "auto" }}>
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
                      <td className="mb-mono">{row.capability}</td>
                      <td>{row.provider}</td>
                      <td className="mb-mono">{row.model}</td>
                      <td>
                        <span className="mb-badge mb-mono">{row.billing_mode}</span>
                      </td>
                      <td className="mb-mono">{row.event_count}</td>
                      <td className="mb-mono">${usd.toFixed(5)}</td>
                      <td className="mb-mono">{formatIdr(usd * USD_TO_IDR)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </main>
  );
};
