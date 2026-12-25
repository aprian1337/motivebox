import React, { useCallback, useEffect, useState } from "react";
import { Modal } from "@motivebox/ui";
import { Affiliate } from "../components/billing/Affiliate.js";
import { Checkout, Payment } from "../components/billing/Checkout.js";
import { CurrencyToggle } from "../components/billing/CurrencyToggle.js";
import { CodeField, GiftPanel, LiveOffers, Lots, PLANS } from "../components/billing/Gifts.js";
import { FIRST_AMOUNT, quoteTopUp, TopUpField, videosFrom } from "../components/billing/TopUp.js";
import { shortDate } from "../components/PublishForm.js";
import {
  formatCredits,
  studioApi,
  type BillingResponse,
  type CreditEntry,
  type Offer,
  type OrderResponse,
  type PassOffer,
  type Purchase,
  type ShopResponse,
} from "../lib/api.js";
import {
  formatMoney,
  formatOrder,
  priceBefore,
  sellingIn,
  useCurrency,
  type Currency,
  type Money,
} from "../lib/currency.js";
import type { Studio } from "../lib/useStudio.js";
import { numberLocale, t, tx } from "../lib/i18n.js";

const ITEMS: Record<string, string> = {
  research: t("Research"),
  topic_ideas: t("Topic ideas"),
  script: t("Script"),
  voice: t("Narration"),
  scene_voice: t("Voice of one scene"),
  transcribe: t("Own recording"),
  scene_plan: t("Scene plan"),
  translate: t("Translation"),
  scene_visuals: t("Scene drawings"),
  scene_clip: t("Video clips"),
  footage: t("Camera footage"),
  scene_footage: t("Camera footage"),
  custom_scene: t("Own scenes"),
  own_clip: t("Own clips"),
  scene_regen: t("Scene drawing"),
  character_sheet: t("Character drawings"),
  publish_kit: t("Titles and description"),
  thumbnail: t("Thumbnail"),
  short_moments: t("Moments for Shorts"),
  short: t("Shorts"),
  render: t("Export"),
  ai_edit: t("Requested edit"),
  voice_preview: t("Voice preview"),
  top_up: t("Credit top-up"),
  free: t("Free plan"),
  own_key: t("Own key plan"),
  editor: t("Editor plan"),
  pro: t("Pro plan"),
  studio: t("Studio plan"),
};

const KINDS: Record<string, string> = {
  trial: t("Welcome credits"),
  refund_failure: t("Returned, it did not finish"),
  refund: t("Returned, it did not finish"),
  expiry: t("Expired"),
  adjustment: t("Changed by Motivebox"),
  affiliate: t("Earned with your link"),
  promo: t("Gift from Motivebox"),
  promo_expiry: t("Gift ended"),
  plan: t("Credits of the month"),
  plan_expiry: t("The month ended"),
};

const HISTORY_PAGE = 50;
const DAY_MS = 86_400_000;
const gigabytes = (bytes: number) => bytes / 1024 ** 3;

const H2: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em]">
    {children}
  </h2>
);

function walletNote({ wallet, allowance }: BillingResponse): string {
  const parts: string[] = [];
  if (wallet.reserved > 0)
    parts.push(
      t("{reserved} held by work in progress.", {
        reserved: formatCredits(wallet.reserved),
      })
    );
  if (wallet.promo.length > 0) {
    // Each part has an end of its own, which stands in the list below.
  } else if (wallet.bought > 0 && wallet.expires_at) {
    parts.push(
      t("Good until {day}, and every purchase makes that a year from then.", {
        day: shortDate(wallet.expires_at),
      })
    );
  } else if (wallet.balance === 0) {
    parts.push(t("Each step shows its price before you press it, and a step that fails is free."));
  }
  if (allowance) {
    parts.push(t("Exports use the minutes of your plan first."));
  }
  return parts.join(" ");
}

const Meter: React.FC<{
  label: string;
  used: number;
  of: number | null;
  unit?: string;
}> = ({ label, used, of, unit = "" }) => {
  const shown = (n: number) =>
    `${n < 10 && !Number.isInteger(n) ? Number(n.toFixed(1)) : Math.round(n)}${unit}`;
  return (
    <div>
      <p className="mb-2 flex justify-between gap-3 text-[15px]">
        <span className="font-semibold">{label}</span>
        <span className="text-ink-secondary">
          {of === null ? shown(used) : t("{used} of {of}", { used: shown(used), of: shown(of) })}
        </span>
      </p>
      {of === null ? null : (
        <div
          className="mb-meter"
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={of}
          aria-valuenow={Math.min(used, of)}
        >
          <i style={{ width: `${Math.min(100, (used / of) * 100)}%` }} />
        </div>
      )}
    </div>
  );
};

const Usage: React.FC<{ billing: BillingResponse }> = ({ billing }) => {
  const { usage, limits, allowance } = billing;
  if (!limits) return null;
  return (
    <div className="mt-6 grid gap-x-12 gap-y-6 sm:grid-cols-2">
      {allowance ? (
        <Meter
          label={t("Export minutes this month")}
          used={(allowance.render_seconds - allowance.render_seconds_left) / 60}
          of={allowance.render_seconds / 60}
        />
      ) : null}
      <Meter label={t("Active projects")} used={usage.projects} of={limits.projects ?? null} />
      <Meter
        label={t("Storage")}
        used={gigabytes(usage.storage_bytes)}
        of={gigabytes(limits.storage_bytes)}
        unit=" GB"
      />
      <Meter label={t("Characters")} used={usage.characters} of={limits.characters} />
      {limits.seats > 1 ? <Meter label={t("People")} used={usage.seats} of={limits.seats} /> : null}
    </div>
  );
};

const planPoints = (plan: PassOffer): string[] => {
  const { projects, seats, characters, storage_bytes } = plan.limits;
  return [
    projects ? t("{projects} active projects", { projects }) : t("Unlimited active projects"),
    t("{count} GB of storage", { count: gigabytes(storage_bytes) }),
    seats > 1
      ? t("{count} people", { count: seats })
      : t("{count} characters", { count: characters }),
    t("Every level of AI, and your own AI keys"),
    t("Exports in 1080p without a mark"),
  ];
};

const Plans: React.FC<{
  shop: ShopResponse;
  size: ShopResponse["episode_sizes"][number];
  billing: BillingResponse;
  currency: Currency;
  canBuy: boolean;
  onBuy: (sale: Sale) => void;
}> = ({ shop, size, billing, currency, canBuy, onBuy }) => {
  const [yearly, setYearly] = useState(false);
  const { free, passes: plans } = shop;
  const current = billing.pass?.state === "ended" ? null : billing.pass;
  const priceOf = (plan: PassOffer) => {
    const amount = yearly
      ? { idr: plan.year_idr, usdCents: plan.year_usd_cents }
      : { idr: plan.month_idr, usdCents: plan.month_usd_cents };
    const list = yearly
      ? { idr: plan.year_list_idr, usdCents: plan.year_list_usd_cents }
      : { idr: plan.month_list_idr, usdCents: plan.month_list_usd_cents };
    const parts = yearly ? 12 : 1;
    const each = (money: Money) => ({
      idr: money.idr / parts,
      usdCents: money.usdCents / parts,
    });
    return {
      amount,
      list,
      each: each(amount),
      before: priceBefore(currency, each(amount), each(list)),
    };
  };
  const price = (plan: PassOffer) => {
    const { amount, each, before } = priceOf(plan);
    return (
      <>
        <p className="font-display text-[34px] leading-none font-extrabold tracking-[-0.04em]">
          {before ? (
            <s className="mb-1 block text-[17px] font-normal tracking-normal text-ink-secondary">
              <span className="sr-only">{t("Before")} </span>
              {before}
            </s>
          ) : null}
          {formatMoney(currency, each)}
        </p>
        <p className="mt-2 text-sm text-ink-secondary">
          {yearly
            ? t("a month, {currency} now", {
                currency: formatMoney(currency, amount),
              })
            : t("for one month")}
        </p>
      </>
    );
  };
  const button = (plan: PassOffer) => {
    const mine = current?.plan === plan.plan;
    const { amount, list } = priceOf(plan);
    const term = yearly ? t("One year") : t("One month");
    return (
      <button
        type="button"
        className="mb-btn mb-btn-lg w-full"
        disabled={!canBuy}
        onClick={() =>
          onBuy({
            purchase: {
              kind: "pass",
              plan: plan.plan,
              term: yearly ? "year" : "month",
            },
            name: PLANS[plan.plan],
            detail:
              current?.state === "active" && !mine
                ? t(
                    "{term}, starting now. Months of {name} that did not begin yet count as time.",
                    {
                      term,
                      name: PLANS[current.plan],
                    }
                  )
                : term,
            amount,
            list,
          })
        }
      >
        {mine ? t("Add") : current ? t("Switch for") : t("Buy")}{" "}
        {yearly ? t("a year") : t("a month")}
      </button>
    );
  };
  const name = (plan: PassOffer) => (
    <h3 className="text-[17px] font-bold">
      {PLANS[plan.plan]}
      {current?.plan === plan.plan ? (
        <span className="ml-2 font-normal text-ink-secondary">{t("Yours")}</span>
      ) : null}
    </h3>
  );
  const ownKey = plans.find((plan) => plan.credits_per_month === 0);
  return (
    <section id="passes" aria-label={t("Plans")} className="mt-16 scroll-mt-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <H2>{current ? PLANS[current.plan] : t("Free plan")}</H2>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-secondary">
            {current?.state === "active"
              ? t(
                  "Runs until {endsat}. It never renews by itself, so buy more time whenever you like.",
                  { endsat: shortDate(current.ends_at) }
                )
              : current
                ? t("Ended {endsat}. {v}", {
                    endsat: shortDate(current.ends_at),
                    v: current.own_keys_active
                      ? t("Everything still works for a few days.")
                      : t("Your own AI keys are paused, your projects still open."),
                  })
                : t(
                    "{credits} every month, the saver AI, and exports in 720p with a small mark. A plan brings more every month. It is paid up front and never renews by itself.",
                    { credits: formatCredits(free.credits_per_month) }
                  )}
          </p>
        </div>
        <div role="group" aria-label={t("Pay for")} className="mb-segmented whitespace-nowrap">
          <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
            {t("A month")}
          </button>
          <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
            {t("A year, 20% less")}
          </button>
        </div>
      </div>
      <ul className="mt-8 grid gap-x-10 lg:grid-cols-3">
        {plans
          .filter((plan) => plan !== ownKey)
          .map((plan) => (
            <li key={plan.plan} className="flex flex-col border-t border-line py-7">
              {name(plan)}
              <div className="mt-3">{price(plan)}</div>
              <p className="mt-6 text-[17px] font-bold">
                {t("{credits} a month", {
                  credits: formatCredits(plan.credits_per_month),
                })}
              </p>
              <p className="mt-1 text-sm leading-snug text-ink-secondary">
                {t("{videos}, {minutes} min each", {
                  videos: videosFrom(plan.credits_per_month, size),
                  minutes: size.minutes,
                })}
              </p>
              <ul className="mt-5 mb-7 grid gap-2.5 text-[15px] leading-snug">
                {planPoints(plan).map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <div className="mt-auto">{button(plan)}</div>
            </li>
          ))}
      </ul>
      {ownKey ? (
        <div className="grid items-center gap-x-10 gap-y-5 border-t border-line py-7 md:grid-cols-[minmax(0,1fr)_auto_200px]">
          <div>
            {name(ownKey)}
            <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-ink-secondary">
              {t(
                "No credits. Your own AI accounts do the work and bill you themselves. With {minutes} minutes of export a month, {projects} projects and {storage} GB.",
                {
                  minutes: ownKey.render_minutes,
                  projects: ownKey.limits.projects ?? 0,
                  storage: gigabytes(ownKey.limits.storage_bytes),
                }
              )}
            </p>
          </div>
          <div>{price(ownKey)}</div>
          {button(ownKey)}
        </div>
      ) : null}
    </section>
  );
};

const orderName = (order: OrderResponse) => (order.kind === "pack" ? ITEMS.top_up : order.name);

const entryTitle = (entry: CreditEntry) =>
  KINDS[entry.kind] ?? ITEMS[entry.item] ?? entry.item.replaceAll("_", " ");

const History: React.FC<{ version: number }> = ({ version }) => {
  const [entries, setEntries] = useState<CreditEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (before?: number) => {
    setError(null);
    try {
      const page = await studioApi.listCredits(before);
      setMore(page.length === HISTORY_PAGE);
      setEntries((prev) => (before ? [...(prev ?? []), ...page] : page));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => void load(), [load, version]);

  return (
    <section aria-label={t("Credit history")} className="mt-20">
      <H2>{t("Where credits went")}</H2>
      {error ? (
        <p role="alert" className="mt-4 text-[15px] text-err">
          {error}{" "}
          <button type="button" className="mb-text-btn" onClick={() => void load()}>
            {t("Try again")}
          </button>
        </p>
      ) : entries === null ? (
        <p role="status" className="mt-4 text-[15px] text-ink-secondary">
          {t("Loading...")}
        </p>
      ) : entries.length === 0 ? (
        <p className="mt-4 text-[15px] text-ink-secondary">{t("Nothing yet.")}</p>
      ) : (
        <ul className="mt-5">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-line py-4 sm:grid-cols-[minmax(0,1fr)_7rem_6rem]"
            >
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{entryTitle(entry)}</p>
                <p className="truncate text-sm text-ink-secondary">
                  {[KINDS[entry.kind] && ITEMS[entry.item], entry.video_title, entry.note]
                    .filter(Boolean)
                    .join(", ")}
                  <span className="sm:hidden">
                    {(KINDS[entry.kind] && ITEMS[entry.item]) || entry.video_title || entry.note
                      ? ", "
                      : ""}
                    {shortDate(entry.created_at)}
                  </span>
                </p>
              </div>
              <p className="text-sm text-ink-secondary max-sm:hidden">
                {shortDate(entry.created_at)}
              </p>
              <p
                className={`mb-mono text-right text-[15px] font-semibold ${
                  entry.credits > 0 ? "text-ok" : ""
                }`}
              >
                {entry.credits > 0 ? "+" : ""}
                {entry.credits.toLocaleString(numberLocale())}
              </p>
            </li>
          ))}
        </ul>
      )}
      {more && entries ? (
        <button type="button" className="mb-btn mt-4" onClick={() => void load(entries.at(-1)?.id)}>
          {t("Show older")}
        </button>
      ) : null}
    </section>
  );
};

type Sale = {
  purchase: Purchase;
  name: string;
  detail: string;
  amount: Money;
  list: Money;
};

/** The wallet, the plans and the shop. Only for workspaces that pay as they go. */
export const CreditsWorkspace: React.FC<{
  studio: Studio;
  billing: BillingResponse;
}> = ({ studio, billing }) => {
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(1);
  const [sale, setSale] = useState<Sale | null>(null);
  /** Stays on screen after it is opened, to say what was in it. */
  const [openedGift, setOpenedGift] = useState<Offer | null>(null);
  const [resumed, setResumed] = useState<OrderResponse | null>(null);
  const { canBuy } = studio;
  const [preferred, setCurrency] = useCurrency();
  const currency = shop ? sellingIn(preferred, shop) : preferred;
  const [amounts, setAmounts] = useState(FIRST_AMOUNT);
  const quote = shop ? quoteTopUp(shop.top_up, currency, amounts[currency]) : null;
  const size = shop?.episode_sizes.find((one) => one.minutes === minutes);
  const open = Boolean(shop && (shop.idr_open || shop.usd_open));

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextShop, nextOrders] = await Promise.all([
        studioApi.getShop(),
        studioApi.listOrders(),
      ]);
      setShop(nextShop);
      setOrders(nextOrders);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  // A purchase changes the bonus and the list of payments.
  const { balance } = billing.wallet;
  const offered = billing.offers.map((offer) => offer.id).join();
  useEffect(() => void load(), [balance, billing.pass?.ends_at, offered, load]);
  useEffect(() => {
    if (window.location.hash === "#passes" && shop) {
      document.getElementById("passes")?.scrollIntoView();
    }
  }, [shop]);

  // The card page leads back to /billing?order=ID.
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("order");
    if (!id) return;
    url.searchParams.delete("order");
    window.history.replaceState(null, "", url);
    studioApi.getOrder(id).then(setResumed, () => undefined);
  }, []);

  const waiting = orders.find((order) => order.status === "pending");
  const paid = orders.filter((order) => order.paid_at);
  const lapsed = billing.wallet.expires_at
    ? Date.parse(billing.wallet.expires_at) - Date.now() < 14 * DAY_MS && billing.wallet.bought > 0
    : false;
  const gifts = billing.offers.filter((offer) => offer.is_gift);
  const unopened = gifts.filter((gift) => gift.id !== openedGift?.id);
  // One at a time, so there is one thing to do.
  const shownGifts = [...(openedGift ? [openedGift] : []), ...unopened.slice(0, 1)];
  const onOpened = (gift: Offer) => {
    setOpenedGift(gift);
    void studio.reloadBilling();
  };
  const close = () => {
    setSale(null);
    setResumed(null);
    void load();
  };

  return (
    <div className="max-w-[1040px]">
      <h1 className="font-display text-[clamp(2.5rem,6vw,4.5rem)] leading-none font-extrabold tracking-[-0.045em]">
        {formatCredits(balance)}
      </h1>
      <p
        className={`mt-5 max-w-[60ch] text-lg leading-relaxed ${
          lapsed ? "text-warn" : "text-ink-secondary"
        }`}
      >
        {walletNote(billing)}
      </p>

      <Lots billing={billing} />

      {shownGifts.length ? (
        <div className="mt-10 grid gap-3">
          {shownGifts.map((gift) => (
            <GiftPanel
              key={gift.id}
              gift={gift}
              isOpen={gift === openedGift}
              canOpen={canBuy}
              onOpened={onOpened}
            />
          ))}
        </div>
      ) : null}

      {waiting && canBuy ? (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-md bg-accent-soft px-5 py-4 text-[15px]">
          <p>
            {tx("{part} is waiting for {waiting}.", {
              part: <span className="font-bold">{orderName(waiting)}</span>,
              waiting: formatOrder(waiting),
            })}
          </p>
          <button type="button" className="mb-text-btn" onClick={() => setResumed(waiting)}>
            {waiting.method === "card" ? t("Check the payment") : t("Show how to pay")}
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-12 text-[15px] text-err">
          {tx("The shop could not be loaded: {error} ", { error })}
          <button type="button" className="mb-text-btn" onClick={() => void load()}>
            {t("Try again")}
          </button>
        </p>
      ) : !shop || !size ? (
        <p role="status" className="mt-12 h-[220px] text-[15px] text-ink-secondary">
          {t("Loading prices...")}
        </p>
      ) : (
        <>
          <div className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span id="episode-length" className="text-[15px] font-semibold">
                {t("For videos of")}
              </span>
              <div
                role="group"
                aria-labelledby="episode-length"
                className="mb-segmented whitespace-nowrap"
              >
                {shop.episode_sizes.map((one) => (
                  <button
                    key={one.minutes}
                    type="button"
                    aria-pressed={one.minutes === minutes}
                    onClick={() => setMinutes(one.minutes)}
                  >
                    {t("{count} min", { count: one.minutes })}
                  </button>
                ))}
              </div>
            </div>
            {shop.idr_open && shop.usd_open ? (
              <CurrencyToggle value={currency} onChange={setCurrency} />
            ) : null}
          </div>
          <div className="mt-6">
            <LiveOffers offers={billing.offers.filter((offer) => !offer.is_gift)} />
          </div>
          <Plans
            shop={shop}
            size={size}
            billing={billing}
            currency={currency}
            canBuy={canBuy && open}
            onBuy={setSale}
          />
          <section
            aria-label={t("Top up credits")}
            className="mt-16 grid gap-x-16 gap-y-6 lg:grid-cols-[1fr_1.1fr]"
          >
            <div>
              <H2>{t("Top up credits")}</H2>
              <p className="mt-2 max-w-[48ch] text-[15px] leading-relaxed text-ink-secondary">
                {t(
                  "Any amount, with or without a plan. They last 12 months, and larger amounts bring more credits for the same money."
                )}
              </p>
              <p className="mt-4 max-w-[48ch] text-sm leading-relaxed text-ink-secondary">
                {t(
                  "Videos are counted from research to one export, with our own voice. An ElevenLabs voice costs extra. Edits by hand are free."
                )}
              </p>
            </div>
            <div>
              <TopUpField
                rules={shop.top_up}
                currency={currency}
                amount={amounts[currency]}
                size={size}
                onChange={(amount) => setAmounts((prev) => ({ ...prev, [currency]: amount }))}
              />
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
                <button
                  type="button"
                  // Opening a gift comes first.
                  className={`mb-btn mb-btn-lg ${unopened.length ? "" : "mb-btn-primary"}`}
                  disabled={!open || !canBuy || !quote}
                  onClick={() => setSale(quote)}
                >
                  {t("Top up")}
                </button>
                <p className="text-sm text-ink-secondary">
                  {!canBuy
                    ? t("Only an owner or admin can buy.")
                    : open
                      ? currency === "USD"
                        ? t("Pay by card. No subscription.")
                        : t("Pay with QRIS or a bank transfer. No subscription.")
                      : t("Payments are not open yet.")}
                </p>
              </div>
              {canBuy ? <CodeField onUsed={onOpened} /> : null}
            </div>
          </section>
        </>
      )}

      {canBuy ? <Affiliate onCredits={() => void studio.reloadBilling()} /> : null}

      <section aria-label={t("Usage")} className="mt-20">
        <H2>{t("In use")}</H2>
        <Usage billing={billing} />
        {billing.pass?.state === "active" ? null : (
          <p className="mt-6 max-w-[60ch] text-sm leading-relaxed text-ink-secondary">
            {t(
              "Without a plan, episodes you have not touched for 90 days are deleted. We write to you two weeks before."
            )}
          </p>
        )}
      </section>

      <History version={balance} />

      {paid.length > 0 ? (
        <section aria-label={t("Payments")} className="mt-20">
          <H2>{t("Payments")}</H2>
          <ul className="mt-5">
            {paid.map((order) => (
              <li
                key={order.id}
                className="flex items-baseline justify-between gap-6 border-t border-line py-4 text-[15px]"
              >
                <span className="font-semibold">
                  {orderName(order)}
                  {order.status === "refunded" ? (
                    <span className="font-normal text-ink-secondary">{t(", refunded")}</span>
                  ) : null}
                  <span className="block text-sm font-normal text-ink-secondary">
                    {shortDate(order.paid_at!)}
                  </span>
                </span>
                <span className="mb-mono">{formatOrder(order)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Modal
        open={sale !== null || resumed !== null}
        onOpenChange={close}
        title={
          resumed
            ? orderName(resumed)
            : sale?.purchase.kind === "pass"
              ? t("Buy a plan")
              : t("Buy credits")
        }
      >
        {resumed ? (
          <Payment
            order={resumed}
            onPaid={() => void studio.reloadBilling()}
            onDone={close}
            onRetry={close}
          />
        ) : sale ? (
          <Checkout
            {...sale}
            currency={currency}
            onPaid={() => void studio.reloadBilling()}
            onDone={close}
          />
        ) : null}
      </Modal>
    </div>
  );
};
