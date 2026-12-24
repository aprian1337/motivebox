import React from "react";
import { BrandMark } from "./BrandMark.js";

/** The logo of a Motivebox product: mark, name, a thin line, then the product. */
export const Lockup: React.FC<{ product?: string }> = ({ product }) => (
  <span className="inline-flex min-h-11 items-center gap-2.5">
    <BrandMark size={17} motion="hover" />
    <span className="font-display text-lg font-extrabold tracking-[-0.03em]">motivebox</span>
    {product ? (
      <span className="border-l border-line-strong pl-2.5 font-display text-lg leading-tight font-medium tracking-[-0.02em] text-ink-muted">
        {product}
      </span>
    ) : null}
  </span>
);
