import React from "react";
import type { StyleTokens } from "@motivebox/contracts";
import { LOOKS, isLook } from "../lib/looks.js";
import { t } from "../lib/i18n.js";

/** The bundled looks, each shown in its own colors and font. */
export const LookPicker: React.FC<{
  value: StyleTokens;
  onChange: (tokens: StyleTokens) => void;
}> = ({ value, onChange }) => (
  <div className="mb-field grid grid-cols-2 gap-3" role="group" aria-label={t("Looks")}>
    {LOOKS.map((look) => {
      const { surface_color, text_primary, font_display, brand_accent, highlight_accent } =
        look.tokens;
      return (
        <button
          key={look.name}
          type="button"
          className="mb-look"
          aria-pressed={isLook(value, look)}
          style={{ background: surface_color, color: text_primary, fontFamily: font_display }}
          onClick={() => onChange(look.tokens)}
        >
          <span className="flex gap-1" aria-hidden="true">
            <i style={{ background: brand_accent }} />
            <i style={{ background: highlight_accent }} />
          </span>
          {look.name}
        </button>
      );
    })}
  </div>
);
