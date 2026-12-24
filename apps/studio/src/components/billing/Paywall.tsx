import React, { useEffect, useState } from "react";
import { Modal } from "@motivebox/ui";
import { formatCredits, studioApi, type ShopResponse } from "../../lib/api.js";
import type { Studio } from "../../lib/useStudio.js";
import { Checkout } from "./Checkout.js";
import { PackPicker, type Pack } from "./PackPicker.js";

/** Opens where the work stopped, so topping up does not lose the place. */
export const Paywall: React.FC<{
  studio: Studio;
  onOpenBilling: () => void;
}> = ({ studio, onOpenBilling }) => {
  const { paywall, canBuy, billing } = studio;
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [selected, setSelected] = useState<Pack["pack"]>("creator");
  const [paying, setPaying] = useState(false);
  const full = paywall?.code === "plan_limit";
  const open = paywall !== null;

  useEffect(() => {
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
      title={full ? "Your plan is full" : paying ? "Buy credits" : "Add credits to go on"}
      description={paying ? undefined : paywall ? `${paywall.message}.` : undefined}
    >
      {!canBuy || (!full && shop && !shop.open) ? (
        <p className="text-[15px]">
          {canBuy
            ? "Payments are not open yet. We will write to you when they are."
            : "Ask an owner or admin of this workspace to take care of it."}
        </p>
      ) : full ? (
        <button type="button" className="mb-btn mb-btn-primary mb-btn-lg w-full" onClick={seePlans}>
          Compare passes
        </button>
      ) : !shop || !pack ? (
        <p role="status" className="py-10 text-center text-[15px] text-ink-secondary">
          Loading packs...
        </p>
      ) : paying ? (
        <Checkout
          purchase={{ kind: "pack", pack: pack.pack }}
          name={pack.name}
          detail={formatCredits(pack.credits)}
          amount={pack.price_idr}
          onPaid={() => void studio.reloadBilling()}
          onDone={studio.dismissPaywall}
        />
      ) : (
        <>
          <PackPicker compact packs={shop.packs} value={selected} onChange={setSelected} />
          <button
            type="button"
            className="mb-btn mb-btn-primary mb-btn-lg mt-6 w-full"
            onClick={() => setPaying(true)}
          >
            Continue to payment
          </button>
          {billing?.pass?.state === "active" ? null : (
            <button type="button" className="mb-text-btn mt-3 w-full" onClick={seePlans}>
              Or compare passes
            </button>
          )}
        </>
      )}
    </Modal>
  );
};
