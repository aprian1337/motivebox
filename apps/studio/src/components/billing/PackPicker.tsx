import React from "react";
import type { ShopResponse } from "../../lib/api.js";
import { formatIdr, formatMoney, type Currency } from "../../lib/currency.js";
import { numberLocale, t } from "../../lib/i18n.js";

export type Pack = ShopResponse["packs"][number];

/** The four sizes of credit pack, one of them selected. */
export const PackPicker: React.FC<{
  packs: Pack[];
  currency: Currency;
  value: Pack["pack"];
  compact?: boolean;
  onChange: (pack: Pack["pack"]) => void;
}> = ({ packs, currency, value, compact, onChange }) => (
  <fieldset>
    <legend className="sr-only">{t("Credit pack")}</legend>
    <div className={compact ? "grid gap-2" : "grid grid-cols-2 gap-3 xl:grid-cols-4"}>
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
          </span>
          {compact ? null : (
            <span className="mt-2 text-[15px] font-medium text-ink-secondary">
              {pack.bonus > 0
                ? t("credits, {toLocaleString} of them free", {
                    toLocaleString: pack.bonus.toLocaleString(numberLocale()),
                  })
                : "credits"}
            </span>
          )}
          <span className={compact ? "text-[15px]" : "mt-8 text-[17px] font-bold"}>
            {formatMoney(currency, { idr: pack.price_idr, usdCents: pack.price_usd_cents })}
          </span>
          {compact ? null : (
            <span className="mt-0.5 text-sm font-normal text-ink-secondary">
              {currency === "USD"
                ? t("{toFixed} cents each", {
                    toFixed: (pack.price_usd_cents / pack.credits).toFixed(1),
                  })
                : `${formatIdr(pack.price_idr / pack.credits)} each`}
            </span>
          )}
        </label>
      ))}
    </div>
  </fieldset>
);
