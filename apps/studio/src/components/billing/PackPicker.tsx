import React from "react";
import { formatCredits, type ShopResponse } from "../../lib/api.js";
import { formatIdr, formatMoney, priceBefore, type Currency } from "../../lib/currency.js";
import { numberLocale, t } from "../../lib/i18n.js";

export type Pack = ShopResponse["packs"][number];

/** The sizes of credit pack, one of them selected. */
export const PackPicker: React.FC<{
  packs: Pack[];
  currency: Currency;
  value: Pack["pack"];
  compact?: boolean;
  /** Credits an episode takes, to say how many a pack makes. */
  perEpisode?: number;
  onChange: (pack: Pack["pack"]) => void;
}> = ({ packs, currency, value, compact, perEpisode, onChange }) => {
  const before = (pack: Pack) =>
    priceBefore(
      currency,
      { idr: pack.price_idr, usdCents: pack.price_usd_cents },
      { idr: pack.list_idr, usdCents: pack.list_usd_cents }
    );
  return (
    <fieldset>
      <legend className="sr-only">{t("Credit pack")}</legend>
      <div className={compact ? "grid gap-2" : "grid grid-cols-2 gap-3 xl:grid-cols-3"}>
        {packs.map((pack) => (
          <label
            key={pack.pack}
            className={`mb-choice ${
              compact ? "justify-between" : "!flex-col !items-start !gap-0 !p-4 sm:!p-5"
            }`}
            data-selected={value === pack.pack}
          >
            <input
              type="radio"
              name="credit-pack"
              className="sr-only"
              checked={value === pack.pack}
              onChange={() => onChange(pack.pack)}
            />
            <span
              className={
                compact
                  ? "text-[17px] font-bold"
                  : "font-display text-[34px] sm:text-[40px] leading-none font-extrabold tracking-[-0.04em]"
              }
            >
              {pack.credits.toLocaleString(numberLocale())}
              {compact ? t(" credits") : <span className="sr-only">{t(" credits")}</span>}
              {compact && pack.promo_credits ? (
                <span className="block text-sm font-normal text-ink-secondary">
                  {t("+{count} promo credits", {
                    count: pack.promo_credits.toLocaleString(numberLocale()),
                  })}
                </span>
              ) : null}
            </span>
            {compact ? null : (
              <span className="mt-2 text-[15px] font-medium text-ink-secondary">
                {pack.bonus > 0
                  ? t("credits, {toLocaleString} of them free", {
                      toLocaleString: pack.bonus.toLocaleString(numberLocale()),
                    })
                  : t("credits")}
              </span>
            )}
            {!compact && pack.promo_credits ? (
              <span className="mt-2 rounded-full bg-film-yellow px-3 py-1 text-sm font-semibold text-night">
                {t("+{count} promo", {
                  count: pack.promo_credits.toLocaleString(numberLocale()),
                })}
              </span>
            ) : null}
            {perEpisode ? (
              <span className="mt-6 text-[15px] font-semibold">
                {pack.credits < perEpisode
                  ? t("Part of one video")
                  : Math.floor(pack.credits / perEpisode) === 1
                    ? t("About 1 video")
                    : t("About {count} videos", { count: Math.floor(pack.credits / perEpisode) })}
              </span>
            ) : null}
            <span
              className={
                compact
                  ? "text-[15px]"
                  : perEpisode
                    ? "mt-1.5 text-[17px] font-bold"
                    : "mt-8 text-[17px] font-bold"
              }
            >
              {before(pack) ? (
                <s className="mr-2 inline-block font-normal text-ink-secondary">
                  <span className="sr-only">{t("Before")} </span>
                  {before(pack)}
                </s>
              ) : null}
              <span className="inline-block whitespace-nowrap">
                {formatMoney(currency, { idr: pack.price_idr, usdCents: pack.price_usd_cents })}
              </span>
            </span>
            {compact ? null : (
              <span className="mt-0.5 text-sm font-normal text-ink-secondary">
                {currency === "USD"
                  ? t("{toFixed} cents each", {
                      toFixed: (pack.price_usd_cents / pack.credits).toFixed(1),
                    })
                  : t("{price} each", { price: formatIdr(pack.price_idr / pack.credits) })}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

/** "520 credits", or with an offer "520 credits and 130 promo credits". */
export const packWords = (pack: Pack) =>
  pack.promo_credits
    ? t("{credits} and {count} promo credits", {
        credits: formatCredits(pack.credits),
        count: pack.promo_credits.toLocaleString(numberLocale()),
      })
    : formatCredits(pack.credits);
