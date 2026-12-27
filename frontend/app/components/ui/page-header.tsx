import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

interface PageHeaderProps {
  title: ReactNode;
  /** Shown above the title when the page is showing something inside it. */
  back?: { label: ReactNode; onClick: () => void };
  action?: ReactNode;
}

/** The heading of a page, over the double rule. */
export function PageHeader({ title, back, action }: PageHeaderProps) {
  return (
    <div className="title-rule mb-8 flex flex-wrap items-end justify-between gap-3 pb-3">
      <div className={back ? "flex flex-col items-start gap-3" : "flex items-end gap-3"}>
        {back && (
          <button
            type="button"
            onClick={back.onClick}
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {back.label}
          </button>
        )}
        <h1 className="min-w-0 break-words text-3xl font-bold text-ink">{title}</h1>
      </div>
      {action}
    </div>
  );
}
