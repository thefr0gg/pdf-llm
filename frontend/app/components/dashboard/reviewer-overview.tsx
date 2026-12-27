import { useEffect, useState } from "react";
import { Button, Card, Loader } from "~/components/common";
import { Stamp } from "~/components/stamp";
import { Bilingual } from "~/lib/i18n";
import { formatError } from "~/lib/utils";
import {
  PdfService,
  type PdfReviewOverview,
  type PdfReviewQueueItem,
} from "~/services/pdf.service";

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );

/** A reviewer's desk: what is waiting, and what they have already checked. */
export function ReviewerOverview({
  onOpen,
  onShowQueue,
  onError,
}: {
  onOpen: (item: PdfReviewQueueItem) => void;
  onShowQueue: () => void;
  onError: (message: string) => void;
}) {
  const [overview, setOverview] = useState<PdfReviewOverview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    PdfService.getReviewOverview()
      .then((result) => {
        if (isCurrent) setOverview(result);
      })
      .catch((cause) => {
        if (!isCurrent) return;
        setFailed(true);
        onError(formatError(cause));
      });
    return () => {
      isCurrent = false;
    };
    // onError is a state setter and does not change between renders.
  }, [onError]);

  if (!overview) {
    return failed ? (
      <Card>
        <p className="text-sm text-ink-muted">
          <Bilingual
            fr="Impossible de charger vos vérifications."
            en="Your reviews could not be loaded."
          />
        </p>
      </Card>
    ) : (
      <div className="flex justify-center py-12" role="status">
        <Loader />
      </div>
    );
  }

  const figures = [
    { label: <Bilingual fr="À vérifier" en="Awaiting review" />, value: overview.pending_total },
    {
      label: <Bilingual fr="Vérifiées par vous" en="Verified by you" />,
      value: overview.reviewed_total,
    },
    {
      label: <Bilingual fr="Ces 7 derniers jours" en="In the last 7 days" />,
      value: overview.reviewed_last_7_days,
    },
  ];

  const list = (items: PdfReviewQueueItem[], done: boolean) => (
    <ul className="mt-4 divide-y divide-line-soft border-t border-line-soft">
      {items.map((item) => (
        <li key={item.extraction_id} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-medium text-ink-secondary"
              title={item.original_name}
            >
              {item.original_name}
            </p>
            <p className="text-xs text-ink-faint">
              {item.uploader_name} ·{" "}
              {done && item.reviewed_at
                ? `vérifié le ${formatDate(item.reviewed_at)}`
                : `extrait le ${formatDate(item.extracted_at)}`}
            </p>
          </div>
          {done && (
            <Stamp tone="success" className="hidden sm:inline-block">
              Vérifiée
            </Stamp>
          )}
          <Button
            type="button"
            size="sm"
            variant={done ? "secondary" : "primary"}
            onClick={() => onOpen(item)}
          >
            {done ? (
              <Bilingual fr="Rouvrir" en="Reopen" />
            ) : (
              <Bilingual fr="Vérifier" en="Review" />
            )}
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-5">
      <dl className="sheet grid divide-y divide-line-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {figures.map((figure, index) => (
          <div key={index} className="px-6 py-4">
            <dt className="text-sm text-ink-muted">{figure.label}</dt>
            <dd className="mt-1 font-display text-4xl font-bold">{figure.value}</dd>
          </div>
        ))}
      </dl>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            <Bilingual fr="En attente depuis le plus longtemps" en="Waiting longest" />
          </h2>
          {overview.pending_total > overview.pending.length && (
            <Button type="button" size="sm" variant="secondary" onClick={onShowQueue}>
              <Bilingual fr="Voir toute la file" en="Show the whole queue" />
            </Button>
          )}
        </div>
        {overview.pending.length ? (
          list(overview.pending, false)
        ) : (
          <p className="mt-4 text-sm text-ink-muted">
            <Bilingual fr="Rien à vérifier pour le moment." en="Nothing to review right now." />
          </p>
        )}
      </Card>
      <Card>
        <h2 className="text-base font-semibold">
          <Bilingual fr="Vos dernières vérifications" en="Your latest reviews" />
        </h2>
        {overview.reviewed.length ? (
          list(overview.reviewed, true)
        ) : (
          <p className="mt-4 text-sm text-ink-muted">
            <Bilingual
              fr="Les documents que vous vérifiez apparaîtront ici."
              en="Documents you verify will appear here."
            />
          </p>
        )}
      </Card>
    </div>
  );
}
