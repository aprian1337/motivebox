import React, { useRef, useState } from "react";
import { PLANS } from "../promotions.js";
import { Gift } from "@phosphor-icons/react";
import { Modal } from "@motivebox/ui";
import { adminApi, type OrganizationBilling } from "../api.js";
import { count, date, idrShort, when } from "../format.js";
import { FormError, ListState, useLoad, useSubmit } from "../shared.js";
import { PaymentTable } from "./PaymentsPage.js";
import { GIFT_STATUSES } from "../promotions.js";

const STATES = { active: "Active", grace: "Grace period", ended: "Ended" };
const KINDS: Record<string, string> = {
  trial: "Trial",
  purchase: "Bought",
  reserve: "Used",
  spend: "Used",
  refund_failure: "Returned",
  refund: "Returned",
  adjustment: "Adjusted",
  expiry: "Expired",
  affiliate: "Affiliate earnings",
  promo: "Promo credits",
  promo_expiry: "Promo credits ended",
  plan: "Credits of the month",
  plan_expiry: "Credits of the month ended",
};

const Reason: React.FC<{ value: string; onChange: (value: string) => void }> = ({
  value,
  onChange,
}) => (
  <div className="mb-field">
    <label className="mb-label" htmlFor="reason">
      Reason
      <span>Goes in the audit log</span>
    </label>
    <textarea
      id="reason"
      className="mb-textarea"
      required
      maxLength={500}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

const CreditsForm: React.FC<{
  id: string;
  balance: number;
  onDone: (next: OrganizationBilling) => void;
}> = ({ id, balance, onDone }) => {
  const [credits, setCredits] = useState("");
  const [reason, setReason] = useState("");
  // The same request sent twice counts once.
  const requestId = useRef(crypto.randomUUID());
  const amount = Number(credits) || 0;
  const form = useSubmit(async () =>
    onDone(
      await adminApi.adjustCredits(id, { request_id: requestId.current, credits: amount, reason })
    )
  );
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="credits">
          Credits
          <span>With a minus to take them away</span>
        </label>
        <input
          id="credits"
          type="number"
          className="mb-input mb-mono"
          required
          step={1}
          min={-Math.min(balance, 10_000)}
          max={10_000}
          value={credits}
          onChange={(e) => setCredits(e.target.value)}
        />
        <p className="mt-2 text-sm text-ink-secondary">
          {balance.toLocaleString("en-US")} now, {(balance + amount).toLocaleString("en-US")} after.
        </p>
      </div>
      <Reason value={reason} onChange={setReason} />
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy || !amount}>
        {form.busy ? "Saving..." : amount < 0 ? "Take credits away" : "Add credits"}
      </button>
    </form>
  );
};

const PassForm: React.FC<{
  id: string;
  pass: OrganizationBilling["pass"];
  onDone: (next: OrganizationBilling) => void;
}> = ({ id, pass, onDone }) => {
  const inAMonth = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const [plan, setPlan] = useState<keyof typeof PLANS>(pass?.plan ?? "editor");
  const [endsOn, setEndsOn] = useState((pass?.ends_at ?? inAMonth).slice(0, 10));
  const [reason, setReason] = useState("");
  const form = useSubmit(async () =>
    onDone(
      // The end of that day in Jakarta.
      await adminApi.setPass(id, {
        plan,
        ends_at: new Date(`${endsOn}T23:59:59+07:00`).toISOString(),
        reason,
      })
    )
  );
  return (
    <form onSubmit={form.onSubmit}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <div className="mb-field">
          <label className="mb-label" htmlFor="pass-plan">
            Plan
          </label>
          <select
            id="pass-plan"
            className="mb-select"
            value={plan}
            onChange={(e) => setPlan(e.target.value as keyof typeof PLANS)}
          >
            {Object.entries(PLANS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="mb-field">
          <label className="mb-label" htmlFor="pass-end">
            Runs through
          </label>
          <input
            id="pass-end"
            type="date"
            className="mb-input"
            required
            value={endsOn}
            onChange={(e) => setEndsOn(e.target.value)}
          />
        </div>
      </div>
      <Reason value={reason} onChange={setReason} />
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy}>
        {form.busy ? "Saving..." : "Save plan"}
      </button>
    </form>
  );
};

/** Credits, pass and payments of one workspace. */
export const BillingSection: React.FC<{
  id: string;
  role: string;
  canGetGifts: boolean;
  onOpenPromotion: (path: string) => void;
}> = ({ id, role, canGetGifts, onOpenPromotion }) => {
  const { data, setData, error, reload } = useLoad(() => adminApi.organizationBilling(id), id);
  const [open, setOpen] = useState<"credits" | "pass" | null>(null);
  const finance = role === "super_admin" || role === "finance";
  const heading = "font-display text-2xl font-extrabold tracking-[-0.03em]";
  if (!data) return <ListState loading error={error} empty={false} onRetry={reload} />;
  const { wallet, pass, entries, payments, gifts } = data;
  const done = (next: OrganizationBilling) => {
    setData(next);
    setOpen(null);
  };
  return (
    <>
      <section className="mb-14">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className={heading}>Money</h2>
          {finance ? (
            <div className="flex flex-wrap gap-2">
              {canGetGifts ? (
                <button
                  type="button"
                  className="mb-btn"
                  onClick={() => onOpenPromotion(`new?for=${id}`)}
                >
                  <Gift size={18} aria-hidden="true" />
                  Give a gift
                </button>
              ) : null}
              <button type="button" className="mb-btn" onClick={() => setOpen("credits")}>
                Adjust credits
              </button>
              <button type="button" className="mb-btn" onClick={() => setOpen("pass")}>
                {pass ? "Change plan" : "Give a plan"}
              </button>
            </div>
          ) : null}
        </div>
        <dl className="con-figures">
          <div>
            <dt>Regular credits</dt>
            <dd>
              {count(wallet.balance)}
              <small>
                {wallet.reserved ? `${wallet.reserved} held by running jobs, ` : ""}
                {wallet.expires_at ? `until ${date(wallet.expires_at)}` : "none bought"}
              </small>
            </dd>
          </div>
          <div>
            <dt>Monthly and promo credits</dt>
            <dd>
              {count(wallet.promo)}
              <small>used first, a month's part comes with its first visit</small>
            </dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd>
              {pass ? PLANS[pass.plan].replace(" plan", "") : "Free"}
              {pass ? (
                <small>
                  {STATES[pass.state]}, {pass.state === "active" ? "until" : "ended"}{" "}
                  {date(pass.ends_at)}
                </small>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>First paid</dt>
            <dd>{wallet.first_paid_at ? date(wallet.first_paid_at) : "Not yet"}</dd>
          </div>
          <div>
            <dt>Paid in total</dt>
            <dd>
              {idrShort(
                payments
                  .filter((p) => p.status === "paid")
                  .reduce((sum, p) => sum + p.amount_idr, 0)
              )}
            </dd>
          </div>
        </dl>
      </section>

      {payments.length ? (
        <section className="mb-14">
          <h2 className={`mb-3 ${heading}`}>Payments</h2>
          <PaymentTable payments={payments} role={role} showWorkspace={false} onChanged={reload} />
        </section>
      ) : null}

      {gifts.length ? (
        <section className="mb-14">
          <h2 className={`mb-3 ${heading}`}>Gifts and offers</h2>
          <div className="con-scroll">
            <table className="mb-table">
              <tbody>
                {gifts.map((gift) => (
                  <tr key={gift.promotion_id}>
                    <td>
                      <button
                        type="button"
                        className="font-semibold hover:underline"
                        onClick={() => onOpenPromotion(gift.promotion_id)}
                      >
                        {gift.name}
                      </button>
                    </td>
                    <td className={GIFT_STATUSES[gift.status]?.tone}>
                      {GIFT_STATUSES[gift.status]?.label}
                    </td>
                    <td className="text-ink-secondary">
                      {gift.credits
                        ? `${count(gift.credits_left)} of ${count(gift.credits)} promo credits left`
                        : gift.status === "waiting"
                          ? `until ${date(gift.ends_at)}`
                          : ""}
                    </td>
                    <td className="text-right text-ink-secondary">{when(gift.given_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {entries.length ? (
        <section className="mb-14">
          <h2 className={`mb-3 ${heading}`}>Credit ledger</h2>
          <div className="con-scroll max-h-[420px] overflow-y-auto">
            <table className="mb-table">
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <span className="font-semibold">{KINDS[entry.kind] ?? entry.kind}</span>
                      <span className="block max-w-[46ch] text-sm whitespace-normal text-ink-secondary">
                        {[
                          entry.kind === entry.item ? "" : entry.item.replaceAll("_", " "),
                          entry.note,
                          entry.actor,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </td>
                    <td className="text-ink-secondary">{when(entry.created_at)}</td>
                    <td
                      className={`mb-mono text-right text-sm font-semibold ${
                        entry.credits > 0 ? "text-ok" : ""
                      }`}
                    >
                      {entry.credits > 0 ? "+" : ""}
                      {entry.credits.toLocaleString("en-US")}
                    </td>
                    <td className="mb-mono text-right text-sm text-ink-secondary">
                      {entry.balance_after.toLocaleString("en-US")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <Modal
        open={open === "credits"}
        onOpenChange={() => setOpen(null)}
        title="Adjust credits"
        description="The wallet changes right away. The entry stays in the ledger for good."
      >
        <CreditsForm id={id} balance={wallet.balance} onDone={done} />
      </Modal>
      <Modal
        open={open === "pass"}
        onOpenChange={() => setOpen(null)}
        title={pass ? "Change the plan" : "Give a plan"}
        description="No money moves. A date in the past ends the plan."
      >
        <PassForm id={id} pass={pass} onDone={done} />
      </Modal>
    </>
  );
};
