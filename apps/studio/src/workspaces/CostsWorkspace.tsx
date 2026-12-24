import React, { useEffect, useState } from "react";
import { formatIdr, studioApi, type CostSummaryResponse } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";

/** Rounded reference rate, only used to show dollars in rupiah. */
const USD_TO_IDR = 18_500;

const CAPABILITY_LABELS: Record<string, string> = {
  research: "Research",
  text_llm: "Writing, planning and drawing",
  co_editor_patch: "Requested edits",
  voice_tts: "Narration",
  stt_align: "Caption timing",
  image_gen: "Images",
  image_vision: "Image checks",
  render: "Export",
};

const amount = (usd: string) => Number.parseFloat(usd) || 0;

export const CostsWorkspace: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { online, production } = studio;
  const [costs, setCosts] = useState<CostSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const episodeCost = production?.total_usd_cost;

  // Refetched whenever the open episode spends something.
  useEffect(() => {
    if (!online) return;
    let active = true;
    setError(null);
    studioApi
      .getCosts()
      .then((res) => active && setCosts(res))
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [online, episodeCost, attempt]);

  const total = costs ? amount(costs.total_usd_cost) : 0;

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 py-8 md:px-8 md:py-10">
      <h1 className="font-display text-2xl font-semibold tracking-[-0.025em] text-ink">
        {costs ? `$${total.toFixed(2)} spent` : "Costs"}
      </h1>
      <p className="mt-1.5 max-w-[60ch] text-[13px] leading-relaxed text-ink-secondary">
        {costs
          ? `About ${formatIdr(total * USD_TO_IDR)} across every project, billed by your providers.`
          : "What your AI providers charge for each call."}
        {production
          ? ` This episode: $${amount(production.total_usd_cost).toFixed(3)}, about ${formatIdr(
              amount(production.total_usd_cost) * USD_TO_IDR
            )}.`
          : ""}
      </p>

      <div className="mt-8">
        {!online ? (
          <p className="text-[13px] text-ink-secondary">The demo makes no paid calls.</p>
        ) : error ? (
          <div role="alert" className="text-[13px] text-err">
            <p>Costs could not be loaded: {error}</p>
            <button
              type="button"
              className="mb-btn mt-3"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </button>
          </div>
        ) : !costs ? (
          <p role="status" className="text-[13px] text-ink-secondary">
            Loading costs...
          </p>
        ) : costs.breakdown.length === 0 ? (
          <p className="text-[13px] text-ink-secondary">
            Nothing spent yet. Paid calls show up here the moment they finish.
          </p>
        ) : (
          <div className="overflow-x-auto border-y border-line">
            <table className="mb-table">
              <thead>
                <tr>
                  <th>Used for</th>
                  <th>Model</th>
                  <th className="text-right">Calls</th>
                  <th className="text-right">USD</th>
                  <th className="text-right">Rupiah</th>
                </tr>
              </thead>
              <tbody>
                {costs.breakdown.map((row) => (
                  <tr key={`${row.capability}-${row.provider}-${row.model}-${row.billing_mode}`}>
                    <td className="text-ink">
                      {CAPABILITY_LABELS[row.capability] ?? row.capability}
                    </td>
                    <td className="mb-mono text-ink-secondary">{row.model}</td>
                    <td className="mb-mono text-right">{row.event_count}</td>
                    <td className="mb-mono text-right">${amount(row.total_usd_cost).toFixed(4)}</td>
                    <td className="mb-mono text-right">
                      {formatIdr(amount(row.total_usd_cost) * USD_TO_IDR)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
