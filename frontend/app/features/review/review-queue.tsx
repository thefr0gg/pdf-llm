import { Stamp } from "~/components/stamp";
import { Button, Card, Loader } from "~/components/ui";
import { formatDateTime } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { PdfReviewQueueItem } from "~/services/pdf.service";

interface Props {
  /** Null while loading. */
  queue: PdfReviewQueueItem[] | null;
  showReviewed: boolean;
  onToggleReviewed: () => void;
  onOpen: (item: PdfReviewQueueItem) => void;
}

/** Extractions awaiting review, or the ones already verified. */
export function ReviewQueue({ queue, showReviewed, onToggleReviewed, onOpen }: Props) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">
          {showReviewed ? (
            <Bilingual fr="Extractions vérifiées" en="Verified extractions" />
          ) : (
            <Bilingual fr="À vérifier" en="Awaiting review" />
          )}
        </h2>
        <Button type="button" size="sm" variant="secondary" onClick={onToggleReviewed}>
          {showReviewed ? (
            <Bilingual fr="Voir la file d’attente" en="Show queue" />
          ) : (
            <Bilingual fr="Voir les vérifiées" en="Show verified" />
          )}
        </Button>
      </div>
      {queue === null ? (
        <div className="mt-6 flex justify-center">
          <Loader />
        </div>
      ) : queue.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">
          <Bilingual fr="Aucune extraction." en="No extractions." />
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line-soft border-t border-line-soft">
          {queue.map((item) => (
            <li key={item.extraction_id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-secondary">
                  {item.original_name}
                </p>
                <p className="text-xs text-ink-faint">
                  {item.uploader_name} · {formatDateTime(item.extracted_at)}
                  {item.reviewed_by && ` · vérifié par ${item.reviewed_by}`}
                </p>
              </div>
              {item.reviewed_at && (
                <Stamp tone="success" className="hidden sm:inline-block">
                  Vérifiée
                </Stamp>
              )}
              <Button
                type="button"
                size="sm"
                variant={item.reviewed_at ? "secondary" : "primary"}
                onClick={() => onOpen(item)}
              >
                {item.reviewed_at ? (
                  <Bilingual fr="Modifier" en="Edit" />
                ) : (
                  <Bilingual fr="Vérifier" en="Review" />
                )}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
