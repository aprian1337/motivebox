import React from "react";
import { ArrowClockwise, ArrowCounterClockwise } from "@phosphor-icons/react";
import type { Studio } from "../../lib/useStudio.js";
import { t } from "../../lib/i18n.js";

export const UndoButtons: React.FC<{ history: Studio["history"] }> = ({ history }) => (
  <>
    <button
      type="button"
      className="mb-icon-btn"
      aria-label={t("Undo")}
      title={t("Undo (Ctrl or Cmd + Z)")}
      disabled={!history.canUndo}
      onClick={history.undo}
    >
      <ArrowCounterClockwise size={18} aria-hidden="true" />
    </button>
    <button
      type="button"
      className="mb-icon-btn"
      aria-label={t("Redo")}
      title={t("Redo (Ctrl or Cmd + Shift + Z)")}
      disabled={!history.canRedo}
      onClick={history.redo}
    >
      <ArrowClockwise size={18} aria-hidden="true" />
    </button>
  </>
);
