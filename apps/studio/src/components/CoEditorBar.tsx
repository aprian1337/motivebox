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
    <div className="mb-coeditor-panel" role="region" aria-label="AI Co-Editor">
      <div className="mb-coeditor-header">
        <div className="mb-coeditor-title-row">
          <Wand2 size={14} strokeWidth={1.75} style={{ color: "var(--mb-brand-primary-text)" }} />
          <span className="mb-coeditor-title">AI Co-Editor</span>
          <span className="mb-badge">
            {serverOnline ? "Fast Tier · Live" : "Preview Engine"}
          </span>
          <span className="mb-cost-chip">1 cr</span>
        </div>
        <button
          type="button"
          className="mb-micro-icon-btn"
          aria-label="Close AI Co-Editor"
          onClick={proposal ? onDiscardProposal : onClose}
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </div>

      {!proposal ? (
        <>
          <form
            className="mb-coeditor-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (instruction.trim() && !loading) onSubmit();
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className="mb-input"
              aria-label="AI Co-Editor instruction"
              placeholder="Perintah edit (mis. Highlight kata kunci, ubah ke Daylight, 3 kata/baris...)"
              value={instruction}
              onChange={(e) => onInstructionChange(e.target.value)}
              disabled={loading}
            />
            <button
              type="submit"
              className="mb-btn mb-btn-primary"
              disabled={loading || !instruction.trim()}
            >
              <CornerDownLeft size={13} strokeWidth={1.75} />
              <span>{loading ? "Drafting..." : "Preview Diff"}</span>
            </button>
          </form>

          <div className="mb-coeditor-chips">
            {QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                className="mb-prompt-chip"
                disabled={loading}
                onClick={() => {
                  onInstructionChange(item.prompt);
                  onSubmit(item.prompt);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {errorText ? <div className="mb-coeditor-error">{errorText}</div> : null}
        </>
      ) : (
        <div className="mb-coeditor-diff">
          <div className="mb-coeditor-diff-summary">
            <div>
              <div className="mb-coeditor-summary-text">{proposal.summary_id}</div>
              <div className="mb-coeditor-meta-line">
                <span className="mb-mono">{proposal.applied_patches.length} JSON patches</span>
                <span>·</span>
                <span>Live preview active on canvas</span>
              </div>
            </div>
            <div className="mb-coeditor-diff-actions">
              <button
                type="button"
                className="mb-btn mb-btn-sm"
                onClick={onDiscardProposal}
              >
                Discard
              </button>
              <button
                type="button"
                className="mb-btn mb-btn-primary mb-btn-sm"
                onClick={onApplyProposal}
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
            <div className="mb-coeditor-warning">
              <AlertTriangle size={13} strokeWidth={1.75} />
              <span>{proposal.identity_warnings.join(" ")}</span>
            </div>
          ) : null}

          {proposal.deferred_media_jobs.length > 0 ? (
            <div className="mb-coeditor-media-list">
              {proposal.deferred_media_jobs.map((job, idx) => {
                const checked = selectedMediaIndices.includes(idx);
                return (
                  <label key={`${job.kind}-${job.scene_id ?? idx}`} className="mb-check-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleMediaIndex(idx)}
                    />
                    <span className="mb-check-label">
                      Queue {job.kind === "scene_regen" ? "visual regeneration" : "voice regeneration"}
                      {job.scene_id ? ` (${job.scene_id})` : ""}
                    </span>
                    <span className="mb-cost-chip">+{job.estimated_credits} cr</span>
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
