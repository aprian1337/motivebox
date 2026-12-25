import React, { useEffect, useState } from "react";
import { Modal } from "@motivebox/ui";
import { studioApi, type Offer, type ShopResponse } from "../../lib/api.js";
import { sellingIn, useCurrency } from "../../lib/currency.js";
import type { Studio } from "../../lib/useStudio.js";
import { Checkout } from "./Checkout.js";
import { CurrencyToggle } from "./CurrencyToggle.js";
import { GiftStrip, LiveOffers } from "./Gifts.js";
import { PackPicker, packWords, type Pack } from "./PackPicker.js";
import { t } from "../../lib/i18n.js";

/** Opens where the work stopped, so topping up does not lose the place. */
export const Paywall: React.FC<{
  studio: Studio;
  onOpenBilling: () => void;
}> = ({ studio, onOpenBilling }) => {
  const { paywall, canBuy, billing } = studio;
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [selected, setSelected] = useState<Pack["pack"]>("creator");
  const [paying, setPaying] = useState(false);
  const [preferred, setCurrency] = useCurrency();
  const currency = shop ? sellingIn(preferred, shop) : preferred;
  const full = paywall?.code === "plan_limit";
  const open = paywall !== null;
  const [openedGift, setOpenedGift] = useState<Offer | null>(null);
  const gift = openedGift ?? billing?.offers.find((offer) => offer.is_gift);

  useEffect(() => {
    setOpenedGift(null);
    if (!open || full) return;
    setPaying(false);
    studioApi.getShop().then(setShop, () => undefined);
  }, [full, open]);

  const pack = shop?.packs.find((p) => p.pack === selected);
  const seePlans = () => {
    studio.dismissPaywall();
    onOpenBilling();
  };

  return (
    <Modal
      open={open}
      onOpenChange={studio.dismissPaywall}
      title={full ? t("Your plan is full") : paying ? t("Buy credits") : t("Add credits to go on")}
      description={paying ? undefined : paywall ? `${paywall.message}.` : undefined}
    >
      {gift && !paying ? (
        <GiftStrip
          gift={gift}
          isOpen={gift === openedGift}
          canOpen={canBuy}
          onOpened={(it) => {
            setOpenedGift(it);
            void studio.reloadBilling().catch(() => undefined);
          }}
        />
      ) : null}
      {openedGift ? (
        <button
          type="button"
          className="mb-btn mb-btn-primary mb-btn-lg w-full"
          onClick={studio.dismissPaywall}
        >
          {t("Back to work")}
        </button>
      ) : !canBuy || (!full && shop && !shop.idr_open && !shop.usd_open) ? (
        <p className="text-[15px]">
          {canBuy
            ? t("Payments are not open yet. We will write to you when they are.")
            : t("Ask an owner or admin of this workspace to take care of it.")}
        </p>
      ) : full ? (
        <button type="button" className="mb-btn mb-btn-primary mb-btn-lg w-full" onClick={seePlans}>
          {t("Compare passes")}
        </button>
      ) : !shop || !pack ? (
        <p role="status" className="py-10 text-center text-[15px] text-ink-secondary">
          {t("Loading packs...")}
        </p>
      ) : paying ? (
        <Checkout
          purchase={{ kind: "pack", pack: pack.pack }}
          name={pack.name}
          detail={packWords(pack)}
          currency={currency}
          amount={{ idr: pack.price_idr, usdCents: pack.price_usd_cents }}
          list={{ idr: pack.list_idr, usdCents: pack.list_usd_cents }}
          onPaid={() => void studio.reloadBilling()}
          onDone={studio.dismissPaywall}
        />
      ) : (
        <>
          {shop.idr_open && shop.usd_open ? (
            <div className="mb-4">
              <CurrencyToggle value={currency} onChange={setCurrency} />
            </div>
          ) : null}
          {gift ? null : <LiveOffers offers={billing?.offers ?? []} />}
          <PackPicker
            compact
            packs={shop.packs}
            currency={currency}
            value={selected}
            onChange={setSelected}
          />
          <button
            type="button"
            className="mb-btn mb-btn-primary mb-btn-lg mt-6 w-full"
            onClick={() => setPaying(true)}
          >
            {t("Continue to payment")}
          </button>
          {billing?.pass?.state === "active" ? null : (
            <button type="button" className="mb-text-btn mt-3 w-full" onClick={seePlans}>
              {t("Or compare passes")}
            </button>
          )}
        </>
      )}
    </Modal>
  );
};
