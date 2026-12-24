import React from "react";
import { CoinVertical } from "@phosphor-icons/react";
import { formatCredits, type Price } from "../../lib/api.js";

/** What a button takes from the wallet, shown on the button. Nothing when it is free. */
export const Cost: React.FC<{
  price: Price | null | undefined;
  times?: number;
}> = ({ price, times = 1 }) =>
  price?.credits ? (
    <span className="mb-cost">
      <CoinVertical size={15} weight="fill" aria-hidden="true" />
      <span aria-hidden="true">{price.credits * times}</span>
      <span className="sr-only">, {formatCredits(price.credits * times)}</span>
    </span>
  ) : null;
