import { useState } from "react";
import { Upload } from "lucide-react";
import { Button, PageHeader } from "~/components/ui";
import { ModelForm } from "~/features/model/model-form";
import { ModelUploadDialog } from "~/features/model/model-upload-dialog";
import { RagDataPanel } from "~/features/model/rag-data-panel";
import { useSession } from "~/features/session/session";
import { Bilingual } from "~/lib/i18n";
import { pageTitle } from "~/lib/page-title";

export const meta = () => pageTitle("Modèle");

export default function ModelRoute() {
  const { isAdmin } = useSession();
  const [isUploading, setIsUploading] = useState(false);

  return (
    <>
      <PageHeader
        title={<Bilingual fr="Configuration du modèle" en="Model configuration" />}
        action={
          isAdmin && (
            <Button type="button" onClick={() => setIsUploading(true)}>
              <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              <Bilingual fr="Téléverser un modèle hors ligne" en="Upload offline model" />
            </Button>
          )
        }
      />
      {isAdmin && (
        <>
          <ModelForm />
          <RagDataPanel />
          <ModelUploadDialog isOpen={isUploading} onClose={() => setIsUploading(false)} />
        </>
      )}
    </>
  );
}
