import React, { useState } from "react";
import { Check, Copy } from "@phosphor-icons/react";
import { t } from "../lib/i18n.js";

/** Copies `text` and says so for a moment. */
export const CopyButton: React.FC<{ text: string; label?: string; className?: string }> = ({
  text,
  label,
  className = "mb-btn",
}) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        })
      }
    >
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      <span role="status">{copied ? t("Copied") : t("Copy")}</span>
    </button>
  );
};
