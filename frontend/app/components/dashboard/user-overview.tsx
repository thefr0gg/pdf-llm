import { Button, Card, Input, Loader } from "~/components/common";
import { Stamp } from "~/components/stamp";
import { Bilingual } from "~/lib/i18n";
import type { PdfOverviewItem, PdfOverviewResponse } from "~/services/pdf.service";

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );

function Status({ status }: { status: PdfOverviewItem["status"] }) {
  if (status === "verified") return <Stamp tone="success">Vérifiée</Stamp>;
  if (status === "pending") return <Stamp>En attente</Stamp>;
  return (
    <span className="text-xs text-ink-muted">
      <Bilingual fr="Non extrait" en="Not extracted" />
    </span>
  );
}

/** A user's own documents and where each one stands. */
export function UserOverview({
  overview,
  isLoading,
  search,
  offset,
  onSearchChange,
  onOffsetChange,
  onOpen,
  onUpload,
}: {
  overview: PdfOverviewResponse | null;
  isLoading: boolean;
  search: string;
  offset: number;
  onSearchChange: (search: string) => void;
  onOffsetChange: (offset: number) => void;
  onOpen: (pdf: PdfOverviewItem) => void;
  onUpload: () => void;
}) {
  const counts = overview?.status_counts;
  const figures = [
    { label: <Bilingual fr="Vos documents" en="Your documents" />, value: overview?.total },
    {
      label: <Bilingual fr="En attente de vérification" en="Awaiting review" />,
      value: counts?.pending,
    },
    { label: <Bilingual fr="Vérifiés" en="Verified" />, value: counts?.verified },
    { label: <Bilingual fr="À extraire" en="Not extracted yet" />, value: counts?.not_extracted },
  ];
  const pageSize = overview?.limit ?? 10;
  const filteredTotal = overview?.filtered_total ?? 0;

  return (
    <div className="space-y-5">
      <dl className="sheet grid grid-cols-2 lg:grid-cols-4">
        {figures.map((figure, index) => (
          <div key={index} className="px-6 py-4">
            <dt className="text-sm text-ink-muted">{figure.label}</dt>
            <dd className="mt-1 font-display text-4xl font-bold">{figure.value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            <Bilingual fr="Vos documents récents" en="Your recent documents" />
          </h2>
          <Button type="button" size="sm" onClick={onUpload}>
            <Bilingual fr="Téléverser un PDF" en="Upload a PDF" />
          </Button>
        </div>
        {((overview?.total ?? 0) > pageSize || search) && (
          <div className="mt-4 max-w-md">
            <Input
              label={<Bilingual fr="Rechercher un PDF" en="Search PDFs" />}
              type="search"
              maxLength={255}
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </div>
        )}
        {isLoading ? (
          <div className="mt-6 flex justify-center" role="status">
            <Loader size="sm" />
          </div>
        ) : !overview?.items.length ? (
          <p className="mt-4 text-sm text-ink-muted">
            {search ? (
              <Bilingual
                fr="Aucun PDF ne correspond à cette recherche."
                en="No PDFs match your search."
              />
            ) : (
              <Bilingual
                fr="Vous n’avez pas encore téléversé de document."
                en="You have not uploaded a document yet."
              />
            )}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line-soft border-t border-line-soft">
            {overview.items.map((pdf) => (
              <li key={pdf.id}>
                <button
                  type="button"
                  onClick={() => onOpen(pdf)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-2 py-3 text-left hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink-secondary">
                      {pdf.original_name}
                    </span>
                    <time className="block text-xs text-ink-faint" dateTime={pdf.created_at}>
                      {formatDate(pdf.created_at)}
                    </time>
                  </span>
                  <span className="shrink-0">
                    <Status status={pdf.status} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {filteredTotal > pageSize && (
          <div className="flex items-center justify-end gap-2 pt-4">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isLoading || offset === 0}
              onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
            >
              <Bilingual fr="Précédent" en="Previous" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isLoading || offset + pageSize >= filteredTotal}
              onClick={() => onOffsetChange(offset + pageSize)}
            >
              <Bilingual fr="Suivant" en="Next" />
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
