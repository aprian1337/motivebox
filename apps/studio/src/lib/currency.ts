import { useCallback, useState } from "react";
import { t } from "./i18n.js";

export type Currency = "IDR" | "USD";

/** One price in both currencies. Neither is converted from the other. */
export interface Money {
  idr: number;
  usdCents: number;
}

const STORAGE_KEY = "motivebox_currency";
/** The time zones of Indonesia. */
const HOME_ZONES = ["Asia/Jakarta", "Asia/Pontianak", "Asia/Makassar", "Asia/Jayapura"];

const isIndonesia = () =>
  HOME_ZONES.includes(Intl.DateTimeFormat().resolvedOptions().timeZone) ||
  navigator.language.startsWith("id");

/** What people here most likely want to write and speak in. */
export const localLanguage = (): "id" | "en" => (isIndonesia() ? "id" : "en");

function preferred(): Currency {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "IDR" || stored === "USD") return stored;
  } catch {
    // Storage can be blocked.
  }
  return isIndonesia() ? "IDR" : "USD";
}

/** The currency prices are shown in, remembered on this device. */
export function useCurrency(): [Currency, (currency: Currency) => void] {
  const [currency, setCurrency] = useState(preferred);
  const choose = useCallback((next: Currency) => {
    setCurrency(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // It still holds for this page.
    }
  }, []);
  return [currency, choose];
}

export const formatIdr = (amount: number) =>
  t("Rp {toLocaleString}", { toLocaleString: Math.round(amount).toLocaleString("id-ID") });

export const formatUsd = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;

export const formatMoney = (currency: Currency, { idr, usdCents }: Money) =>
  currency === "USD" ? formatUsd(usdCents) : formatIdr(idr);

/** The price without an offer, when that is a different one. */
export const priceBefore = (currency: Currency, now: Money, list: Money): string | null =>
  (currency === "USD" ? list.usdCents > now.usdCents : list.idr > now.idr)
    ? formatMoney(currency, list)
    : null;

/** What an order cost, in the currency it was sold in. */
export const formatOrder = (order: { amount_idr: number; amount_usd_cents?: number | null }) =>
  order.amount_usd_cents ? formatUsd(order.amount_usd_cents) : formatIdr(order.amount_idr);

/** The currency to sell in: the preferred one if it can be paid, or else the one that can. */
export function sellingIn(
  preferred: Currency,
  shop: { idr_open: boolean; usd_open: boolean }
): Currency {
  if (shop.idr_open === shop.usd_open) return preferred;
  return shop.usd_open ? "USD" : "IDR";
}
