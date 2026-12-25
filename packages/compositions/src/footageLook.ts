import React, { useContext } from "react";
import type { FootageLook } from "@motivebox/contracts";

/** Color grades that make shots from different cameras belong together. Drawings keep their colors. */
export const FOOTAGE_LOOKS: Record<FootageLook, string> = {
  warm: "sepia(0.22) saturate(1.18) contrast(1.03) hue-rotate(-6deg)",
  cool: "saturate(0.86) contrast(1.05) hue-rotate(9deg) brightness(0.98)",
  vivid: "saturate(1.38) contrast(1.1)",
  film: "sepia(0.14) saturate(0.78) contrast(1.12) brightness(1.03)",
  mono: "grayscale(1) contrast(1.12)",
};

export const FootageLookContext = React.createContext<FootageLook | null | undefined>(null);

/** The CSS filter for a shot. */
export function useFootageFilter(filmed: boolean): string | undefined {
  const look = useContext(FootageLookContext);
  return filmed && look ? FOOTAGE_LOOKS[look] : undefined;
}
