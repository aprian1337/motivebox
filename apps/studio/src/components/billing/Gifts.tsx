import React, { useState } from "react";
import { Gift as GiftIcon, Percent, X } from "@phosphor-icons/react";
import { formatCredits, studioApi, type BillingResponse, type Offer } from "../../lib/api.js";
import { t, tx } from "../../lib/i18n.js";
import type { Studio } from "../../lib/useStudio.js";
import { useSubmit } from "../../lib/useSubmit.js";
import { FormError } from "../AccountLayout.js";
import { shortDate } from "../PublishForm.js";
import { Raka } from "../Raka.js";

export const PLANS = {
  own_key: t("Own key plan"),
  editor: t("Editor plan"),
  pro: t("Pro plan"),
  studio: t("Studio plan"),
};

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
        pass: PLANS[reward.plan],
      });
    case "pack_bonus":
      return reward.every_purchase
        ? t("{percent}% more credits with every top-up.", {
            percent: reward.percent,
          })
        : t("{percent}% more credits with your next top-up.", {
            percent: reward.percent,
          });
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
      ? t("{name} is on", { name: PLANS[reward.plan] })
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
                ? t("Everything in the plan works right away.")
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

const KEY = "motivebox-closed-offers";

const read = (store: Storage): string[] => {
  try {
    return store.getItem(KEY)?.split(" ") ?? [];
  } catch {
    return [];
  }
};

/** An offer that was closed stays away. A gift comes back with the next visit, it is theirs. */
function useClosed(): [(offer: Offer) => boolean, (offers: Offer[]) => void] {
  const [closed, setClosed] = useState(() => [sessionStorage, localStorage].flatMap(read));
  const close = (offers: Offer[]) => {
    for (const { id, is_gift } of offers) {
      const store = is_gift ? sessionStorage : localStorage;
      // The oldest ones are long over.
      const ids = [...read(store), id].slice(-50);
      try {
        store.setItem(KEY, ids.join(" "));
      } catch {
        // Without storage it stays closed until the page loads again.
      }
    }
    setClosed((prev) => [...prev, ...offers.map(({ id }) => id)]);
  };
  return [({ id }) => closed.includes(id), close];
}

const Strip: React.FC<{
  title: string;
  text: string;
  error?: string | null;
  done?: boolean;
  /** Not in dialogs, where it would push the text together. */
  host?: boolean;
  onClose?: () => void;
  children?: React.ReactNode;
}> = ({ title, text, error, done = false, host = false, onClose, children }) => (
  <section
    aria-label={t("Gifts and offers")}
    className={`relative mb-8 flex overflow-hidden rounded-lg text-night transition-colors duration-500 ${
      done ? "bg-film-green" : "bg-film-yellow"
    }`}
  >
    {host ? (
      <div className="relative w-[132px] shrink-0 max-md:hidden" aria-hidden="true">
        <div className="absolute inset-x-0 -top-[44px] h-[190px]">
          <Raka expression={done ? "explaining" : "surprised"} />
        </div>
      </div>
    ) : null}
    <div
      aria-live="polite"
      className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-3 py-5 pl-5 ${
        onClose ? "pr-14 md:pr-16" : "pr-5"
      } ${host ? "md:pl-2" : ""}`}
    >
      <div className="min-w-0 flex-[1_1_260px]">
        <h2 className="text-[19px] leading-snug font-extrabold tracking-[-0.02em]">{title}</h2>
        <p className="mt-0.5 text-[15px] leading-relaxed">{text}</p>
        {error ? (
          <p role="alert" className="mt-1 text-[15px] font-semibold">
            {error}
          </p>
        ) : null}
      </div>
      {children}
    </div>
    {onClose ? (
      <button
        type="button"
        className="mb-icon-btn !absolute top-2 right-2 !text-night md:top-1/2 md:right-3 md:-translate-y-1/2 hover:!bg-night/10"
        aria-label={t("Close")}
        onClick={onClose}
      >
        <X size={18} aria-hidden="true" />
      </button>
    ) : null}
  </section>
);

const STRIP_BUTTON = "mb-btn !bg-white !text-night";

/** Opens a gift where people are. In a dialog it is the way on without paying. */
export const GiftStrip: React.FC<{
  gift: Offer;
  isOpen: boolean;
  canOpen: boolean;
  host?: boolean;
  onOpened: (gift: Offer) => void;
  onClose?: () => void;
}> = ({ gift, isOpen, canOpen, host, onOpened, onClose }) => {
  const form = useSubmit(
    () => studioApi.openGift(gift.id),
    () => onOpened(gift)
  );
  if (isOpen) {
    return (
      <Strip
        done
        host={host}
        title={opened(gift)}
        text={
          gift.reward.kind === "credits"
            ? t("They are used before the credits you bought, so nothing is wasted.")
            : t("Everything in the plan works right away.")
        }
        onClose={onClose}
      />
    );
  }
  const day = shortDate(gift.ends_at);
  return (
    <Strip
      host={host}
      title={t("There is a gift for you: {headline}", {
        headline: gift.headline,
      })}
      text={`${offerWords(gift)} ${
        canOpen
          ? t("It waits until {day}.", { day })
          : t("An owner or admin can open it until {day}.", { day })
      }`}
      error={form.error}
      onClose={onClose}
    >
      {canOpen ? (
        <form onSubmit={form.onSubmit}>
          <button type="submit" className={STRIP_BUTTON} disabled={form.busy}>
            {form.busy ? t("Opening...") : t("Open the gift")}
          </button>
        </form>
      ) : null}
    </Strip>
  );
};

/** The first thing on every page while a gift or an offer waits. */
export const PromoBanner: React.FC<{
  studio: Studio;
  onOpenBilling: () => void;
}> = ({ studio, onOpenBilling }) => {
  const { billing, canBuy, account } = studio;
  const [openedGift, setOpenedGift] = useState<Offer | null>(null);
  const [isClosed, close] = useClosed();
  const offers = (billing?.offers ?? []).filter((offer) => !isClosed(offer));
  const gift = openedGift ?? offers.find((offer) => offer.is_gift);
  if (gift) {
    return (
      <GiftStrip
        // Each gift starts closed, without the error of the one before.
        key={gift.id}
        host
        gift={gift}
        isOpen={gift === openedGift}
        canOpen={canBuy}
        onOpened={(it) => {
          setOpenedGift(it);
          void studio.reloadBilling().catch(() => undefined);
        }}
        onClose={() => {
          close([gift]);
          setOpenedGift(null);
        }}
      />
    );
  }
  const other = account?.workspaces.find(
    (w) => account.gifts_in.includes(w.id) && w.id !== account.workspace?.id
  );
  if (other) {
    return (
      <Strip
        host
        title={t("A gift waits in {name}", { name: other.name })}
        text={t("Go to that workspace to open it.")}
      >
        <button
          type="button"
          className={STRIP_BUTTON}
          onClick={() => {
            // A full load leaves nothing of this workspace in memory.
            void studioApi.switchWorkspace(other.id).then(() => window.location.assign("/studio"));
          }}
        >
          {t("Go to {name}", { name: other.name })}
        </button>
      </Strip>
    );
  }
  const offer = canBuy ? offers[0] : undefined;
  if (!offer) return null;
  return (
    <Strip
      host
      title={offer.headline}
      text={`${offerWords(offer)} ${t("Until {day}", { day: shortDate(offer.ends_at) })}.`}
      onClose={() => close(offers)}
    >
      <button type="button" className={STRIP_BUTTON} onClick={onOpenBilling}>
        {t("See prices")}
      </button>
    </Strip>
  );
};

/** Beside "Credits" in the menu, also after the banner was closed. */
export const PromoMark: React.FC<{ offers: Offer[] }> = ({ offers }) => {
  if (!offers.length) return null;
  const isGift = offers.some((offer) => offer.is_gift);
  const Icon = isGift ? GiftIcon : Percent;
  return (
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-film-yellow text-night">
      <Icon size={14} weight="bold" aria-hidden="true" />
      <span className="sr-only">{isGift ? t("A gift waits") : t("An offer is on")}</span>
    </span>
  );
};

/** What is left of this month and of each gift, beside what was bought. The first line is spent first. */
export const Lots: React.FC<{ billing: BillingResponse }> = ({ billing }) => {
  const { wallet } = billing;
  if (!wallet.promo.length) return null;
  const rows = [
    ...wallet.promo.map((lot) => ({
      key: `${lot.plan ?? lot.name}${lot.expires_at}`,
      name: !lot.plan
        ? lot.name
        : lot.plan in PLANS
          ? PLANS[lot.plan as keyof typeof PLANS]
          : t("Free plan"),
      kind: lot.plan ? t("This month") : t("Promo credits"),
      credits: lot.credits,
      until: lot.expires_at as string | null | undefined,
    })),
    ...(wallet.bought > 0
      ? [
          {
            key: "bought",
            name: t("Regular credits"),
            kind: t("Every purchase makes them last a year longer"),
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
