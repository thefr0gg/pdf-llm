import { useEffect, useState } from "react";
import { useNotify } from "~/features/session/notifications";
import { PdfService, type PdfOverviewResponse } from "~/services/pdf.service";

const PAGE_SIZE = 10;

/** One page of the overview, with the search, the uploader filter and paging. */
export function useOverview(enabled: boolean) {
  const notify = useNotify();
  const [overview, setOverview] = useState<PdfOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);
  const [search, setSearchValue] = useState("");
  const [uploaderId, setUploaderValue] = useState("");
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let isCurrent = true;
    setIsLoading(true);
    PdfService.getOverview(PAGE_SIZE, offset, { search, userId: uploaderId })
      .then((result) => {
        if (isCurrent) setOverview(result);
      })
      .catch((cause) => {
        if (isCurrent) notify.failure(cause);
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [enabled, offset, search, uploaderId, version, notify]);

  // A new filter starts again at the first page.
  const setSearch = (value: string) => {
    setSearchValue(value);
    setOffset(0);
  };
  const setUploaderId = (value: string) => {
    setUploaderValue(value);
    setOffset(0);
  };

  /** Reload after a delete, stepping back if the last page is now empty. */
  const reloadAfterDelete = () => {
    const remaining = Math.max(0, (overview?.filtered_total ?? 0) - 1);
    const size = overview?.limit ?? PAGE_SIZE;
    const lastPageOffset = Math.max(0, Math.floor(Math.max(0, remaining - 1) / size) * size);
    setOffset((current) => Math.min(current, lastPageOffset));
    setVersion((current) => current + 1);
  };

  return {
    overview,
    isLoading,
    search,
    setSearch,
    uploaderId,
    setUploaderId,
    offset,
    setOffset,
    pageSize: overview?.limit ?? PAGE_SIZE,
    reloadAfterDelete,
  };
}

export type OverviewState = ReturnType<typeof useOverview>;
