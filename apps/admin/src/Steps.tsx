import React, { useState } from "react";
import { ArrowUpRight, Check, Copy } from "@phosphor-icons/react";

/** A link to another site, in the middle of an instruction. */
export const Outside: React.FC<{ href: string; children: React.ReactNode }> = ({
  href,
  children,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline"
  >
    {children}
    <ArrowUpRight size={14} aria-hidden="true" />
  </a>
);

/** One step of setting up a service. */
export const Step: React.FC<{ number: number; title: string; children: React.ReactNode }> = ({
  number,
  title,
  children,
}) => (
  <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 border-t border-line py-7">
    <span
      aria-hidden="true"
      className="w-6 font-display text-2xl leading-7 font-extrabold tracking-[-0.03em] text-ink-muted"
    >
      {number}
    </span>
    <div className="max-w-[64ch] text-[15px] leading-relaxed text-ink-secondary">
      <h2 className="mb-2 text-[17px] leading-7 font-bold text-ink">{title}</h2>
      {children}
    </div>
  </li>
);

/** An address to paste somewhere else, letter for letter. */
export const CopyLine: React.FC<{ label: string; text: string }> = ({ label, text }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 flex items-center gap-2 rounded-md bg-muted py-1.5 pr-1.5 pl-4">
      <code className="mb-mono min-w-0 flex-1 text-sm break-all">{text}</code>
      <button
        type="button"
        className="mb-icon-btn shrink-0"
        aria-label={copied ? "Copied" : `Copy the address for ${label}`}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
      >
        {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
      </button>
    </div>
  );
};
