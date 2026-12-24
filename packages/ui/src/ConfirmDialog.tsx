import React, { useState } from "react";
import { Modal } from "./Modal.js";

/** Asks before something is gone for good. Stays open with the reason when it fails. */
export const ConfirmDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  action: string;
  onConfirm: () => Promise<void>;
}> = ({ open, onOpenChange, title, body, action, onConfirm }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        setError(null);
        onOpenChange(next);
      }}
      title={title}
      description={body}
    >
      {error ? (
        <p role="alert" className="mb-4 text-sm text-err">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="mb-btn mb-btn-lg" onClick={() => onOpenChange(false)}>
          Keep it
        </button>
        <button
          type="button"
          className="mb-btn mb-btn-lg mb-btn-danger"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {busy ? "Deleting..." : action}
        </button>
      </div>
    </Modal>
  );
};
