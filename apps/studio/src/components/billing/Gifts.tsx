import React, { useState } from "react";
import { formatCredits, studioApi, type BillingResponse, type Offer } from "../../lib/api.js";
import { t, tx } from "../../lib/i18n.js";
import { useSubmit } from "../../lib/useSubmit.js";
import { FormError } from "../AccountLayout.js";
import { shortDate } from "../PublishForm.js";
import { Raka } from "../Raka.js";

const PASSES = { editor: t("Editor Pass"), pro: t("Pro Pass"), studio: t("Studio Pass") };

/** What is in it, in one or two sentences. */
export function offerWords({ reward }: Offer): string {
  switch (reward.kind) {
    case "credits":
      return t("{credits}, good for {days} days from the moment you open it.", {
        credits: formatCredits(reward.credits),
        days: reward.valid_days,
      });
    case "pass_days":
      return t("{days} days of {pass}, from the moment you open it.", {
        days: reward.days,
        pass: PASSES[reward.plan],
      });
    case "pack_bonus":
      return reward.every_purchase
        ? t("{percent}% more credits with every pack.", { percent: reward.percent })
        : t("{percent}% more credits with your next pack.", { percent: reward.percent });
    case "discount":
      return reward.every_purchase
        ? t("{percent}% off every purchase.", { percent: reward.percent })
        : t("{percent}% off your next purchase.", { percent: reward.percent });
  }
}

const opened = ({ reward }: Offer): string =>
  reward.kind === "credits"
    ? t("{credits} added", { credits: formatCredits(reward.credits) })
    : reward.kind === "pass_days"
      ? t("{name} is on", { name: PASSES[reward.plan] })
      : t("The offer is on");

/** A gift that waits to be opened, and what was in it afterwards. */
export const GiftPanel: React.FC<{
  gift: Offer;
  isOpen: boolean;
  canOpen: boolean;
  onOpened: (gift: Offer) => void;
}> = ({ gift, isOpen, canOpen, onOpened }) => {
  const form = useSubmit(
    () => studioApi.openGift(gift.id),
    () => onOpened(gift)
  );
  return (
    <section
      aria-label={t("Gift")}
      className={`grid overflow-hidden rounded-lg text-night transition-colors duration-500 sm:grid-cols-[minmax(0,1fr)_240px] ${
        isOpen ? "bg-film-green" : "bg-film-yellow"
      }`}
    >
      <div className="p-6 sm:p-8" aria-live="polite">
        <h2 className="font-display text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.02] font-extrabold tracking-[-0.04em]">
          {isOpen ? opened(gift) : gift.headline}
        </h2>
        {isOpen ? (
          <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed">
            {gift.reward.kind === "credits"
              ? t("They are used before the credits you bought, so nothing is wasted.")
              : gift.is_gift
                ? t("Everything in the pass works right away.")
                : offerWords(gift)}
          </p>
        ) : (
          <>
            {gift.message ? (
              <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed whitespace-pre-line">
                {gift.message}
              </p>
            ) : null}
            <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed">{offerWords(gift)}</p>
            {form.error ? (
              <p role="alert" className="mt-4 text-[15px] font-semibold">
                {form.error}
              </p>
            ) : null}
            <form
              onSubmit={form.onSubmit}
              className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2"
            >
              {canOpen ? (
                <button
                  type="submit"
                  className="mb-btn mb-btn-lg !bg-night !text-white"
                  disabled={form.busy}
                >
                  {form.busy ? t("Opening...") : t("Open the gift")}
                </button>
              ) : null}
              <p className="text-sm">
                {canOpen
                  ? t("Until {day}", { day: shortDate(gift.ends_at) })
                  : t("An owner or admin can open it until {day}.", {
                      day: shortDate(gift.ends_at),
                    })}
              </p>
            </form>
          </>
        )}
      </div>
      <div className="relative min-h-[190px] max-sm:order-first" aria-hidden="true">
        <div className="absolute inset-x-0 top-6 bottom-0">
          <Raka expression={isOpen ? "explaining" : "surprised"} />
        </div>
      </div>
    </section>
  );
};

/** What is left of each gift, beside what was bought. The first line is spent first. */
export const Lots: React.FC<{ billing: BillingResponse }> = ({ billing }) => {
  const { wallet, trial } = billing;
  if (!wallet.promo.length) return null;
  const rows = [
    ...wallet.promo.map((lot) => ({
      key: `${lot.name}${lot.expires_at}`,
      name: lot.name,
      kind: t("Promo credits"),
      credits: lot.credits,
      until: lot.expires_at as string | null | undefined,
    })),
    ...(wallet.bought > 0
      ? [
          {
            key: "bought",
            name: trial ? t("Welcome credits") : t("Regular credits"),
            kind: trial ? "" : t("Every purchase makes them last a year longer"),
            credits: wallet.bought,
            until: wallet.expires_at,
          },
        ]
      : []),
  ];
  return (
    <section aria-label={t("What you have")} className="mt-8 max-w-[640px]">
      <p className="mb-2 text-sm text-ink-secondary">{t("Used from top to bottom")}</p>
      <ul>
        {rows.map((row) => (
          <li
            key={row.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-line py-3"
          >
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{row.name}</span>
              {row.kind ? (
                <span className="block text-sm text-ink-secondary">{row.kind}</span>
              ) : null}
            </span>
            <span className="text-right">
              <span className="mb-mono block text-[15px] font-semibold">
                {formatCredits(row.credits)}
              </span>
              {row.until ? (
                <span className="block text-sm text-ink-secondary">
                  {t("until {day}", { day: shortDate(row.until) })}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** A line for each offer that is in the prices below. */
export const LiveOffers: React.FC<{ offers: Offer[] }> = ({ offers }) =>
  offers.length ? (
    <div className="mb-6">
      <ul className="grid gap-2">
        {offers.map((offer) => (
          <li key={offer.id} className="rounded-md bg-film-yellow px-5 py-4 text-[15px] text-night">
            {tx("{headline} {words} Until {day}.", {
              headline: <strong className="block text-[17px]">{offer.headline}</strong>,
              words: [offer.message, offerWords(offer)].filter(Boolean).join(" "),
              day: shortDate(offer.ends_at),
            })}
          </li>
        ))}
      </ul>
      {offers.length > 1 ? (
        <p className="mt-3 text-sm text-ink-secondary">
          {t("One offer counts for each purchase. The prices show the best one.")}
        </p>
      ) : null}
    </div>
  ) : null;

/** Hidden behind a question, because most people have no code. */
export const CodeField: React.FC<{ onUsed: (offer: Offer) => void }> = ({ onUsed }) => {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const form = useSubmit(
    async () => onUsed(await studioApi.enterCode(code)),
    () => {
      setOpen(false);
      setCode("");
    }
  );
  if (!open) {
    return (
      <button type="button" className="mb-text-btn mt-5" onClick={() => setOpen(true)}>
        {t("I have a promo code")}
      </button>
    );
  }
  return (
    <form onSubmit={form.onSubmit} className="mt-5 max-w-[420px]">
      <label className="mb-label" htmlFor="promo-code">
        {t("Promo code")}
      </label>
      <div className="flex gap-2">
        <input
          id="promo-code"
          className="mb-input mb-mono uppercase"
          autoFocus
          required
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button type="submit" className="mb-btn" disabled={form.busy}>
          {form.busy ? t("Checking...") : t("Use it")}
        </button>
      </div>
      <div className="mt-3">
        <FormError error={form.error} />
      </div>
    </form>
  );
};
