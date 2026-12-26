import React, { useEffect, useRef } from "react";
import type { CoEditorProposeResponse, Price } from "../../lib/api.js";
import type { MediaOrder } from "../../lib/mediaJobs.js";
import { Cost } from "../billing/Cost.js";
import { t, tx } from "../../lib/i18n.js";

const EXAMPLES = [
  t("Highlight key words in the captions"),
  t("Add a fitting sound to every scene"),
  t("Swap the colors of this scene"),
  t("Limit captions to 3 words per line"),
  t("Switch video theme to bright editorial daylight"),
  t("Change active scene template to split compare"),
  t("Hide captions on the opening hook scene"),
];

export interface AskPanelProps {
  price?: Price;
  /** Chooses which AI makes the edit. */
  level: React.ReactNode;
  instruction: string;
  onInstructionChange: (value: string) => void;
  onSubmit: (instruction: string) => void;
  loading: boolean;
  error: string | null;
  proposal: CoEditorProposeResponse | null;
  /** The paid follow-ups of the proposal, null for one whose scene is gone. */
  orders: Array<MediaOrder | null>;
  /** Paid follow-ups the person ticked, by position in the proposal. */
  accepted: number[];
  onToggleAccepted: (index: number) => void;
}

/** Edits by request. A request only produces a preview; the stage holds Apply and Discard. */
export const AskPanel: React.FC<AskPanelProps> = ({
  price,
  level,
  instruction,
  onInstructionChange,
  onSubmit,
  loading,
  error,
  proposal,
  orders,
  accepted,
  onToggleAccepted,
}) => {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);

  if (proposal) {
    const count = proposal.applied_patches.length;
    return (
      <div className="grid gap-4">
        <p className="text-[15px] leading-relaxed font-semibold">{proposal.summary_id}</p>
        <p className="text-sm text-ink-secondary">
          {tx("{count} {v}, shown in the preview. Apply or discard them there.", {
            count,
            v: count === 1 ? t("change") : t("changes"),
          })}
        </p>
        {proposal.identity_warnings.length > 0 ? (
          <p className="text-sm text-warn">{proposal.identity_warnings.join(" ")}</p>
        ) : null}
        {orders.map((order, index) =>
          order ? (
            <label key={index} className="mb-check !items-start">
              <input
                type="checkbox"
                checked={accepted.includes(index)}
                onChange={() => onToggleAccepted(index)}
              />
              <span>
                <strong>
                  {order.name} <Cost price={order.price} />
                </strong>
                <span className="block text-ink-secondary">
                  {String(order.payload.request ?? order.payload.text ?? order.payload.prompt)}
                </span>
              </span>
            </label>
          ) : null
        )}
      </div>
    );
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (instruction.trim() && !loading) onSubmit(instruction);
        }}
      >
        <textarea
          ref={input}
          aria-label={t("What should change?")}
          className="mb-textarea"
          placeholder={t("Make the captions bigger and highlight the numbers")}
          value={instruction}
          disabled={loading}
          onChange={(e) => onInstructionChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
        <button
          type="submit"
          className="mb-btn mt-2 w-full"
          disabled={loading || !instruction.trim()}
        >
          {loading ? t("Working on it...") : t("Preview the edit")}
          {loading ? null : <Cost price={price} />}
        </button>
        {level}
      </form>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error}
        </p>
      ) : null}
      <ul className="mt-6 grid">
        {EXAMPLES.map((example) => (
          <li key={example}>
            <button
              type="button"
              className="min-h-11 w-full border-t border-line py-2.5 text-left text-sm text-ink-secondary hover:text-ink"
              disabled={loading}
              onClick={() => {
                onInstructionChange(example);
                onSubmit(example);
              }}
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
