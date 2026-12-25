import React, { useEffect, useState } from "react";
import { studioApi, type CostSummaryResponse, type ReliabilityResponse } from "../lib/api.js";
import { formatIdr } from "../lib/currency.js";
import type { Studio } from "../lib/useStudio.js";
import { t, tx } from "../lib/i18n.js";

/** Rounded reference rate, only used to show dollars in rupiah. */
const USD_TO_IDR = 18_500;

const CAPABILITY_LABELS: Record<string, string> = {
  research: t("Research"),
  text_llm: t("Writing, planning and drawing"),
  co_editor_patch: t("Requested edits"),
  voice_tts: t("Narration"),
  stt_align: t("Caption timing"),
  image_gen: t("Images"),
  image_vision: t("Image checks"),
  video_gen: t("Video clips"),
  render: t("Export"),
};

const amount = (usd: string) => Number.parseFloat(usd) || 0;

/** Said as a sentence, because one failed step out of three is not a trend worth a chart. */
const Reliability: React.FC<{ data: ReliabilityResponse }> = ({ data }) => {
  const rate = data.finished_jobs ? (data.failed_jobs / data.finished_jobs) * 100 : 0;
  const steps = `${data.finished_jobs} ${data.finished_jobs === 1 ? t("step") : t("steps")}`;
  return (
    <section aria-label={t("Last 30 days")} className="mt-16">
      <h2 className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em]">
        {t("Last 30 days")}
      </h2>
      <p className="mt-3 max-w-[60ch] text-lg leading-relaxed text-ink-secondary">
        {data.finished_jobs === 0
          ? t("No work has run yet.")
          : t(
              "{failedjobs} of {steps} failed ({toFixed}%){v}. {exports} exported, {publishedvideos} published.",
              {
                failedjobs: data.failed_jobs,
                steps,
                toFixed: rate.toFixed(1),
                v: data.retried_jobs
                  ? t(", and {retriedjobs} worked on a second try", {
                      retriedjobs: data.retried_jobs,
                    })
                  : "",
                exports: data.exports,
                publishedvideos: data.published_videos,
              }
            )}
        {data.median_export_ms
          ? t(" A typical export takes {round} seconds.", {
              round: Math.round(data.median_export_ms / 1000),
            })
          : ""}
      </p>
      {rate > 5 ? (
        <p role="alert" className="mt-3 text-[15px] text-warn">
          {t("More than 1 in 20 steps fail. Check your provider's status and balance.")}
        </p>
      ) : null}
    </section>
  );
};

export const CostsWorkspace: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { online, production } = studio;
  const [costs, setCosts] = useState<CostSummaryResponse | null>(null);
  const [reliability, setReliability] = useState<ReliabilityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const episodeCost = production?.total_usd_cost;

  // Refetched whenever the open episode spends something.
  useEffect(() => {
    if (!online) return;
    let active = true;
    setError(null);
    Promise.all([studioApi.getCosts(), studioApi.getReliability()])
      .then(([nextCosts, nextReliability]) => {
        if (!active) return;
        setCosts(nextCosts);
        setReliability(nextReliability);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [online, episodeCost, attempt]);

  const total = costs ? amount(costs.total_usd_cost) : 0;

  return (
    <div className="max-w-[960px]">
      <h1 className="font-display text-[clamp(2.5rem,6vw,4.5rem)] leading-none font-extrabold tracking-[-0.045em]">
        {costs ? t("${toFixed} spent", { toFixed: total.toFixed(2) }) : t("Costs")}
      </h1>
      <p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-ink-secondary">
        {costs
          ? t("About {formatIdr} across every project, billed by your providers.", {
              formatIdr: formatIdr(total * USD_TO_IDR),
            })
          : t("What your AI providers charge for each call.")}
        {production
          ? t(" This episode: ${toFixed}, about {formatIdr}.", {
              toFixed: amount(production.total_usd_cost).toFixed(3),
              formatIdr: formatIdr(amount(production.total_usd_cost) * USD_TO_IDR),
            })
          : ""}
      </p>

      <div className="mt-12">
        {!online ? (
          <p className="text-[15px] text-ink-secondary">{t("The demo makes no paid calls.")}</p>
        ) : error ? (
          <div role="alert" className="text-[15px] text-err">
            <p>{tx("Costs could not be loaded: {error}", { error })}</p>
            <button type="button" className="mb-btn mt-3" onClick={() => setAttempt((n) => n + 1)}>
              {t("Try again")}
            </button>
          </div>
        ) : !costs ? (
          <p role="status" className="text-[15px] text-ink-secondary">
            {t("Loading costs...")}
          </p>
        ) : costs.breakdown.length === 0 ? (
          <p className="text-[15px] text-ink-secondary">
            {t("Nothing spent yet. Paid calls show up here the moment they finish.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mb-table">
              <thead>
                <tr>
                  <th>{t("Used for")}</th>
                  <th>{t("Model")}</th>
                  <th className="text-right">{t("Calls")}</th>
                  <th className="text-right">{t("USD")}</th>
                  <th className="text-right">{t("Rupiah")}</th>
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
      {reliability ? <Reliability data={reliability} /> : null}
    </div>
  );
};
