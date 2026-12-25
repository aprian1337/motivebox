import React from "react";
import type { Currency } from "../../lib/currency.js";
import { t } from "../../lib/i18n.js";

const NAMES: Record<Currency, string> = { IDR: t("Rupiah"), USD: t("US dollars") };

export const CurrencyToggle: React.FC<{
  value: Currency;
  onChange: (currency: Currency) => void;
}> = ({ value, onChange }) => (
  <div role="group" aria-label={t("Prices in")} className="mb-segmented whitespace-nowrap">
    {(Object.keys(NAMES) as Currency[]).map((currency) => (
      <button
        key={currency}
        type="button"
        aria-pressed={value === currency}
        onClick={() => onChange(currency)}
      >
        {NAMES[currency]}
      </button>
    ))}
  </div>
);
