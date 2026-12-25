import React, { useState } from "react";
import { CheckCircle, Warning } from "@phosphor-icons/react";
import { adminApi, type Overview } from "../api.js";
import { day, idrShort, usd } from "../format.js";
import { ListState, PageTitle, useLoad } from "../shared.js";

type Day = Overview["days"][number];
interface Measure {
  title: string;
  value: (day: Day) => number;
  format: (value: number) => string;
}

const count = (value: number) => value.toLocaleString("en-US");
const MEASURES: Measure[] = [
  { title: "Episodes started", value: (d) => d.episodes, format: count },
  { title: "Exports", value: (d) => d.exports, format: count },
  { title: "Failed jobs", value: (d) => d.failed_jobs, format: count },
  { title: "AI spend", value: (d) => Number(d.usd_cost), format: usd },
];

const Bars: React.FC<{ days: Day[]; measure: Measure }> = ({ days, measure }) => {
  const [active, setActive] = useState<number | null>(null);
  const values = days.map(measure.value);
  const top = Math.max(...values, 0);
  const total = values.reduce((sum, v) => sum + v, 0);
  return (
    <figure>
      <figcaption className="mb-4 flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-bold">{measure.title}</span>
        <span className="mb-mono text-sm text-ink-secondary" aria-live="polite">
          {active === null
            ? `${measure.format(total)} in 14 days`
            : `${day(days[active].day)}: ${measure.format(values[active])}`}
        </span>
      </figcaption>
      <div className="con-bars" onPointerLeave={() => setActive(null)}>
        {days.map((d, i) => (
          <button
            key={d.day}
            type="button"
            tabIndex={i === (active ?? days.length - 1) ? 0 : -1}
            aria-label={`${day(d.day)}: ${measure.format(values[i])}`}
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              const next = step ? e.currentTarget.parentElement?.children[i + step] : undefined;
              if (next instanceof HTMLElement) next.focus();
            }}
          >
            <i style={{ height: values[i] ? `${Math.max(3, (values[i] / top) * 100)}%` : 0 }} />
          </button>
        ))}
      </div>
      <div
        className="mb-mono mt-2 flex justify-between text-xs text-ink-secondary"
        aria-hidden="true"
      >
        <span>{day(days[0].day)}</span>
        <span>Today</span>
      </div>
    </figure>
  );
};

const PAGE_LINKS: Record<string, string> = {
  "/jobs/queued": "See the waiting jobs",
  "/jobs/failed": "See the failed jobs",
  "/payments/review": "Look at them",
  "/payouts": "Send it",
  "/services": "See the services",
  "/workspaces": "See the workspaces",
  "/refused": "Read them",
};

const GOALS = { creators: 10, videos: 30, returning: 50 };

export const OverviewPage: React.FC<{ onOpen: (path: string) => void }> = ({ onOpen }) => {
  const { data, error, reload } = useLoad(adminApi.overview, "overview", 30_000);
  if (!data) {
    return (
      <>
        <PageTitle title="Overview" />
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  const { totals, days } = data;
  const issues = data.problems;
  const creators = totals.organizations;
  const returning = totals.previously_active_organizations
    ? Math.round((totals.returning_organizations / totals.previously_active_organizations) * 100)
    : null;

  return (
    <>
      <PageTitle title="Overview" />
      {error ? <ListState loading={false} error={error} empty={false} onRetry={reload} /> : null}

      <section aria-label="Needs attention" className="mb-12">
        {issues.length === 0 ? (
          <p className="flex items-center gap-2.5 text-[17px]">
            <CheckCircle size={22} weight="fill" className="shrink-0 text-ok" aria-hidden="true" />
            Nothing needs you right now.
          </p>
        ) : (
          <ul className="grid gap-2">
            {issues.map((issue) => (
              <li key={issue.message} className="flex items-start gap-2.5 text-[17px]">
                <Warning
                  size={22}
                  weight="fill"
                  className="mt-0.5 shrink-0 text-warn"
                  aria-hidden="true"
                />
                <span>
                  {issue.message}
                  {issue.page ? (
                    <button
                      type="button"
                      className="mb-text-btn ml-3 text-[15px]"
                      onClick={() => onOpen(issue.page!)}
                    >
                      {PAGE_LINKS[issue.page] ?? "Open"}
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="now" className="mb-14">
        <h2 id="now" className="sr-only">
          Now
        </h2>
        <dl className="con-figures">
          <div>
            <dt>Running now</dt>
            <dd>
              {totals.running_jobs}
              <small>{totals.queued_jobs} waiting</small>
            </dd>
          </div>
          <div>
            <dt>Active this week</dt>
            <dd>
              {totals.active_organizations}
              <small>of {creators} workspaces</small>
            </dd>
          </div>
          <div>
            <dt>AI spend today</dt>
            <dd>
              {usd(totals.usd_cost_today)}
              <small>all workspaces</small>
            </dd>
          </div>
          <div>
            <dt>On our accounts</dt>
            <dd>
              {usd(totals.managed_usd_cost_month)}
              <small>this month</small>
            </dd>
          </div>
          <div>
            <dt>Paid by customers</dt>
            <dd>
              {idrShort(totals.revenue_idr_month)}
              <small>this month</small>
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="days" className="mb-14">
        <h2 id="days" className="mb-6 font-display text-2xl font-extrabold tracking-[-0.03em]">
          Last 14 days
        </h2>
        <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
          {MEASURES.map((measure) => (
            <Bars key={measure.title} days={days} measure={measure} />
          ))}
        </div>
        <details className="mt-8">
          <summary className="mb-text-btn w-fit py-1.5">Show as a table</summary>
          <div className="con-scroll mt-2">
            <table className="mb-table">
              <thead>
                <tr>
                  <th>Day</th>
                  {MEASURES.map((m) => (
                    <th key={m.title}>{m.title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...days].reverse().map((d) => (
                  <tr key={d.day}>
                    <td>{day(d.day)}</td>
                    {MEASURES.map((m) => (
                      <td key={m.title} className="mb-mono text-sm">
                        {m.format(m.value(d))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section aria-labelledby="beta">
        <h2 id="beta" className="font-display text-2xl font-extrabold tracking-[-0.03em]">
          Private beta
        </h2>
        <p className="mt-2 mb-6 max-w-[60ch] text-[15px] text-ink-secondary">
          The launch waits for all three.
        </p>
        <dl className="grid max-w-[640px] gap-6">
          {[
            { label: "Creators", value: creators, goal: GOALS.creators, unit: "" },
            {
              label: "Published videos",
              value: totals.published_videos,
              goal: GOALS.videos,
              unit: "",
            },
            { label: "Came back this week", value: returning, goal: GOALS.returning, unit: "%" },
          ].map(({ label, value, goal, unit }) => (
            <div key={label}>
              <div className="mb-2 flex justify-between text-[15px]">
                <dt className="font-semibold">{label}</dt>
                <dd className="mb-mono text-sm text-ink-secondary">
                  {value === null ? "no data yet" : `${value}${unit}`} / {goal}
                  {unit}
                </dd>
              </div>
              <div className="mb-meter" aria-hidden="true">
                <i style={{ width: `${Math.min(100, ((value ?? 0) / goal) * 100)}%` }} />
              </div>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
};
