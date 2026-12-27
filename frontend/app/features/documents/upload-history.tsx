import { EmptyState, Input, Loader } from "~/components/ui";
import { formatDateTime } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { UploadedPdf } from "~/services/pdf.service";

interface Props {
  documents: UploadedPdf[];
  openingId: string | null;
  onOpen: (pdf: UploadedPdf) => void;
  search: string;
  onSearchChange: (search: string) => void;
}

/** Every PDF the caller has uploaded, newest first. */
export function UploadHistory({ documents, openingId, onOpen, search, onSearchChange }: Props) {
  if (documents.length === 0) {
    return (
      <EmptyState>
        <Bilingual fr="Aucun historique de téléversement." en="No upload history." />
      </EmptyState>
    );
  }

  const wanted = search.trim().toLowerCase();
  const matches = documents
    .filter((pdf) => pdf.original_name.toLowerCase().includes(wanted))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return (
    <>
      <div className="mb-5 max-w-md">
        <Input
          label={<Bilingual fr="Rechercher un PDF" en="Search PDFs" />}
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Rechercher par nom de fichier"
        />
      </div>
      {matches.length === 0 ? (
        <EmptyState>
          <Bilingual
            fr="Aucun PDF ne correspond à cette recherche."
            en="No PDFs match your search."
          />
        </EmptyState>
      ) : (
        <div className="divide-y divide-line-soft border-t border-line-soft">
          {matches.map((pdf) => (
            <button
              key={pdf.id}
              type="button"
              disabled={openingId !== null}
              onClick={() => onOpen(pdf)}
              className="flex w-full items-center justify-between gap-4 px-3 py-4 text-left transition-colors hover:bg-surface-subtle disabled:cursor-wait disabled:opacity-60"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink-secondary">
                  {pdf.original_name}
                </span>
                <time className="mt-1 block text-xs text-ink-faint" dateTime={pdf.created_at}>
                  {formatDateTime(pdf.created_at)}
                </time>
              </span>
              {openingId === pdf.id && <Loader size="sm" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
