import { AdminBadge, Card, Loading } from "~/components/ui";
import { formatCount } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { PdfUploadsByUser } from "~/services/pdf.service";

/** A bar per uploader, relative to the one with the most. */
export function UploadsByUser({
  uploads,
  isLoading,
}: {
  uploads: PdfUploadsByUser[];
  isLoading: boolean;
}) {
  const most = Math.max(1, ...uploads.map((item) => item.upload_count));

  return (
    <Card>
      <h2 className="text-base font-semibold">
        <Bilingual fr="Téléversements par utilisateur" en="PDF uploads by user" />
      </h2>
      {isLoading ? (
        <Loading className="border-t border-line-soft py-8" />
      ) : uploads.length ? (
        <div className="mt-4 max-h-64 space-y-3 overflow-y-auto border-t border-line-soft pt-4">
          {uploads.map((item) => (
            <div
              key={item.user_id}
              className="grid grid-cols-[minmax(7rem,12rem)_1fr_auto] items-center gap-3"
            >
              <span
                className="truncate text-sm text-ink-secondary"
                title={item.is_admin ? "Admin" : item.display_name}
              >
                {item.is_admin ? <AdminBadge /> : item.display_name}
              </span>
              <div
                className="h-3 overflow-hidden rounded-full bg-surface-track"
                role="img"
                aria-label={`${item.upload_count} PDFs uploaded by ${item.is_admin ? "admin" : item.display_name}`}
              >
                <div
                  className="h-full rounded-full bg-brand-strong"
                  style={{ width: `${(item.upload_count / most) * 100}%` }}
                />
              </div>
              <span className="min-w-8 text-right text-sm font-medium text-ink-secondary">
                {formatCount(item.upload_count)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 border-t border-line-soft py-8 text-center text-sm text-ink-faint">
          <Bilingual fr="Aucun téléversement pour le moment." en="No uploads yet." />
        </p>
      )}
    </Card>
  );
}
