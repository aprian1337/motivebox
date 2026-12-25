import React from "react";
import { formatCredits, type Purchase, type ShopResponse } from "../../lib/api.js";
import {
  formatIdr,
  formatMoney,
  formatUsd,
  priceBefore,
  type Currency,
  type Money,
} from "../../lib/currency.js";
import { numberLocale, t } from "../../lib/i18n.js";

type Rules = ShopResponse["top_up"];

/** Amounts to start from, in rupiah and in cents. */
const QUICK: Record<Currency, number[]> = {
  IDR: [50_000, 100_000, 250_000, 500_000],
  USD: [500, 1000, 2500, 5000],
};
export const FIRST_AMOUNT: Record<Currency, number> = {
  IDR: 100_000,
  USD: 1000,
};

export interface TopUpQuote {
  purchase: Purchase;
  name: string;
  detail: string;
  credits: number;
  /** What is paid, and what it would be without an offer. */
  amount: Money;
  list: Money;
}

const limits = (rules: Rules, currency: Currency) =>
  currency === "USD"
    ? { min: rules.min_usd_cents, max: rules.max_usd_cents }
    : { min: rules.min_idr, max: rules.max_idr };

/** The credits for an amount, the way the server counts them. Nothing when it cannot be bought. */
export function quoteTopUp(rules: Rules, currency: Currency, amount: number): TopUpQuote | null {
  const { min, max } = limits(rules, currency);
  if (amount < min || amount > max) return null;
  const usd = currency === "USD";
  const steps = usd ? rules.steps_usd : rules.steps_idr;
  const { rate } = [...steps].reverse().find((step) => amount >= step.from) ?? steps[0];
  const credits = Math.floor(usd ? (amount * rate) / 100 : amount / rate);
  const promo = Math.floor((credits * rules.bonus_percent) / 100);
  const share = 100 - rules.discount_percent;
  const pays = !rules.discount_percent
    ? amount
    : usd
      ? Math.ceil((amount * share) / 100)
      : Math.ceil((amount * share) / 10_000) * 100;
  return {
    purchase: { kind: "top_up", amount },
    name: t("Credit top-up"),
    detail: promo
      ? t("{credits} and {count} promo credits", {
          credits: formatCredits(credits),
          count: promo.toLocaleString(numberLocale()),
        })
      : formatCredits(credits),
    credits: credits + promo,
    amount: { idr: pays, usdCents: pays },
    list: { idr: amount, usdCents: amount },
  };
}

/** How many videos of one length credits make, with camera footage and edited by the AI. */
export function videosFrom(credits: number, size: ShopResponse["episode_sizes"][number]): string {
  const footage = Math.floor(credits / size.footage_credits);
  const film = Math.floor(credits / size.film_credits);
  if (footage === 0) return t("Part of one video");
  const count = (n: number) => n.toLocaleString(numberLocale());
  if (film === 0) return t("About {count} videos with footage", { count: count(footage) });
  return t("About {footage} videos with footage, or {film} edited by AI", {
    footage: count(footage),
    film: count(film),
  });
}

/** Any amount, with the credits it brings. */
export const TopUpField: React.FC<{
  rules: Rules;
  currency: Currency;
  amount: number;
  /** To say how many videos it makes. */
  size?: ShopResponse["episode_sizes"][number];
  onChange: (amount: number) => void;
}> = ({ rules, currency, amount, size, onChange }) => {
  const usd = currency === "USD";
  const unit = usd ? 100 : 1;
  const { min, max } = limits(rules, currency);
  const quote = quoteTopUp(rules, currency, amount);
  const before = quote ? priceBefore(currency, quote.amount, quote.list) : null;
  const shown = (value: number) => (usd ? formatUsd(value) : formatIdr(value));
  return (
    <div className="mb-topup">
      <label className="mb-label" htmlFor="top-up-amount">
        {t("Amount")}
      </label>
      <div className="mb-topup-amount">
        <span aria-hidden="true">{usd ? "$" : "Rp"}</span>
        <input
          id="top-up-amount"
          inputMode="numeric"
          autoComplete="off"
          aria-describedby="top-up-result"
          aria-invalid={!quote}
          value={amount ? (amount / unit).toLocaleString(usd ? "en-US" : "id-ID") : ""}
          onChange={(e) =>
            onChange(Number(e.target.value.replace(/\D/g, "").slice(0, usd ? 4 : 9)) * unit)
          }
        />
      </div>
      <div role="group" aria-label={t("Common amounts")} className="mt-3 flex flex-wrap gap-2">
        {QUICK[currency].map((value) => (
          <button
            key={value}
            type="button"
            className="mb-btn"
            aria-pressed={value === amount}
            onClick={() => onChange(value)}
          >
            {shown(value)}
          </button>
        ))}
      </div>
      <div id="top-up-result" aria-live="polite" className="mt-5 min-h-[76px]">
        {quote ? (
          <>
            <p className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em]">
              {quote.detail}
            </p>
            <p className="mt-1 text-[15px] text-ink-secondary">
              {before
                ? t("You pay {price} instead of {before}.", {
                    price: formatMoney(currency, quote.amount),
                    before,
                  })
                : size
                  ? t("{videos}, {minutes} min each", {
                      videos: videosFrom(quote.credits, size),
                      minutes: size.minutes,
                    })
                  : t("They last 12 months.")}
            </p>
          </>
        ) : (
          <p className="text-[15px] text-ink-secondary">
            {t("Enter {min} to {max}.", { min: shown(min), max: shown(max) })}
          </p>
        )}
      </div>
    </div>
  );
};
