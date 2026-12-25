import React, { useEffect, useState } from "react";
import {
  ArrowSquareOut,
  Bank,
  Check,
  Copy,
  CreditCard,
  DownloadSimple,
  QrCode,
} from "@phosphor-icons/react";
import {
  formatCredits,
  studioApi,
  type OrderResponse,
  type PaymentMethod,
  type Purchase,
} from "../../lib/api.js";
import {
  formatIdr,
  formatMoney,
  formatOrder,
  priceBefore,
  type Currency,
  type Money,
} from "../../lib/currency.js";
import { useSubmit } from "../../lib/useSubmit.js";
import { FormError } from "../AccountLayout.js";
import { Raka } from "../Raka.js";
import { t, tx } from "../../lib/i18n.js";

const BANKS: Partial<Record<PaymentMethod, string>> = {
  bca: t("BCA"),
  bni: t("BNI"),
  bri: t("BRI"),
  permata: t("Permata"),
};

const CHECK_EVERY_MS = 3000;

/** Time until `at`, ticking. */
function useCountdown(at: string): string | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.floor((Date.parse(at) - now) / 1000);
  if (seconds <= 0) return null;
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const rest = `${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
}

const CopyRow: React.FC<{ label: string; shown: string; value: string }> = ({
  label,
  shown,
  value,
}) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-4">
      <div className="min-w-0">
        <p className="text-sm text-ink-secondary">{label}</p>
        <p className="mb-mono mt-1 text-lg font-semibold break-all">{shown}</p>
      </div>
      <button
        type="button"
        className="mb-btn"
        aria-label={t("Copy {toLowerCase}", { toLowerCase: label.toLowerCase() })}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copied ? t("Copied") : t("Copy")}
      </button>
    </div>
  );
};

/** An open payment: how to pay it, and what happened to it. Neither a bank app nor a closed card page
 * leads back here, so this page keeps asking. */
export const Payment: React.FC<{
  order: OrderResponse;
  onPaid: () => void;
  onDone: () => void;
  onRetry: () => void;
}> = ({ order: opened, onPaid, onDone, onRetry }) => {
  const [order, setOrder] = useState(opened);
  const left = useCountdown(order.expires_at);
  const waiting = order.status === "pending";

  useEffect(() => {
    if (!waiting) return;
    let active = true;
    const timer = window.setInterval(() => {
      studioApi
        .getOrder(order.id)
        .then((next) => {
          if (!active || next.status === "pending") return;
          setOrder(next);
          if (next.status === "paid") onPaid();
        })
        // A phone that switches to the bank app drops requests. The next one gets through.
        .catch(() => undefined);
    }, CHECK_EVERY_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [onPaid, order.id, waiting]);

  if (order.status === "paid") {
    return (
      <div role="status">
        <div className="mb-6 h-52 overflow-hidden rounded-lg bg-film-green">
          <Raka expression="explaining" />
        </div>
        <p className="font-display text-2xl font-extrabold tracking-[-0.03em]">
          {order.kind === "pack"
            ? t("{credits} added", { credits: formatCredits(order.credits + order.promo_credits) })
            : t("{name} is on", { name: order.name })}
        </p>
        <p className="mt-2 text-[15px] text-ink-secondary">
          {tx("{order} received. The receipt is on its way to your email.", {
            order: formatOrder(order),
          })}
        </p>
        <button
          type="button"
          className="mb-btn mb-btn-primary mb-btn-lg mt-6 w-full"
          onClick={onDone}
        >
          {t("Continue")}
        </button>
      </div>
    );
  }

  if (!waiting || !left) {
    return (
      <div role="status">
        <p className="text-[17px] font-bold">
          {waiting ? t("The time to pay is over") : t("This payment did not go through")}
        </p>
        <p className="mt-2 mb-6 text-[15px] text-ink-secondary">
          {t(
            "If money left your account anyway, it still counts: what you bought appears here by itself."
          )}
        </p>
        <button type="button" className="mb-btn mb-btn-primary mb-btn-lg w-full" onClick={onRetry}>
          {t("Pay again")}
        </button>
      </div>
    );
  }

  if (order.method === "card") {
    return (
      <div>
        <p role="status" className="flex items-center gap-3 text-[17px] font-bold">
          <span className="mb-waiting" aria-hidden="true" />
          {tx("Waiting for your card payment of {order}", { order: formatOrder(order) })}
        </p>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary">
          {t(
            "Paid already? It can take a minute to arrive, and this page notices by itself. If you left before paying, start again. Nothing is charged twice."
          )}
        </p>
        <button type="button" className="mb-btn mb-btn-lg mt-6 w-full" onClick={onRetry}>
          {t("Start again")}
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <p className="font-display text-[32px] leading-none font-extrabold tracking-[-0.03em]">
          {formatOrder(order)}
        </p>
        <p className="text-sm text-ink-secondary">
          {tx("Pay within {part}", {
            part: <span className="mb-mono font-semibold text-ink">{left}</span>,
          })}
        </p>
      </div>
      {order.qr_url ? (
        <>
          <div className="grid place-items-center rounded-lg bg-white p-5 outline outline-line">
            <img
              src={order.qr_url}
              alt={t("QRIS code for this payment")}
              width={248}
              height={248}
              className="h-62 w-62"
            />
          </div>
          <ol className="mt-5 grid list-decimal gap-1.5 pl-5 text-[15px] marker:text-ink-secondary">
            <li>{t("Open any bank or e-wallet app that has QRIS.")}</li>
            <li className="sm:hidden">
              {t("Save the code, then pick it from your gallery there.")}
            </li>
            <li className="max-sm:hidden">{t("Scan the code and check the amount.")}</li>
            <li>{t("Confirm. This page notices by itself.")}</li>
          </ol>
          <a
            href={order.qr_url}
            download={`motivebox-qris-${order.id.slice(-6)}`}
            className="mb-btn mb-btn-lg mt-5 w-full sm:hidden"
          >
            <DownloadSimple size={18} aria-hidden="true" />
            {t("Save the code")}
          </a>
        </>
      ) : (
        <>
          <CopyRow
            label={t("{v} virtual account", { v: BANKS[order.method as PaymentMethod] ?? "" })}
            shown={(order.va_number ?? "").replace(/(.{4})(?=.)/g, "$1 ")}
            value={order.va_number ?? ""}
          />
          <CopyRow
            label={t("Amount")}
            shown={formatIdr(order.amount_idr)}
            value={String(order.amount_idr)}
          />
          <p className="border-t border-line pt-4 text-[15px] text-ink-secondary">
            {t("Transfer the exact amount from any app or ATM. This page notices by itself.")}
          </p>
        </>
      )}
      <p role="status" className="mt-6 flex items-center gap-3 text-[15px] font-semibold">
        <span className="mb-waiting" aria-hidden="true" />
        {t("Waiting for your payment")}
      </p>
    </div>
  );
};

/** Chooses how to pay, then pays. */
export const Checkout: React.FC<{
  purchase: Purchase;
  name: string;
  detail: string;
  currency: Currency;
  amount: Money;
  /** The price without an offer. */
  list: Money;
  onPaid: () => void;
  onDone: () => void;
}> = ({ purchase, name, detail, currency, amount, list, onPaid, onDone }) => {
  const card = currency === "USD";
  const [method, setMethod] = useState<PaymentMethod>("qris");
  const shown = formatMoney(currency, amount);
  const before = priceBefore(currency, amount, list);
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const form = useSubmit(
    async () => {
      const next = await studioApi.createOrder(purchase, card ? "card" : method);
      if (next.checkout_url) window.location.assign(next.checkout_url);
      else setOrder(next);
    },
    () => undefined
  );

  if (order) {
    return <Payment order={order} onPaid={onPaid} onDone={onDone} onRetry={() => setOrder(null)} />;
  }

  const option = (id: PaymentMethod, title: string, icon: React.ReactNode, note?: string) => (
    <label key={id} className="mb-choice" data-selected={method === id}>
      <input
        type="radio"
        name="payment-method"
        className="sr-only"
        checked={method === id}
        onChange={() => setMethod(id)}
      />
      {icon}
      <span>
        {title}
        {note ? <span className="block font-normal text-ink-secondary">{note}</span> : null}
      </span>
    </label>
  );

  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-6 flex items-baseline justify-between gap-4 rounded-md bg-muted px-5 py-4">
        <div>
          <p className="text-[17px] font-bold">{name}</p>
          <p className="mt-0.5 text-sm text-ink-secondary">{detail}</p>
        </div>
        <p className="text-right text-[17px] font-bold whitespace-nowrap">
          {before ? (
            <s className="block text-sm font-normal text-ink-secondary">
              <span className="sr-only">{t("Before")} </span>
              {before}
            </s>
          ) : null}
          {shown}
        </p>
      </div>
      {card ? (
        <p className="flex gap-3 text-[15px] leading-relaxed text-ink-secondary">
          <CreditCard size={24} className="shrink-0 text-ink" aria-hidden="true" />
          {t(
            "You pay by card on the page of Dodo Payments, who sell Motivebox abroad. They add the sales tax of your country, if there is one, and send the invoice."
          )}
        </p>
      ) : (
        <fieldset>
          <legend className="mb-3 text-[15px] font-bold">{t("Pay with")}</legend>
          {option(
            "qris",
            "QRIS",
            <QrCode size={24} />,
            t("Every bank and e-wallet app, no extra fee")
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(Object.keys(BANKS) as PaymentMethod[]).map((bank) =>
              option(bank, `${BANKS[bank]} transfer`, <Bank size={20} aria-hidden="true" />)
            )}
          </div>
        </fieldset>
      )}
      <div className="mt-6">
        <FormError error={form.error} />
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg w-full"
          disabled={form.busy}
        >
          {form.busy
            ? t("Opening the payment...")
            : card
              ? t("Pay {shown} by card", { shown })
              : t("Pay {shown}", { shown })}
          {card && !form.busy ? <ArrowSquareOut size={18} aria-hidden="true" /> : null}
        </button>
      </div>
    </form>
  );
};
