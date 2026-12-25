import React, { useCallback, useEffect, useState } from "react";
import { Modal } from "@motivebox/ui";
import { formatCredits, studioApi, type AffiliateResponse } from "../../lib/api.js";
import { formatIdr } from "../../lib/currency.js";
import { t, tx } from "../../lib/i18n.js";
import { useSubmit } from "../../lib/useSubmit.js";
import { FormError } from "../AccountLayout.js";
import { CopyButton } from "../CopyButton.js";
import { shortDate } from "../PublishForm.js";

type Way = "credits" | "bank";

const PayoutForm: React.FC<{
  affiliate: AffiliateResponse;
  onDone: (next: AffiliateResponse) => void;
}> = ({ affiliate, onDone }) => {
  const { available_idr: amount, min_bank_idr: least } = affiliate;
  const [way, setWay] = useState<Way>("credits");
  const [bank, setBank] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const credits = Math.floor(amount / affiliate.idr_per_credit);
  const form = useSubmit(
    () =>
      studioApi
        .requestPayout(
          way === "credits"
            ? { kind: "credits" }
            : { kind: "bank", bank, account_number: number, account_name: name }
        )
        .then(onDone),
    () => undefined
  );
  const ways: { id: Way; title: string; note: string; closed: boolean }[] = [
    {
      id: "credits",
      title: formatCredits(credits),
      note: t("In your wallet right away, good for a year."),
      closed: credits === 0,
    },
    {
      id: "bank",
      title: t("{amount} to a bank or e-wallet", { amount: formatIdr(amount) }),
      note:
        amount < least
          ? t("From {least}.", { least: formatIdr(least) })
          : t("We send it by hand and email you when it is on its way."),
      closed: amount < least,
    },
  ];
  return (
    <form onSubmit={form.onSubmit}>
      <fieldset className="mb-6 grid gap-3">
        <legend className="mb-3 text-[15px] text-ink-secondary">
          {tx("{amount} is ready. How do you want it?", {
            amount: <strong className="text-ink">{formatIdr(amount)}</strong>,
          })}
        </legend>
        {ways.map(({ id, title, note, closed }) => (
          <label
            key={id}
            className={`flex items-start gap-3 rounded-md border px-5 py-4 ${
              way === id ? "border-accent bg-accent-soft" : "border-line-strong"
            } ${closed ? "opacity-60" : "cursor-pointer"}`}
          >
            <input
              type="radio"
              name="way"
              className="mt-1 size-4 shrink-0 accent-accent"
              checked={way === id}
              disabled={closed}
              onChange={() => setWay(id)}
            />
            <span>
              <span className="block text-[15px] font-bold">{title}</span>
              <span className="mt-0.5 block text-sm text-ink-secondary">{note}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {way === "bank" ? (
        <>
          <div className="mb-field">
            <label className="mb-label" htmlFor="payout-bank">
              {t("Bank or e-wallet")}
            </label>
            <input
              id="payout-bank"
              className="mb-input"
              required
              maxLength={60}
              placeholder={t("BCA, Mandiri, GoPay")}
              value={bank}
              onChange={(e) => setBank(e.target.value)}
            />
          </div>
          <div className="mb-field">
            <label className="mb-label" htmlFor="payout-number">
              {t("Account number")}
            </label>
            <input
              id="payout-number"
              className="mb-input mb-mono"
              required
              inputMode="numeric"
              maxLength={26}
              value={number}
              onChange={(e) => setNumber(e.target.value)}
            />
          </div>
          <div className="mb-field">
            <label className="mb-label" htmlFor="payout-name">
              {t("Name on the account")}
            </label>
            <input
              id="payout-name"
              className="mb-input"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </>
      ) : null}
      <FormError error={form.error} />
      <button
        type="submit"
        className="mb-btn mb-btn-primary mb-btn-lg w-full"
        disabled={form.busy || (way === "credits" && credits === 0)}
      >
        {form.busy
          ? t("One moment...")
          : way === "credits"
            ? t("Add the credits")
            : t("Ask for the transfer")}
      </button>
    </form>
  );
};

interface Line {
  key: string;
  at: string;
  title: string;
  note: string;
  amount: number;
  struck?: boolean;
}

function linesOf({ commissions, payouts }: AffiliateResponse): Line[] {
  const earned = commissions.map((c, i): Line => {
    const ready = Date.parse(c.available_at) <= Date.now();
    return {
      key: `c${i}`,
      at: c.created_at,
      title: t("A customer paid"),
      note: c.reversed
        ? t("Refunded, so it does not count")
        : c.paid_out
          ? t("Paid out")
          : ready
            ? t("Ready")
            : t("Ready on {date}", { date: shortDate(c.available_at) }),
      amount: c.amount_idr,
      struck: c.reversed,
    };
  });
  const taken = payouts.map((p): Line => {
    const state =
      p.status === "requested"
        ? t("On its way to you soon")
        : p.status === "refused"
          ? t("Not sent, back in your earnings")
          : p.kind === "credits"
            ? formatCredits(p.credits)
            : t("Sent");
    return {
      key: p.id,
      at: p.created_at,
      title: p.kind === "credits" ? t("Taken as credits") : t("To {bank}", { bank: p.bank ?? "" }),
      note: [state, p.note].filter(Boolean).join(". "),
      amount: -p.amount_idr,
      struck: p.status === "refused",
    };
  });
  return [...earned, ...taken].sort((a, b) => b.at.localeCompare(a.at));
}

/** The link of this workspace and what it earned. For owners and admins. */
export const Affiliate: React.FC<{ onCredits: () => void }> = ({ onCredits }) => {
  const [affiliate, setAffiliate] = useState<AffiliateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAffiliate(await studioApi.getAffiliate());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const lines = affiliate ? linesOf(affiliate) : [];
  const figures: [string, string][] = affiliate
    ? [
        [t("Signed up"), String(affiliate.signed_up)],
        [t("Paying"), String(affiliate.paying)],
        [t("Waiting"), formatIdr(affiliate.waiting_idr)],
        [t("Paid out so far"), formatIdr(affiliate.paid_out_idr)],
      ]
    : [];

  return (
    <section id="affiliate" aria-label={t("Earn with your link")} className="mt-20 scroll-mt-6">
      <h2 className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em]">
        {t("Earn with your link")}
      </h2>
      {error ? (
        <p role="alert" className="mt-4 text-[15px] text-err">
          {error}{" "}
          <button type="button" className="mb-text-btn" onClick={() => void load()}>
            {t("Try again")}
          </button>
        </p>
      ) : !affiliate ? (
        <p role="status" className="mt-4 h-[220px] text-[15px] text-ink-secondary">
          {t("Loading...")}
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-secondary">
            {t(
              "Someone new who signs up through it pays the normal price, and you get {percent}% of everything they pay in their first {months} months.",
              { percent: affiliate.percent, months: affiliate.months }
            )}
          </p>
          <div className="mt-6 flex max-w-[640px] gap-2">
            <input
              readOnly
              aria-label={t("Your link")}
              className="mb-input mb-mono min-w-0 flex-1 text-sm"
              value={affiliate.link}
              onFocus={(e) => e.currentTarget.select()}
            />
            <CopyButton
              text={affiliate.link}
              label={t("Copy your link")}
              className="mb-btn mb-btn-primary shrink-0"
            />
          </div>

          <div className="mt-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-7">
            <div>
              <p className="text-[15px] font-semibold">{t("Ready to take out")}</p>
              <p className="mt-2 font-display text-[44px] leading-none font-extrabold tracking-[-0.04em]">
                {formatIdr(affiliate.available_idr)}
              </p>
              <button
                type="button"
                className="mb-btn mt-5"
                disabled={affiliate.available_idr < affiliate.idr_per_credit}
                onClick={() => setTaking(true)}
              >
                {t("Take it out")}
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-x-10 gap-y-5 sm:flex">
              {figures.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-ink-secondary">{label}</dt>
                  <dd className="mt-1 text-[17px] font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="mt-6 max-w-[70ch] text-sm leading-relaxed text-ink-secondary">
            {t(
              "Earnings wait {days} days, because a payment can still be refunded. When you share the link, say that you earn from it.",
              { days: affiliate.hold_days }
            )}
          </p>

          {lines.length ? (
            <ul className="mt-6">
              {lines.map((line) => (
                <li
                  key={line.key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-line py-4 sm:grid-cols-[minmax(0,1fr)_7rem_8rem]"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold">{line.title}</p>
                    <p className="text-sm text-ink-secondary">
                      {line.note}
                      <span className="sm:hidden">, {shortDate(line.at)}</span>
                    </p>
                  </div>
                  <p className="text-sm text-ink-secondary max-sm:hidden">{shortDate(line.at)}</p>
                  <p
                    className={`mb-mono text-right text-[15px] font-semibold ${
                      line.struck
                        ? "text-ink-secondary line-through"
                        : line.amount > 0
                          ? "text-ok"
                          : ""
                    }`}
                  >
                    {line.amount > 0 ? "+" : "-"}
                    {formatIdr(Math.abs(line.amount))}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}

          <Modal open={taking} onOpenChange={setTaking} title={t("Take out your earnings")}>
            <PayoutForm
              affiliate={affiliate}
              onDone={(next) => {
                setAffiliate(next);
                setTaking(false);
                onCredits();
              }}
            />
          </Modal>
        </>
      )}
    </section>
  );
};
