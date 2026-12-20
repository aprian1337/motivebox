import React, { useEffect, useRef } from "react";
import {
  Check,
  GitDiff,
  KeyReturn,
  Warning,
  X,
} from "@phosphor-icons/react";
import type { CoEditorProposeResponse } from "../lib/api.js";

export interface CoEditorBarProps {
  open: boolean;
  instruction: string;
  onInstructionChange: (value: string) => void;
  onSubmit: (promptOverride?: string) => void;
  onClose: () => void;
  loading: boolean;
  serverOnline: boolean;
  proposal: CoEditorProposeResponse | null;
  selectedMediaIndices: number[];
  onToggleMediaIndex: (idx: number) => void;
  onApplyProposal: () => void;
  onDiscardProposal: () => void;
  errorText: string | null;
}

const QUICK_PROMPTS: Array<{ label: string; prompt: string }> = [
  { label: "Highlight key words", prompt: "Highlight key words in the captions" },
  { label: "Daylight theme", prompt: "Switch video theme to bright editorial daylight" },
  { label: "Hide hook captions", prompt: "Hide captions on the opening hook scene" },
  { label: "Split compare", prompt: "Change active scene template to split compare" },
  { label: "3 words / line", prompt: "Limit captions to 3 words per line" },
];

export const CoEditorBar: React.FC<CoEditorBarProps> = ({
  open,
  instruction,
  onInstructionChange,
  onSubmit,
  onClose,
  loading,
  serverOnline,
  proposal,
  selectedMediaIndices,
  onToggleMediaIndex,
  onApplyProposal,
  onDiscardProposal,
  errorText,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !proposal) {
      inputRef.current?.focus();
    }
  }, [open, proposal]);

  if (!open && !proposal) return null;

  const extraMediaCredits = proposal
    ? proposal.deferred_media_jobs.reduce(
        (sum, job, idx) => (selectedMediaIndices.includes(idx) ? sum + job.estimated_credits : sum),
        0
      )
    : 0;

  return (
    <div
      role="region"
      aria-label="Cmd+K Co-Editor"
      className="mb-glass rounded-md p-3.5"
      style={{ boxShadow: "var(--mb-modal-shadow)" }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <GitDiff size={15} className="text-accent-text" aria-hidden="true" />
          <span className="font-display text-xs font-semibold text-ink">Cmd+K Patch Co-Editor</span>
          <span className="rounded-sm border border-line bg-inset px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
            {serverOnline ? "Fast Tier · Live" : "Local Dry-Run"}
          </span>
          <span className="mb-tabular rounded-sm bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-text">
            1 cr
          </span>
        </div>
        <button
          type="button"
          aria-label="Close Co-Editor"
          onClick={proposal ? onDiscardProposal : onClose}
          className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary hover:bg-elevated hover:text-ink"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {!proposal ? (
        <div className="mt-3 space-y-2.5">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (instruction.trim() && !loading) onSubmit();
            }}
          >
            <input
              ref={inputRef}
              type="text"
              aria-label="Co-Editor instruction"
              placeholder="Describe a targeted patch (e.g. Highlight key words, switch to Daylight, 3 words/line)"
              value={instruction}
              onChange={(e) => onInstructionChange(e.target.value)}
              disabled={loading}
              className="h-10 flex-1 rounded border border-line-strong bg-inset px-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent sm:h-9"
            />
            <button
              type="submit"
              disabled={loading || !instruction.trim()}
              className="mb-cta-primary inline-flex h-10 items-center justify-center gap-1.5 px-4 text-xs disabled:opacity-45 sm:h-9"
            >
              <KeyReturn size={14} aria-hidden="true" />
              <span>{loading ? "Drafting..." : "Preview Diff"}</span>
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={loading}
                onClick={() => {
                  onInstructionChange(item.prompt);
                  onSubmit(item.prompt);
                }}
                className="min-h-[32px] rounded-sm border border-line bg-inset px-2.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
              >
                {item.label}
              </button>
            ))}
          </div>

          {errorText ? (
            <div className="rounded-sm border border-err/35 bg-err/10 px-3 py-2 text-xs text-err">
              {errorText}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="text-xs font-semibold text-ink">{proposal.summary_id}</div>
              <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-ink-muted">
                <span className="mb-tabular">{proposal.applied_patches.length} JSON patches</span>
                <span>·</span>
                <span>Dry-run active on canvas</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDiscardProposal}
                className="inline-flex h-9 items-center rounded-sm border border-line-strong bg-inset px-3 text-xs font-medium text-ink hover:bg-elevated"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={onApplyProposal}
                className="mb-cta-primary inline-flex h-9 items-center gap-1.5 px-3.5 text-xs"
              >
                <Check size={13} weight="bold" aria-hidden="true" />
                <span>
                  Apply Patch
                  {extraMediaCredits > 0 ? ` (+${extraMediaCredits} cr)` : ""}
                </span>
              </button>
            </div>
          </div>

          {proposal.identity_warnings.length > 0 ? (
            <div className="flex items-start gap-2 rounded-sm border border-warn/35 bg-warn/10 px-3 py-2 text-xs text-warn">
              <Warning size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{proposal.identity_warnings.join(" ")}</span>
            </div>
          ) : null}

          {proposal.deferred_media_jobs.length > 0 ? (
            <div className="space-y-1.5 border-t border-line pt-2.5">
              {proposal.deferred_media_jobs.map((job, idx) => {
                const checked = selectedMediaIndices.includes(idx);
                return (
                  <label
                    key={`${job.kind}-${job.scene_id ?? idx}`}
                    className="flex items-center justify-between gap-2 rounded-sm border border-line bg-inset px-2.5 py-2 text-xs text-ink-secondary"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleMediaIndex(idx)}
                      />
                      <span>
                        Queue {job.kind === "scene_regen" ? "visual regeneration" : "voice regeneration"}
                        {job.scene_id ? ` (${job.scene_id})` : ""}
                      </span>
                    </span>
                    <span className="mb-tabular font-mono text-[11px] font-semibold text-accent-text">
                      +{job.estimated_credits} cr
                    </span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
