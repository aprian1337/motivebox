import React, { useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { ONE_MINUTE, PLAN_NAMES, PRICES, SAVER_MINUTE, TOP_UP } from "../../content/pricing.js";
import { formatCredits } from "../../lib/api.js";
import { formatMoney, useCurrency, type Money } from "../../lib/currency.js";
import { t } from "../../lib/i18n.js";
import { CurrencyToggle } from "../billing/CurrencyToggle.js";
import { FIRST_AMOUNT, TopUpField, videosFrom } from "../billing/TopUp.js";

interface Plan {
  id: string;
  name: string;
  price: Money | null;
  credits: number;
  videos: string;
  facts: Array<[string, string]>;
}

interface PlanLimits {
  projects: number | null;
  characters: number;
  storageGb: number;
  seats: number;
}

const facts = (limits: PlanLimits, paid: boolean, first: boolean): Plan["facts"] => [
  [t("AI levels"), paid ? t("All four") : t("Saver")],
  [t("Export"), paid ? "1080p" : "720p"],
  [t("Motivebox mark"), paid ? t("None") : t("Small")],
  [t("Projects"), limits.projects ? String(limits.projects) : t("Unlimited")],
  [t("Characters"), String(limits.characters)],
  [t("Storage"), `${limits.storageGb} GB`],
  [t("People"), String(limits.seats)],
  [t("Your own logo"), paid ? t("Yes") : t("No")],
  [t("Place in the queue"), first ? t("First") : t("Normal")],
];

const PLANS: Plan[] = [
  {
    id: "free",
    name: t("Free"),
    price: null,
    credits: PRICES.free.credits,
    videos: t("About {count} videos with footage", {
      count: Math.floor(PRICES.free.credits / SAVER_MINUTE),
    }),
    facts: facts(PRICES.free.limits, false, false),
  },
  ...PRICES.plans
    .filter((plan) => plan.credits > 0)
    .map((plan) => ({
      id: plan.plan,
      name: PLAN_NAMES[plan.plan],
      price: plan.price,
      credits: plan.credits,
      videos: videosFrom(plan.credits, ONE_MINUTE),
      facts: facts(plan.limits, true, plan.plan !== "editor"),
    })),
];
const OWN_KEY = PRICES.plans.find((plan) => plan.credits === 0) ?? PRICES.plans[0];

/** The plans with their credits, topping up, and the plan for people with their own AI accounts. */
export const Pricing: React.FC = () => {
  const [currency, setCurrency] = useCurrency();
  // On phones one plan is open at a time.
  const [opened, setOpened] = useState("editor");
  const [amounts, setAmounts] = useState(FIRST_AMOUNT);
  // A price never breaks over two lines.
  const price = (money: Money) => formatMoney(currency, money).replaceAll(" ", "\u00a0");

  return (
    <section id="pricing" className="home-wrap pb-28">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div>
          <h2 className="max-w-[17ch]">{t("Start free. Pay when you need more.")}</h2>
          <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-ink-secondary">
            {t(
              "Every plan comes with credits, and the AI uses them for each step. Motivebox is open by invitation for now and nothing is on sale yet. These are the prices we plan to open with."
            )}
          </p>
        </div>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>

      <ul className="price-plans">
        {PLANS.map((plan) => {
          const open = plan.id === opened;
          return (
            <li key={plan.id} data-open={open} data-pick={plan.id === "editor"}>
              <h3 className="price-head">
                <span>{plan.name}</span>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`plan-${plan.id}`}
                  aria-label={t("Details of {name}", { name: plan.name })}
                  onClick={() => setOpened(open ? "" : plan.id)}
                >
                  <CaretDown size={18} weight="bold" aria-hidden="true" />
                </button>
              </h3>
              <p className="price-amount">
                <span key={currency} className="plan-price">
                  {price(plan.price ?? { idr: 0, usdCents: 0 })}
                </span>
                {plan.price ? <small>{t("a month")}</small> : null}
              </p>
              <p className="price-credits">
                <strong>
                  {t("{credits} a month", {
                    credits: formatCredits(plan.credits),
                  })}
                </strong>
                <span>{plan.videos}</span>
              </p>
              <dl id={`plan-${plan.id}`}>
                {plan.facts.map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 max-w-[90ch] text-base leading-relaxed text-ink-secondary">
        {t(
          "Counted for videos of one minute. With clips from free libraries one takes {footage} credits. When the AI draws, animates and cuts every scene itself it takes {film}. You see the price of a step before you press it, a step that fails is free, and so are edits by hand.",
          {
            footage: ONE_MINUTE.footage_credits,
            film: ONE_MINUTE.film_credits,
          }
        )}
      </p>

      <div className="price-more">
        <section aria-label={t("Top up credits")}>
          <h3>{t("Need more? Top up any amount")}</h3>
          <TopUpField
            rules={TOP_UP}
            currency={currency}
            amount={amounts[currency]}
            size={ONE_MINUTE}
            onChange={(amount) => setAmounts((prev) => ({ ...prev, [currency]: amount }))}
          />
        </section>
        <section aria-label={t("Own key plan")}>
          <h3>{t("Have your own AI accounts?")}</h3>
          <p className="price-amount">
            <span key={currency} className="plan-price">
              {price(OWN_KEY.price)}
            </span>
            <small>{t("a month, without credits")}</small>
          </p>
          <p className="text-base leading-relaxed text-ink-secondary">
            {t(
              "Connect OpenRouter and ElevenLabs, and they bill you directly. You get {minutes} minutes of 1080p export a month, {projects} projects and {storage} GB.",
              {
                minutes: OWN_KEY.exportMinutes,
                projects: OWN_KEY.limits.projects ?? 0,
                storage: OWN_KEY.limits.storageGb,
              }
            )}
          </p>
        </section>
      </div>
    </section>
  );
};
