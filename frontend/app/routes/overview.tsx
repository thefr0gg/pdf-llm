import { useState } from "react";
import { useNavigate } from "react-router";
import { Card, Loading, PageHeader } from "~/components/ui";
import { ExtractionDetails } from "~/features/documents/extraction-details";
import { PdfPreviewButton } from "~/features/documents/pdf-preview";
import { useExtractionHistory } from "~/features/documents/use-extraction-history";
import { AdminOverview } from "~/features/overview/admin-overview";
import { PdfSummary } from "~/features/overview/pdf-summary";
import { ReviewerOverview } from "~/features/overview/reviewer-overview";
import { useOverview } from "~/features/overview/use-overview";
import { UserOverview } from "~/features/overview/user-overview";
import { useSession } from "~/features/session/session";
import { Bilingual } from "~/lib/i18n";
import type { PdfOverviewItem } from "~/services/pdf.service";
import { pageTitle } from "~/lib/page-title";

export const meta = () => pageTitle("Vue générale");

/** What it shows depends on the role; opening a document replaces it. */
export default function OverviewRoute() {
  const { isAdmin, isReviewer } = useSession();
  const navigate = useNavigate();
  const state = useOverview(!isReviewer);
  const history = useExtractionHistory();
  const [opened, setOpened] = useState<PdfOverviewItem | null>(null);

  const open = async (pdf: PdfOverviewItem) => {
    setOpened(pdf);
    if (!(await history.load(pdf.id))) setOpened(null);
  };

  const content = () => {
    if (opened) {
      const extractions = history.byPdf[opened.id] ?? [];
      return (
        <div className="space-y-5">
          {isAdmin && <PdfSummary pdf={opened} latest={extractions[0]} />}
          <Card>
            <h2 className="text-base font-semibold text-ink">
              <Bilingual fr="Données d’extraction" en="Extraction data" />
            </h2>
            {history.loadingId === opened.id ? (
              <Loading
                className="border-t border-line-soft py-12"
                label={
                  <Bilingual
                    fr="Chargement des données d’extraction..."
                    en="Loading extraction data..."
                  />
                }
              />
            ) : extractions.length ? (
              <div className="mt-4 space-y-4 border-t border-line-soft pt-4">
                {extractions.map((extraction, index) => (
                  <ExtractionDetails
                    key={extraction.id}
                    extraction={extraction}
                    // The details card above already shows the latest one.
                    hideVerification={isAdmin && index === 0}
                    fallbackPdfSizeBytes={opened.size_bytes}
                    title={<Bilingual fr="Résultat de l’extraction" en="Extraction result" />}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-4 border-t border-line-soft py-8 text-center text-sm text-ink-faint">
                <Bilingual
                  fr="Aucun résultat d’extraction enregistré pour ce PDF."
                  en="No saved extraction result for this PDF."
                />
              </p>
            )}
          </Card>
        </div>
      );
    }
    if (isReviewer) {
      return (
        <ReviewerOverview
          onOpen={(item) => navigate("/review", { state: { open: item } })}
          onShowQueue={() => navigate("/review")}
        />
      );
    }
    if (isAdmin) {
      return (
        <AdminOverview
          state={state}
          onOpen={(pdf) => void open(pdf)}
          onUpload={() => navigate("/documents")}
        />
      );
    }
    return (
      <UserOverview
        overview={state.overview}
        isLoading={state.isLoading}
        search={state.search}
        offset={state.offset}
        onSearchChange={state.setSearch}
        onOffsetChange={state.setOffset}
        onOpen={(pdf) => void open(pdf)}
        onUpload={() => navigate("/documents")}
      />
    );
  };

  return (
    <>
      <PageHeader
        title={opened?.original_name ?? <Bilingual fr="Vue générale" en="Overview" />}
        back={
          opened
            ? {
                label: <Bilingual fr="Retour à la vue générale" en="Back to overview" />,
                onClick: () => setOpened(null),
              }
            : undefined
        }
        action={
          opened && (
            <PdfPreviewButton key={opened.id} pdfId={opened.id} name={opened.original_name} />
          )
        }
      />
      {content()}
    </>
  );
}
