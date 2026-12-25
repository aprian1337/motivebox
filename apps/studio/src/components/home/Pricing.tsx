import React, { useState } from "react";
import {
  IDR_PER_USD,
  PASS_TEXTS,
  PRICES,
  RIVALS,
  RIVALS_CHECKED,
  STEPS,
  fromUsd,
} from "../../content/pricing.js";
import { formatIdr, formatMoney, useCurrency, type Money } from "../../lib/currency.js";
import { dateLocale, numberLocale, t, tx } from "../../lib/i18n.js";
import { CurrencyToggle } from "../billing/CurrencyToggle.js";

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const [smallest] = PRICES.packs;
/** What credits cost in the smallest pack, where each one is dearest. */
const worth = (credits: number): Money => ({
  idr: (smallest.price.idr / smallest.credits) * credits,
  usdCents: (smallest.price.usdCents / smallest.credits) * credits,
});
const count = (n: number) => n.toLocaleString(numberLocale());

const videosIn = (credits: number, perVideo: number) => {
  const videos = Math.floor(credits / perVideo);
  if (videos === 0) return t("Part of one video");
  return videos === 1 ? t("About 1 video") : t("About {count} videos", { count: count(videos) });
};

function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; name: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-2.5 text-[15px] font-semibold">{label}</p>
      <div role="group" aria-label={label} className="mb-segmented w-full whitespace-nowrap">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.name}
          </button>
        ))}
      </div>
    </div>
  );
}

const Comparison: React.FC<{ price: (money: Money) => string }> = ({ price }) => {
  const ours = sum(Object.values(PRICES.episodes[0].steps));
  const checked = new Date(`${RIVALS_CHECKED}T12:00:00`).toLocaleDateString(
    dateLocale() ?? "en-US",
    { day: "numeric", month: "long", year: "numeric" }
  );
  return (
    <div className="mt-24 grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
      <div>
        <h3 className="price-title">{t("One minute of video, compared")}</h3>
        <p className="mt-4 max-w-[44ch] text-base leading-relaxed text-ink-secondary">
          {t(
            "The other tools here sell subscriptions, from {price} a month. Credits are paid once, and you use them when you make a video.",
            { price: price(fromUsd(Math.min(...RIVALS.map((rival) => rival.usdCents)))) }
          )}
        </p>
      </div>
      <div>
        <table className="price-table">
          <thead>
            <tr>
              <th scope="col">{t("Tool")}</th>
              <th scope="col">{t("Smallest purchase")}</th>
              <th scope="col">{t("One-minute video")}</th>
            </tr>
          </thead>
          <tbody>
            <tr data-ours>
              <th scope="row">{"Motivebox"}</th>
              <td>{t("{price} once", { price: price(smallest.price) })}</td>
              <td>{price(worth(ours))}</td>
            </tr>
            {RIVALS.map((rival) => (
              <tr key={rival.name}>
                <th scope="row">
                  <a href={rival.url} target="_blank" rel="noreferrer">
                    {rival.name}
                  </a>
                </th>
                <td>{t("{price} a month", { price: price(fromUsd(rival.usdCents)) })}</td>
                <td>
                  {[...rival.videos]
                    .reverse()
                    .map((videos) => price(fromUsd(rival.usdCents / videos)))
                    .join(" – ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-5 max-w-[70ch] text-sm leading-relaxed text-ink-secondary">
          {t(
            "From each company's price page on {date}: the cheapest plan listed in dollars, paid by the month and used up completely. They cost less by the year, and Fliki has a cheaper plan in some countries. Voices and pictures differ from tool to tool. Ours is counted with our own voice and free camera footage. A dollar is counted as {rate}.",
            { date: checked, rate: formatIdr(IDR_PER_USD) }
          )}
        </p>
      </div>
    </div>
  );
};

/** What a video costs in credits, what credits cost, how others charge, and the passes. */
export const Pricing: React.FC = () => {
  const [currency, setCurrency] = useCurrency();
  const [minutes, setMinutes] = useState(1);
  const [voice, setVoice] = useState<"own" | "elevenlabs">("own");
  const episode = PRICES.episodes.find((one) => one.minutes === minutes) ?? PRICES.episodes[0];
  const [pictures, setPictures] = useState<"footage" | "film">("footage");
  const steps: Array<[string, number]> = STEPS.map(([step, name]) =>
    step === "footage" && pictures === "film"
      ? [t("Editing by the AI"), episode.film]
      : [name, episode.steps[step]]
  );
  const spoken = voice === "elevenlabs" ? episode.elevenlabs : 0;
  const total = sum(steps.map(([, credits]) => credits)) + spoken;
  // A price never breaks over two lines.
  const price = (money: Money) => formatMoney(currency, money).replaceAll(" ", "\u00a0");

  return (
    <section id="pricing" className="home-wrap pb-28">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-end">
        <h2 className="max-w-[12ch]">{t("Pay for the videos you make")}</h2>
        <p className="max-w-[48ch] text-lg leading-relaxed text-ink-secondary">
          {t(
            "Motivebox runs on credits. You buy a pack once, and each step of a video takes a few. Motivebox is open by invitation for now and nothing is on sale yet. These are the prices we plan to open with."
          )}
        </p>
      </div>
      <div className="mt-10 flex">
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>

      <div className="price-example">
        <div className="flex flex-col gap-7">
          <h3 className="price-title">{t("What one video takes")}</h3>
          <Choice
            label={t("Length")}
            value={minutes}
            onChange={setMinutes}
            options={PRICES.episodes.map((one) => ({
              value: one.minutes,
              name: t("{count} min", { count: one.minutes }),
            }))}
          />
          <div>
            <Choice
              label={t("Pictures")}
              value={pictures}
              onChange={setPictures}
              options={[
                { value: "footage", name: t("Camera footage") },
                { value: "film", name: t("Edited by the AI") },
              ]}
            />
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              {t(
                "With camera footage, clips from free libraries fill the layouts you pick. Edited by the AI means that it draws, animates, cuts and adds sound to every scene itself."
              )}
            </p>
          </div>
          <Choice
            label={t("Narration")}
            value={voice}
            onChange={setVoice}
            options={[
              { value: "own", name: t("Our voice, free") },
              { value: "elevenlabs", name: t("ElevenLabs") },
            ]}
          />
          <ul className="price-facts">
            <li>{t("You see the price of a step before you press it.")}</li>
            <li>{t("A step that fails gives its credits back.")}</li>
            <li>{t("Edits by hand are free, as often as you like.")}</li>
          </ul>
        </div>
        <div className="price-receipt">
          <dl>
            {steps.map(([name, credits]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{count(credits)}</dd>
              </div>
            ))}
            <div>
              <dt>{t("Narration")}</dt>
              <dd>{spoken || t("Free")}</dd>
            </div>
          </dl>
          <p className="price-total" aria-live="polite">
            <span key={total} className="plan-price">
              {t("{count} credits", { count: count(total) })}
            </span>
            <span className="text-lg font-semibold">
              {t("about {price}", { price: price(worth(total)) })}
            </span>
          </p>
        </div>
      </div>
      <p className="mt-5 max-w-[80ch] text-sm leading-relaxed text-ink-secondary">
        {t(
          "Counted at the usual AI level of each step and the price of the smallest pack. A cheaper or cleverer AI changes the price of its step. Extras only when you ask for them: a scene drawn from scratch takes {scene} credits, a short AI video clip {clip}.",
          { scene: PRICES.customScene, clip: PRICES.shortestClip }
        )}
      </p>

      <div className="mt-20 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <h3 className="price-title">{t("Credit packs")}</h3>
        <p className="max-w-[56ch] text-base leading-relaxed text-ink-secondary">
          {t(
            "Paid once, no subscription. Credits last 12 months, and every purchase starts those months again for all of them. New accounts will get {trial} free credits to try.",
            { trial: PRICES.trialCredits }
          )}
        </p>
      </div>
      <ul className="price-packs">
        {PRICES.packs.map((pack) => (
          <li key={pack.name}>
            <span className="font-display text-3xl leading-none font-extrabold tracking-[-0.04em]">
              <span key={currency} className="plan-price">
                {price(pack.price)}
              </span>
            </span>
            <span className="mt-3 text-base font-semibold">
              {t("{count} credits", { count: count(pack.credits) })}
            </span>
            <span className="text-base text-ink-secondary">
              {tx("{videos} of {minutes} min", {
                videos: videosIn(pack.credits, total),
                minutes,
              })}
            </span>
          </li>
        ))}
      </ul>

      <Comparison price={price} />

      <div className="mt-24 grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-6">
        <h3 className="price-title max-w-[18ch]">{t("Several channels? Add a pass")}</h3>
        <p className="max-w-[56ch] text-base leading-relaxed text-ink-secondary">
          {t(
            "You never need a pass to make videos. It adds projects, storage and export minutes, and lets you connect your own AI accounts, which bill you separately. What your accounts do not cover still takes credits."
          )}
        </p>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {PRICES.passes.map((pass) => (
          <div key={pass.plan} className="plan">
            <h4 className="font-display text-xl font-extrabold tracking-[-0.02em]">
              {PASS_TEXTS[pass.plan].name}
            </h4>
            <p className="mt-6 flex flex-wrap items-baseline gap-x-2">
              <span
                key={currency}
                className="plan-price font-display text-4xl leading-none font-extrabold tracking-[-0.045em] xl:text-5xl"
              >
                {price(pass.price)}
              </span>
              <span className="text-base text-ink-secondary">{t("a month")}</span>
            </p>
            <p className="mt-6 text-base font-semibold">{PASS_TEXTS[pass.plan].audience}</p>
            <ul className="mt-2 text-base leading-relaxed text-ink-secondary">
              <li>
                {pass.projects
                  ? t("{count} projects", { count: pass.projects })
                  : t("Unlimited projects, {seats} people", { seats: pass.seats })}
              </li>
              <li>{t("{count} GB storage", { count: pass.storageGb })}</li>
              <li>{t("{count} export minutes a month", { count: pass.exportMinutes })}</li>
              <li>{t("{count} requested edits a month", { count: pass.aiEdits })}</li>
              <li>{t("{count}% more credits in every pack", { count: pass.packBonusPercent })}</li>
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
};
