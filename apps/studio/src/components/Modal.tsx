import React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "@phosphor-icons/react";

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onOpenChange,
  title,
  description,
  children,
}) => (
  <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="mb-modal-overlay" />
      <Dialog.Content
        className="mb-modal"
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex items-start justify-between gap-4">
          <Dialog.Title className="font-display text-lg leading-tight font-semibold tracking-[-0.02em] text-ink">
            {title}
          </Dialog.Title>
          <Dialog.Close className="mb-btn mb-btn-icon -mt-1 -mr-1 shrink-0" aria-label="Close">
            <X size={14} aria-hidden="true" />
          </Dialog.Close>
        </div>
        {description ? (
          <Dialog.Description className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
            {description}
          </Dialog.Description>
        ) : null}
        <div className="mt-5">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);
