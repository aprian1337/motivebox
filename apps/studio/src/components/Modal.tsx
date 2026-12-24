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
          <Dialog.Title className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
            {title}
          </Dialog.Title>
          <Dialog.Close className="mb-icon-btn -mr-2" aria-label="Close">
            <X size={18} aria-hidden="true" />
          </Dialog.Close>
        </div>
        {description ? (
          <Dialog.Description className="mt-2 text-[15px] leading-relaxed text-ink-secondary">
            {description}
          </Dialog.Description>
        ) : null}
        <div className="mt-6">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);
