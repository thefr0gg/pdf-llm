import { useLocation } from "react-router";
import { PageHeader } from "~/components/ui";
import { ReviewEditor } from "~/features/review/review-editor";
import { ReviewQueue } from "~/features/review/review-queue";
import { useReview } from "~/features/review/use-review";
import { useSession } from "~/features/session/session";
import { Bilingual } from "~/lib/i18n";
import type { PdfReviewQueueItem } from "~/services/pdf.service";
import { pageTitle } from "~/lib/page-title";

export const meta = () => pageTitle("Vérification");

export default function ReviewRoute() {
  const { canReview } = useSession();

  return (
    <>
      <PageHeader title={<Bilingual fr="Vérification" en="Review" />} />
      {canReview && <Review />}
    </>
  );
}

function Review() {
  // Set when the overview sends a reviewer straight to a document.
  const arrival = (useLocation().state as { open?: PdfReviewQueueItem } | null)?.open;
  const review = useReview(arrival);

  return review.selected ? (
    <ReviewEditor
      key={review.selected.item.extraction_id}
      document={review.selected}
      onBack={review.close}
      onVerified={review.finishReview}
    />
  ) : (
    <ReviewQueue
      queue={review.queue}
      showReviewed={review.showReviewed}
      onToggleReviewed={review.toggleReviewed}
      onOpen={(item) => void review.open(item)}
    />
  );
}
