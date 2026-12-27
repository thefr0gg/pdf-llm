import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Bilingual } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { Button } from "./button";

interface DialogProps {
  /** Unique on the page; labels the dialog for screen readers. */
  id: string;
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  /** While true, neither the backdrop nor the close button closes the dialog. */
  locked?: boolean;
  /** Show a cross in the corner. */
  closeButton?: boolean;
  role?: "dialog" | "alertdialog";
  className?: string;
  children: ReactNode;
}

export function Dialog({
  id,
  title,
  description,
  onClose,
  locked = false,
  closeButton = false,
  role = "dialog",
  className = "max-w-md",
  children,
}: DialogProps) {
  const heading = (
    <>
      <h2 id={id} className="text-base font-semibold text-ink">
        {title}
      </h2>
      {description && <p className="mt-2 text-sm text-ink-muted">{description}</p>}
    </>
  );
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !locked) onClose();
      }}
    >
      <div
        role={role}
        aria-modal="true"
        aria-labelledby={id}
        className={cn(
          "max-h-[90vh] w-full overflow-y-auto sheet animate-rise p-6 shadow-xl",
          className,
        )}
      >
        {closeButton ? (
          <div className="flex items-start justify-between gap-4">
            <div>{heading}</div>
            <button
              type="button"
              onClick={onClose}
              disabled={locked}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Fermer"
              title="Fermer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          heading
        )}
        {children}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  id: string;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  /** Destructive actions use the danger style. */
  variant?: "primary" | "danger";
  isBusy?: boolean;
  closeButton?: boolean;
  role?: "dialog" | "alertdialog";
}

export function ConfirmDialog({
  confirmLabel,
  onConfirm,
  onCancel,
  variant = "danger",
  isBusy = false,
  ...dialog
}: ConfirmDialogProps) {
  return (
    <Dialog {...dialog} onClose={onCancel} locked={isBusy}>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isBusy}>
          <Bilingual fr="Annuler" en="Cancel" />
        </Button>
        <Button type="button" variant={variant} onClick={onConfirm} isLoading={isBusy}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
