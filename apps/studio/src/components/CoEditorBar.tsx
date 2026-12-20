import React, { useEffect, useRef } from "react";
import { AlertTriangle, Check, CornerDownLeft, Wand2, X } from "lucide-react";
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
  { label: "Highlight kata kunci", prompt: "Highlight kata kunci penting di caption" },
  { label: "Tema Daylight", prompt: "Ubah tema video ke editorial daylight terang" },
  { label: "Sembunyikan caption Hook", prompt: "Sembunyikan caption di adegan hook" },
  { label: "Split Compare", prompt: "Ganti template adegan aktif ke split compare" },
  { label: "3 kata / baris", prompt: "Ubah caption menjadi maksimal 3 kata per baris" },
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
      aria-label="AI Co-Editor"
      className="rounded-xl border border-line-strong bg-surface p-3.5"
      style={{ boxShadow: "var(--mb-modal-shadow)" }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Wand2 size={14} strokeWidth={1.75} className="text-accent" />
          <span className="font-display text-xs font-semibold text-ink">AI Co-Editor</span>
          <span className="rounded border border-line bg-inset px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
            {serverOnline ? "Fast Tier · Live" : "Preview Engine"}
          </span>
          <span className="mb-tabular rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent">
            1 cr
          </span>
        </div>
        <button
          type="button"
          aria-label="Close AI Co-Editor"
          onClick={proposal ? onDiscardProposal : onClose}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-elevated hover:text-ink"
        >
          <X size={14} strokeWidth={1.75} />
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
              aria-label="AI Co-Editor instruction"
              placeholder="Perintah edit (mis. Highlight kata kunci, ubah ke Daylight, 3 kata/baris...)"
              value={instruction}
              onChange={(e) => onInstructionChange(e.target.value)}
              disabled={loading}
              className="h-10 flex-1 rounded-md border border-line-strong bg-inset px-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent sm:h-9"
            />
            <button
              type="submit"
              disabled={loading || !instruction.trim()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-accent-deep px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-45 sm:h-9"
            >
              <CornerDownLeft size={13} strokeWidth={1.75} />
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
                className="min-h-[32px] rounded-md border border-line bg-inset px-2.5 text-[11px] text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
              >
                {item.label}
              </button>
            ))}
          </div>

          {errorText ? (
            <div className="rounded-md border border-err/30 bg-err/10 px-3 py-2 text-xs text-err">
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
                <span>Live preview active on canvas</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDiscardProposal}
                className="inline-flex h-9 items-center rounded-md border border-line-strong bg-inset px-3 text-xs font-medium text-ink hover:bg-elevated"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={onApplyProposal}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent-deep px-3.5 text-xs font-semibold text-white hover:opacity-90"
              >
                <Check size={13} strokeWidth={2} />
                <span>
                  Apply Edit
                  {extraMediaCredits > 0 ? ` (+${extraMediaCredits} cr)` : ""}
                </span>
              </button>
            </div>
          </div>

          {proposal.identity_warnings.length > 0 ? (
            <div className="flex items-start gap-2 rounded-md border border-warn/35 bg-warn/10 px-3 py-2 text-xs text-warn">
              <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />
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
                    className="flex items-center justify-between gap-2 rounded-md border border-line bg-inset px-2.5 py-2 text-xs text-ink-secondary"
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
                    <span className="mb-tabular font-mono text-[11px] font-medium text-accent">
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
