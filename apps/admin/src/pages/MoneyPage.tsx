import React from "react";
import { PLANS } from "../promotions.js";
import { adminApi } from "../api.js";
import { idr, idrShort, usd } from "../format.js";
import { ListState, PageTitle, useLoad } from "../shared.js";

const TIERS: Record<string, string> = {
  ...PLANS,
  credits: "Top-ups only",
  free: "Free plan",
  invited: "Invited, on us",
};
const MONTH = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});
/** The plan's exit criterion for launch. */
const TARGET = 65;

const Margin: React.FC<{ percent: number | null }> = ({ percent }) =>
  percent === null ? (
    <span className="text-ink-secondary">No data</span>
  ) : (
    <span className={percent < TARGET ? "text-warn" : "text-ok"}>{Math.round(percent)}%</span>
  );

const Table: React.FC<{ head: string[]; rows: React.ReactNode[][]; keys: string[] }> = ({
  head,
  rows,
  keys,
}) => (
  <div className="con-scroll">
    <table className="mb-table">
      <thead>
        <tr>
          {head.map((title, i) => (
            <th key={title} className={i ? "text-right" : ""}>
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, row) => (
          <tr key={keys[row]}>
            {cells.map((cell, i) => (
              <td key={head[i]} className={i ? "mb-mono text-right text-sm" : "font-semibold"}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const MoneyPage: React.FC<{ onOpenWorkspace: (id: string) => void }> = ({
  onOpenWorkspace,
}) => {
  const { data, error, reload } = useLoad(adminApi.money, "money");
  if (!data) {
    return (
      <>
        <PageTitle title="Money" />
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  type Row = {
    revenue_idr: number;
    fees_idr: number;
    ai_cost_idr: number;
    affiliates_idr?: number;
  };
  const left = (row: Row) =>
    row.revenue_idr - row.fees_idr - row.ai_cost_idr - (row.affiliates_idr ?? 0);
  const margin = (row: Row) => (row.revenue_idr ? (left(row) / row.revenue_idr) * 100 : null);
  const now = data.months[data.months.length - 1];
  const thisMonth = margin(now);
  const heading = "font-display text-2xl font-extrabold tracking-[-0.03em]";
  const note = "mt-2 mb-4 max-w-[64ch] text-[15px] text-ink-secondary";
  const prices = [...data.plans, ...data.top_ups];
  return (
    <>
      <PageTitle title="Money" />
      <dl className="con-figures mb-14">
        <div>
          <dt>Paid this month</dt>
          <dd>
            {idrShort(now.revenue_idr)}
            <small>
              {idr(now.revenue_idr)} in {now.payments} payments
            </small>
          </dd>
        </div>
        <div>
          <dt>Gross margin</dt>
          <dd>
            {thisMonth === null ? "No sales" : `${Math.round(thisMonth)}%`}
            <small>target {TARGET}%</small>
          </dd>
        </div>
        <div>
          <dt>Plans, every month</dt>
          <dd>
            {idrShort(data.passes.monthly_idr)}
            <small>
              {data.passes.paid} plans, {data.passes.started} new and {data.passes.ended} ended in
              30 days
            </small>
          </dd>
        </div>
        <div>
          <dt>Paying workspaces</dt>
          <dd>
            {data.paying_workspaces}
            <small>in 30 days, launch goal 25</small>
          </dd>
        </div>
        <div>
          <dt>Credits not used yet</dt>
          <dd>
            {data.outstanding_credits.toLocaleString("en-US")}
            <small>
              {data.credit_cost_idr == null
                ? "paid for already"
                : `about ${idr(data.outstanding_credits * data.credit_cost_idr)} of AI to deliver`}
            </small>
          </dd>
        </div>
      </dl>

      <section className="mb-14">
        <h2 className={heading}>By month</h2>
        <p className={note}>
          AI includes free and invited workspaces, at {idr(data.idr_per_usd)} to the dollar. Payment
          fees are estimated from the price lists of Midtrans and Dodo. Dollars count at Rp 18.500.
        </p>
        <Table
          head={["Month", "Paid", "Fees", "AI", "Affiliates", "Left", "Margin"]}
          keys={data.months.map((m) => m.month)}
          rows={[...data.months]
            .reverse()
            .map((m) => [
              MONTH.format(new Date(m.month)),
              idr(m.revenue_idr),
              idr(m.fees_idr),
              idr(m.ai_cost_idr),
              idr(m.affiliates_idr),
              idr(left(m)),
              <Margin percent={margin(m)} />,
            ])}
        />
      </section>

      {data.costly.length ? (
        <section className="mb-14">
          <h2 className={heading}>Cost more than they paid</h2>
          <p className={note}>Paying workspaces, since they started. AI only, without fees.</p>
          <Table
            head={["Workspace", "Paid", "AI", "Loss"]}
            keys={data.costly.map((w) => w.organization_id)}
            rows={data.costly.map((w) => [
              <button
                type="button"
                className="mb-text-btn"
                onClick={() => onOpenWorkspace(w.organization_id)}
              >
                {w.name}
              </button>,
              idr(w.revenue_idr),
              idr(w.ai_cost_idr),
              <span className="text-err">{idr(w.ai_cost_idr - w.revenue_idr)}</span>,
            ])}
          />
        </section>
      ) : null}

      <section className="mb-14">
        <h2 className={heading}>By plan, last 30 days</h2>
        <p className={note}>Where each workspace is today, with everything it paid and used.</p>
        <Table
          head={["Plan", "Workspaces", "Paid", "AI", "Margin"]}
          keys={data.tiers.map((t) => t.tier)}
          rows={data.tiers.map((t) => [
            TIERS[t.tier] ?? t.tier,
            t.workspaces,
            idr(t.revenue_idr),
            idr(t.ai_cost_idr),
            <Margin percent={margin(t)} />,
          ])}
        />
      </section>

      <section>
        <h2 className={heading}>Prices</h2>
        <p className={note}>
          {data.credit_cost_idr == null
            ? "Margins appear once customers have used 100 credits in a month."
            : `A used credit cost us ${idr(data.credit_cost_idr)} in the last 30 days. The margin is what remains if every credit is used at that cost.`}
          {data.usd_per_episode == null
            ? ""
            : ` An exported episode took ${usd(data.usd_per_episode)} of AI.`}
        </p>
        <Table
          head={["Sold as", "Price", "Credits", "Sold in 30 days", "Margin"]}
          keys={prices.map((p) => `${p.name}${p.price_idr}`)}
          rows={prices.map((p) => [
            p.name,
            idr(p.price_idr),
            p.credits.toLocaleString("en-US"),
            p.sold,
            <Margin percent={p.margin_percent ?? null} />,
          ])}
        />
      </section>
    </>
  );
};
