import type { ReactNode } from "react";
import { Loader } from "./loader";

/** A spinner, with what is being waited for when a label is given. */
export function Loading({ label, className = "py-12" }: { label?: ReactNode; className?: string }) {
  return (
    <div
      className={`flex items-center justify-center gap-2 text-sm text-ink-muted ${className}`}
      role="status"
    >
      <Loader size="sm" />
      {label}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-line-dashed py-12 text-center text-sm text-ink-faint">
      {children}
    </p>
  );
}
