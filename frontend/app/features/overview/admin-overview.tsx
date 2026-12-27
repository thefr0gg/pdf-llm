import { useState } from "react";
import { Button, Card, ConfirmDialog, Input, Loading } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { formatCount, formatFileSize } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import { PdfService, type PdfOverviewItem } from "~/services/pdf.service";
import { UploadsByUser } from "./uploads-by-user";
import { UploadsTable } from "./uploads-table";
import type { OverviewState } from "./use-overview";

interface Props {
  state: OverviewState;
  onOpen: (pdf: PdfOverviewItem) => void;
  onUpload: () => void;
}

/** Everyone's documents, with totals. For administrators. */
export function AdminOverview({ state, onOpen, onUpload }: Props) {
  const notify = useNotify();
  const [toDelete, setToDelete] = useState<PdfOverviewItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const { overview, isLoading, search, uploaderId, offset, pageSize } = state;

  const total = overview?.filtered_total ?? overview?.total ?? 0;
  const hasFilters = Boolean(search.trim() || uploaderId);
  const clearFilters = () => {
    state.setSearch("");
    state.setUploaderId("");
  };

  const remove = async (pdf: PdfOverviewItem) => {
    setIsDeleting(true);
    notify.clear();
    try {
      await PdfService.delete(pdf.id);
      notify.success("PDF supprimé.");
      state.reloadAfterDelete();
    } catch (cause) {
      notify.failure(cause);
    } finally {
      setToDelete(null);
      setIsDeleting(false);
    }
  };

  const clearButton = (className?: string) => (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className={className}
      onClick={clearFilters}
    >
      <Bilingual fr="Effacer les filtres" en="Clear filters" />
    </Button>
  );

  return (
    <>
      <div className="space-y-5">
        <dl className="sheet grid divide-y divide-line-soft sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="px-6 py-4">
            <dt className="text-sm text-ink-muted">
              <Bilingual fr="Documents PDF" en="PDF documents" />
            </dt>
            <dd className="mt-1 font-display text-4xl font-bold">
              {formatCount(overview?.total ?? null)}
            </dd>
          </div>
          <div className="px-6 py-4">
            <dt className="text-sm text-ink-muted">
              <Bilingual fr="Espace utilisé" en="Storage used" />
            </dt>
            <dd className="mt-1 font-display text-4xl font-bold">
              {formatFileSize(overview?.total_size_bytes)}
            </dd>
          </div>
        </dl>

        <UploadsByUser uploads={overview?.uploads_by_user ?? []} isLoading={isLoading} />

        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">
              <Bilingual fr="Documents téléversés" en="Uploaded PDFs" />
            </h2>
          </div>
          <div className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
            <Input
              label={<Bilingual fr="Rechercher un PDF" en="Search PDFs" />}
              type="search"
              maxLength={255}
              value={search}
              className="h-10 px-3 py-0 text-base leading-6"
              onChange={(event) => state.setSearch(event.target.value)}
            />
            <label className="block text-sm font-medium text-ink-muted">
              <span className="mb-1 block">
                <Bilingual fr="Téléversé par" en="Uploaded by" />
              </span>
              <select
                value={uploaderId}
                onChange={(event) => state.setUploaderId(event.target.value)}
                className="h-10 w-full rounded-lg border border-line-card bg-surface-raised px-3 py-0 text-base leading-6 text-ink transition-all duration-200 hover:border-line-hover hover:shadow-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
              >
                <option value="">Tous les utilisateurs</option>
                {(overview?.uploads_by_user ?? []).map((uploader) => (
                  <option key={uploader.user_id} value={uploader.user_id}>
                    {uploader.is_admin ? "Admin" : uploader.display_name}
                  </option>
                ))}
              </select>
            </label>
            {hasFilters && <div className="flex items-end">{clearButton()}</div>}
          </div>

          {isLoading ? (
            <Loading className="border-t border-line-soft py-8" />
          ) : total === 0 ? (
            <div className="mt-5 border-t border-line-soft py-8 text-center">
              <p className="text-sm text-ink-muted">
                <Bilingual
                  fr={
                    hasFilters
                      ? "Aucun PDF ne correspond à ces filtres."
                      : "Aucun PDF téléversé pour le moment."
                  }
                  en={hasFilters ? "No PDFs match these filters." : "No PDFs uploaded yet."}
                />
              </p>
              {hasFilters ? (
                clearButton("mt-4")
              ) : (
                <Button type="button" className="mt-4" onClick={onUpload}>
                  <Bilingual fr="Téléverser un PDF" en="Upload a PDF" />
                </Button>
              )}
            </div>
          ) : (
            <>
              <UploadsTable items={overview?.items ?? []} onOpen={onOpen} onDelete={setToDelete} />
              <Pagination
                offset={offset}
                pageSize={pageSize}
                total={total}
                onChange={state.setOffset}
              />
            </>
          )}
        </Card>
      </div>
      {toDelete && (
        <ConfirmDialog
          id="delete-overview-pdfs-title"
          title={<Bilingual fr="Supprimer le PDF ?" en="Delete this PDF?" />}
          description={
            <Bilingual
              fr="Cette action supprime définitivement le fichier PDF et ses données d’extraction."
              en="This permanently deletes the PDF file and its extraction data."
            />
          }
          confirmLabel={<Bilingual fr="Supprimer" en="Delete" />}
          isBusy={isDeleting}
          onConfirm={() => void remove(toDelete)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}

function Pagination({
  offset,
  pageSize,
  total,
  onChange,
}: {
  offset: number;
  pageSize: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + pageSize, total);
  const page = Math.floor(offset / pageSize) + 1;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const buttonClass =
    "rounded-md border border-brand-strong bg-brand text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
      <p className="text-sm text-ink-muted">
        <Bilingual
          fr={`Affichage ${first}–${last} sur ${total}`}
          en={`Showing ${first}–${last} of ${total}`}
        />
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className={buttonClass}
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - pageSize))}
        >
          <Bilingual fr="Précédent" en="Previous" />
        </Button>
        <span className="text-sm text-ink-muted">
          <Bilingual fr={`Page ${page} sur ${pages}`} en={`Page ${page} of ${pages}`} />
        </span>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className={buttonClass}
          disabled={offset + pageSize >= total}
          onClick={() => onChange(offset + pageSize)}
        >
          <Bilingual fr="Suivant" en="Next" />
        </Button>
      </div>
    </div>
  );
}
