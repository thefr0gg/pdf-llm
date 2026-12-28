import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { Card, EmptyState, Loading, PageHeader } from "~/components/ui";
import { DocumentList } from "~/features/documents/document-list";
import { ExtractionDetails } from "~/features/documents/extraction-details";
import { PdfPreviewButton } from "~/features/documents/pdf-preview";
import { UploadHistory } from "~/features/documents/upload-history";
import { useUploads } from "~/features/documents/uploads-session";
import { useDocuments } from "~/features/documents/use-documents";
import { useExtractionHistory } from "~/features/documents/use-extraction-history";
import { useNotify } from "~/features/session/notifications";
import { useSession } from "~/features/session/session";
import { Bilingual } from "~/lib/i18n";
import { PdfService, type UploadedPdf } from "~/services/pdf.service";
import { pageTitle } from "~/lib/page-title";

export const meta = () => pageTitle("Documents");

export default function DocumentsRoute() {
  // Reviewers upload nothing of their own.
  return useSession().isReviewer ? <Navigate to="/overview" replace /> : <DocumentsPage />;
}

/**
 * Three views in one page: this visit's uploads, the whole upload history, and
 * the result of one PDF opened from either of them.
 */
function DocumentsPage() {
  const notify = useNotify();
  const files = useDocuments();
  const history = useExtractionHistory();
  const { extraction, lastResult } = useUploads();
  const [showHistory, setShowHistory] = useState(false);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  // An extraction may finish while its saved results are on screen.
  const addResult = history.add;
  useEffect(() => {
    if (lastResult) addResult(lastResult.pdfId, lastResult.result);
  }, [lastResult, addResult]);

  const nameOf = (id: string | null) => files.documents.find((pdf) => pdf.id === id)?.original_name;

  const open = async (pdf: UploadedPdf) => {
    setOpenId(pdf.id);
    if (!(await history.load(pdf.id))) setOpenId(null);
  };

  const remove = async (id: string) => {
    if (!(await files.remove(id))) return;
    history.forget(id);
    if (openId === id) setOpenId(null);
  };

  const back = () => {
    if (openId) {
      setOpenId(null);
    } else {
      setShowHistory(false);
      setSearch("");
    }
  };

  const title = openId ? (
    (nameOf(openId) ?? <Bilingual fr="Résultat d’extraction" en="Extraction result" />)
  ) : showHistory ? (
    <Bilingual fr="Historique des téléversements" en="Upload history" />
  ) : (
    <Bilingual fr="Documents" en="Documents" />
  );

  const backLabel = openId ? (
    <Bilingual
      fr={showHistory ? "Retour à l’historique" : "Retour aux PDF"}
      en={showHistory ? "Back to upload history" : "Back to PDFs"}
    />
  ) : (
    <Bilingual fr="Retour aux téléversements" en="Back to uploads" />
  );

  const result = () => {
    if (!openId) return null;
    if (history.loadingId === openId) {
      return (
        <Loading
          label={
            showHistory ? (
              <Bilingual
                fr="Chargement des résultats enregistrés..."
                en="Loading saved results..."
              />
            ) : (
              <Bilingual
                fr="Récupération du résultat enregistré..."
                en="Fetching saved result..."
              />
            )
          }
        />
      );
    }
    const saved = history.byPdf[openId] ?? [];
    const size = files.documents.find((pdf) => pdf.id === openId)?.size_bytes;
    if (saved.length === 0) {
      return (
        <EmptyState>
          {showHistory ? (
            <Bilingual
              fr="Aucun résultat enregistré pour ce PDF."
              en="No saved results for this PDF."
            />
          ) : (
            <Bilingual
              fr="Aucun résultat d’extraction enregistré pour ce PDF."
              en="No saved extraction result for this PDF."
            />
          )}
        </EmptyState>
      );
    }
    // Opened from this visit's uploads, only the latest result is shown.
    if (!showHistory) {
      return (
        <ExtractionDetails
          extraction={saved[0]}
          fallbackPdfSizeBytes={size}
          title={<Bilingual fr="Résultat de l’analyse LLM" en="LLM analysis result" />}
        />
      );
    }
    return (
      <div className="space-y-4">
        {saved.map((item) => (
          <ExtractionDetails
            key={item.id}
            extraction={item}
            fallbackPdfSizeBytes={size}
            title={<Bilingual fr="Résultat de l’extraction" en="Extraction result" />}
            unavailableOcrData={
              <Bilingual
                fr="Les données OCR brutes ne sont pas disponibles pour cette ancienne extraction."
                en="Raw OCR data is unavailable for this older extraction."
              />
            }
          />
        ))}
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title={title}
        back={showHistory || openId ? { label: backLabel, onClick: back } : undefined}
        action={
          openId && <PdfPreviewButton key={openId} pdfId={openId} name={nameOf(openId) ?? "PDF"} />
        }
      />
      <Card>
        {files.isLoading ? (
          <Loading />
        ) : openId ? (
          result()
        ) : showHistory ? (
          <UploadHistory
            documents={files.documents}
            openingId={history.loadingId}
            onOpen={(pdf) => void open(pdf)}
            search={search}
            onSearchChange={setSearch}
          />
        ) : (
          <DocumentList
            documents={files.sessionDocuments}
            uploadLimit={files.uploadLimit}
            isLimitLoaded={files.isLimitLoaded}
            isUploading={files.isUploading}
            extractingId={extraction.extractingId}
            extractingName={nameOf(extraction.extractingId)}
            isBatch={extraction.isBatch}
            batch={extraction.batch}
            progress={extraction.progress}
            openingId={history.loadingId}
            onUpload={(selected) => void files.upload(selected)}
            onExtract={(pdf) => void extraction.extract(pdf)}
            onExtractAll={() => void extraction.extractAll(files.sessionDocuments)}
            onOpen={(pdf) => void open(pdf)}
            onShowHistory={() => {
              setOpenId(null);
              setSearch("");
              setShowHistory(true);
            }}
            onDownload={(pdf) => void PdfService.download(pdf).catch(notify.failure)}
            onRemove={(id) => void remove(id)}
          />
        )}
      </Card>
    </>
  );
}
