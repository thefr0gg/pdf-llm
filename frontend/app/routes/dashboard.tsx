"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  X,
  Eye,
  EyeOff,
  ArrowLeft,
  History,
  RefreshCw,
  Home,
  File,
  Play,
  Download,
  Trash2,
  Users,
  Server,
  Settings,
  Upload,
  Copy,
  Check,
  ClipboardCheck,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import type { Route } from "./+types/dashboard";
import { Button, Card, Input, Loader } from "~/components/common";
import { useAuthRequired } from "~/lib/hooks";
import { formatError } from "~/lib/utils";
import { ApiError } from "~/lib/api";
import { AuthService, type Session } from "~/services/auth.service";
import {
  PdfService,
  type PdfExtractionProgress,
  type PdfExtractionResponse,
  type PdfOverviewItem,
  type PdfOverviewResponse,
  type PdfReviewQueueItem,
  type UploadedPdf,
} from "~/services/pdf.service";
import {
  UserService,
  type CreateUserRequest,
  type HfTokenResponse,
  type LLMConfig,
  type UploadedModelFile,
  type UserListResponse,
} from "~/services/user.service";
import { SettingsPanel, type SettingsTab } from "~/components/dashboard/settings-panel";
import { UsersPanel, type EditingAccount, type Role } from "~/components/dashboard/users-panel";
import { ReviewPanel } from "~/components/dashboard/review-panel";
import { RagDataPanel } from "~/components/dashboard/rag-data-panel";
import { ReviewerOverview } from "~/components/dashboard/reviewer-overview";
import { UserOverview } from "~/components/dashboard/user-overview";
import { Toast } from "~/components/toast";
import { Shell } from "~/components/dashboard/shell";
import { ExtractionProgressLabel, ExtractionStages } from "~/components/extraction-stages";
import { Bilingual } from "~/lib/i18n";
import { useAppearance } from "~/lib/theme";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Tableau de bord - PDF LLM" },
    { name: "description", content: "Tableau de bord de l'espace PDF" },
  ];
}

type Tab = "overview" | "documents" | "settings" | "users" | "model" | "review";

const OCR_LANGUAGES = [
  { code: "fr", label: <Bilingual fr="Français" en="French" /> },
  { code: "en", label: <Bilingual fr="Anglais" en="English" /> },
  { code: "ch", label: <Bilingual fr="Chinois simplifié" en="Chinese (Simplified)" /> },
  { code: "german", label: <Bilingual fr="Allemand" en="German" /> },
  { code: "korean", label: <Bilingual fr="Coréen" en="Korean" /> },
  { code: "japan", label: <Bilingual fr="Japonais" en="Japanese" /> },
];

function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatDuration(milliseconds: number | null): string {
  if (milliseconds == null) return "—";
  if (milliseconds < 1000) return `${milliseconds} ms`;
  if (milliseconds < 60_000) return `${(milliseconds / 1000).toFixed(2)} s`;
  return `${Math.floor(milliseconds / 60_000)} min ${((milliseconds % 60_000) / 1000).toFixed(1)} s`;
}

function formatConfidence(value: number | null): string {
  return value == null ? "—" : `${(value * 100).toFixed(1)}%`;
}

function formatCount(value: number | null): string {
  return value == null ? "—" : new Intl.NumberFormat().format(value);
}

function AdminBadge() {
  return (
    <span className="inline-flex items-center rounded-[2px] border border-brand px-1.5 py-0.5 text-xs font-medium text-brand">
      Admin
    </span>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {children}
    </button>
  );
}

function OverviewPdfDetails({ pdf }: { pdf: PdfOverviewItem }) {
  return (
    <Card>
      <h2 className="text-base font-semibold">
        <Bilingual fr="Détails du PDF" en="PDF details" />
      </h2>
      <dl className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Nom du document" en="Document name" />
          </dt>
          <dd className="mt-1 break-words text-sm font-medium text-ink-secondary">
            {pdf.original_name}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Téléversé par" en="Uploaded by" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {pdf.uploader_is_admin ? <AdminBadge /> : pdf.uploader_name}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Date de téléversement" en="Upload date" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" }).format(
              new Date(pdf.created_at),
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Taille du PDF" en="PDF size" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {formatFileSize(pdf.size_bytes)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Durée OCR" en="OCR time" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {formatDuration(pdf.ocr_duration_ms)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Temps CPU OCR" en="OCR CPU time" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {formatDuration(pdf.ocr_process_cpu_time_ms)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Mémoire maximale du processus" en="Peak process memory" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {formatFileSize(pdf.ocr_process_peak_rss_bytes)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Augmentation de mémoire" en="Memory increase" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {formatFileSize(pdf.ocr_process_peak_rss_delta_bytes)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Confiance OCR moyenne" en="Average OCR confidence" />
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink-secondary">
            {formatConfidence(pdf.average_ocr_confidence)}
          </dd>
        </div>
        <div className="min-w-0 sm:col-span-2 lg:col-span-3">
          <dt className="text-xs text-ink-muted">SHA-256</dt>
          <dd className="mt-1 break-all font-mono text-xs text-ink-secondary">
            {pdf.content_sha256 ?? "—"}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function PdfExtractionDetails({
  extraction,
  fallbackPdfSizeBytes,
  title,
  unavailableOcrData = (
    <Bilingual
      fr="Les données OCR brutes ne sont pas disponibles."
      en="Raw OCR data is unavailable."
    />
  ),
}: {
  extraction: PdfExtractionResponse;
  fallbackPdfSizeBytes?: number;
  title: ReactNode;
  unavailableOcrData?: ReactNode;
}) {
  return (
    <article className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <time className="text-xs text-ink-faint" dateTime={extraction.created_at}>
          {new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" }).format(
            new Date(extraction.created_at),
          )}
        </time>
      </div>
      <p className="mt-1 text-xs text-ink-faint">{extraction.page_count} pages</p>
      <ExtractionMetrics extraction={extraction} fallbackPdfSizeBytes={fallbackPdfSizeBytes} />
      {extraction.reviewed_at && (
        <p className="mt-3 text-xs font-medium text-success">
          <Bilingual
            fr={`Vérifié par ${extraction.reviewed_by}`}
            en={`Verified by ${extraction.reviewed_by}`}
          />
        </p>
      )}
      <LlmResponseBlock
        value={extraction.corrected_analysis ?? extraction.analysis}
        maxHeightClassName="max-h-96"
      />
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-ink-muted">
          <Bilingual fr="Afficher le texte OCR" en="Show OCR text" />
        </summary>
        <div className="mt-2">
          <CopyButton
            text={extraction.corrected_pages?.join("\n\n") ?? extraction.extracted_text}
            contentType="OCR text"
          />
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-surface-subtle p-3 text-xs text-ink-secondary">
            {extraction.corrected_pages?.join("\n\n") ?? extraction.extracted_text}
          </pre>
        </div>
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-ink-muted">
          <Bilingual fr="Afficher les données OCR JSON brutes" en="Show raw OCR JSON" />
        </summary>
        {extraction.ocr_data ? (
          <JsonCodeBlock value={extraction.ocr_data} />
        ) : (
          <p className="mt-2 text-xs text-ink-muted">{unavailableOcrData}</p>
        )}
      </details>
    </article>
  );
}

function ExtractionMetrics({
  extraction,
  fallbackPdfSizeBytes,
}: {
  extraction: PdfExtractionResponse;
  fallbackPdfSizeBytes?: number;
}) {
  const metrics = [
    {
      key: "size",
      label: <Bilingual fr="Taille du PDF" en="PDF size" />,
      value: formatFileSize(extraction.pdf_size_bytes ?? fallbackPdfSizeBytes),
    },
    {
      key: "total",
      label: <Bilingual fr="Durée totale" en="Total time" />,
      value: formatDuration(extraction.total_duration_ms),
    },
    {
      key: "ocr",
      label: <Bilingual fr="Temps OCR" en="OCR time" />,
      value: formatDuration(extraction.ocr_duration_ms),
    },
    {
      key: "ocr-cpu",
      label: <Bilingual fr="Temps CPU OCR" en="OCR CPU time" />,
      value: formatDuration(extraction.ocr_process_cpu_time_ms),
    },
    {
      key: "ocr-peak-memory",
      label: <Bilingual fr="Mémoire maximale du processus" en="Peak process memory" />,
      value: formatFileSize(extraction.ocr_process_peak_rss_bytes),
    },
    {
      key: "ocr-memory-increase",
      label: <Bilingual fr="Augmentation de mémoire" en="Memory increase" />,
      value: formatFileSize(extraction.ocr_process_peak_rss_delta_bytes),
    },
    {
      key: "llm",
      label: <Bilingual fr="Temps LLM" en="LLM time" />,
      value: formatDuration(extraction.llm_duration_ms),
    },
    {
      key: "language",
      label: <Bilingual fr="Langue OCR" en="OCR language" />,
      value: extraction.ocr_language ?? "—",
    },
    {
      key: "model",
      label: <Bilingual fr="Modèle LLM" en="LLM model" />,
      value: extraction.llm_model ?? "—",
    },
    {
      key: "ocr-chars",
      label: <Bilingual fr="Caractères OCR" en="OCR characters" />,
      value: formatCount(extraction.extracted_text_chars),
    },
    {
      key: "analysis-chars",
      label: <Bilingual fr="Caractères de sortie" en="Output characters" />,
      value: formatCount(extraction.analysis_chars),
    },
    {
      key: "prompt-tokens",
      label: <Bilingual fr="Tokens d’entrée" en="Prompt tokens" />,
      value: formatCount(extraction.llm_prompt_tokens),
    },
    {
      key: "completion-tokens",
      label: <Bilingual fr="Tokens de sortie" en="Completion tokens" />,
      value: formatCount(extraction.llm_completion_tokens),
    },
    {
      key: "rag-references",
      label: <Bilingual fr="Passages RAG" en="RAG passages" />,
      value: formatCount(extraction.rag_reference_count),
    },
    {
      key: "rag-duration",
      label: <Bilingual fr="Temps RAG" en="RAG time" />,
      value: formatDuration(extraction.rag_duration_ms),
    },
  ];

  return (
    <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {metrics.map((metric) => (
        <div key={metric.key} className="min-w-0 rounded-md bg-surface-subtle px-3 py-2">
          <dt className="text-xs text-ink-muted">{metric.label}</dt>
          <dd className="mt-1 break-words text-xs font-medium text-ink-secondary">
            {metric.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CopyButton({ text, contentType }: { text: string; contentType: string }) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    setCopyStatus("idle");
  }, [text]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("copied");
    } catch (cause) {
      console.error(`[PDF] Failed to copy ${contentType}`, cause);
      setCopyStatus("failed");
    }
  };

  return (
    <div className="mb-1 flex items-center justify-end gap-2">
      {copyStatus === "failed" && (
        <span role="alert" className="text-xs text-danger">
          <Bilingual
            fr="Échec de la copie dans le presse-papiers."
            en="Could not copy to clipboard."
          />
        </span>
      )}
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-ink-muted hover:bg-surface-track focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {copyStatus === "copied" ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {copyStatus === "copied" ? (
          <Bilingual fr="Copié" en="Copied" />
        ) : (
          <Bilingual fr="Copier" en="Copy" />
        )}
      </button>
    </div>
  );
}

function JsonCodeBlock({
  value,
  contentType = "OCR JSON",
  maxHeightClassName = "max-h-64",
  wrap = false,
}: {
  value: unknown;
  contentType?: string;
  maxHeightClassName?: "max-h-64" | "max-h-96";
  wrap?: boolean;
}) {
  const source = JSON.stringify(value, null, 2);
  if (source === undefined) return null;

  const tokenPattern =
    /"(?:\\.|[^"\\])*"|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\],:]/g;
  const parts: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(source)) !== null) {
    const token = match[0];
    if (match.index > cursor) parts.push(source.slice(cursor, match.index));

    const nextCharacter = source.slice(match.index + token.length).match(/\S/)?.[0];
    const colorClass = token.startsWith('"')
      ? nextCharacter === ":"
        ? "font-semibold text-code-key"
        : "text-ink-secondary"
      : token === "true" || token === "false" || token === "null"
        ? "font-semibold text-code-literal"
        : /[0-9-]/.test(token[0])
          ? "text-code-key"
          : "text-ink-muted";
    parts.push(
      <span key={match.index} className={colorClass}>
        {token}
      </span>,
    );
    cursor = tokenPattern.lastIndex;
  }
  if (cursor < source.length) parts.push(source.slice(cursor));

  return (
    <div className="mt-2">
      <CopyButton text={source} contentType={contentType} />
      <pre
        className={`${maxHeightClassName} overflow-auto ${wrap ? "whitespace-pre-wrap" : "whitespace-pre"} rounded-md bg-surface-subtle p-3 text-xs leading-5`}
      >
        <code className="font-mono">{parts}</code>
      </pre>
    </div>
  );
}

function LlmResponseBlock({
  value,
  maxHeightClassName,
}: {
  value: string;
  maxHeightClassName: "max-h-64" | "max-h-96";
}) {
  return (
    <div className="mt-3">
      <CopyButton text={value} contentType="LLM response" />
      <pre
        className={`${maxHeightClassName} overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-subtle p-3 text-xs leading-5 text-ink-secondary`}
      >
        {value}
      </pre>
    </div>
  );
}

export default function DashboardPage() {
  const { isAuthenticated, isChecking, user, authError } = useAuthRequired();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = user?.scopes.split(",").includes("admin") ?? false;
  const canReview = isAdmin || (user?.scopes.split(",").includes("reviewer") ?? false);
  // Reviewers check other people's documents and upload none of their own.
  const isReviewer = canReview && !isAdmin;

  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const segment = location.pathname.split("/")[1] as Tab | undefined;
    return segment === "overview" ||
      segment === "documents" ||
      segment === "settings" ||
      segment === "users" ||
      segment === "model" ||
      segment === "review"
      ? segment
      : "documents";
  });
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTab>("appearance");
  const { appearance, setAppearance } = useAppearance();
  const [passwordData, setPasswordData] = useState({
    oldPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [showCreateAccount, setShowCreateAccount] = useState(false);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [sessionToRevoke, setSessionToRevoke] = useState<string | null>(null);
  const [showRevokeAllConfirmation, setShowRevokeAllConfirmation] = useState(false);
  const [editingAccount, setEditingAccount] = useState<EditingAccount | null>(null);
  const [documents, setDocuments] = useState<UploadedPdf[]>([]);
  const [sessionPdfIds, setSessionPdfIds] = useState<Set<string>>(() => new Set());
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(false);
  const [maxPdfFilesPerUpload, setMaxPdfFilesPerUpload] = useState(10);
  const [isUploadLimitLoaded, setIsUploadLimitLoaded] = useState(false);
  const [pdfOverview, setPdfOverview] = useState<PdfOverviewResponse | null>(null);
  const [selectedOverviewPdf, setSelectedOverviewPdf] = useState<PdfOverviewItem | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);
  const [overviewOffset, setOverviewOffset] = useState(0);
  const [overviewSearch, setOverviewSearch] = useState("");
  const [overviewUploaderId, setOverviewUploaderId] = useState("");
  const [overviewDeletePdfId, setOverviewDeletePdfId] = useState<string | null>(null);
  const [isDeletingOverviewPdf, setIsDeletingOverviewPdf] = useState(false);
  const [overviewRefreshKey, setOverviewRefreshKey] = useState(0);
  const [users, setUsers] = useState<UserListResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [isExtracting, setIsExtracting] = useState<string | null>(null);
  const [extractionProgress, setExtractionProgress] = useState<PdfExtractionProgress | null>(null);
  const [selectedResultPdfId, setSelectedResultPdfId] = useState<string | null>(null);
  const [isBatchExtracting, setIsBatchExtracting] = useState(false);
  const [batchExtractionProgress, setBatchExtractionProgress] = useState<{
    current: number;
    total: number;
    name: string;
  } | null>(null);
  const [pdfExtractionHistory, setPdfExtractionHistory] = useState<
    Record<string, PdfExtractionResponse[]>
  >({});
  const [isLoadingPdfHistory, setIsLoadingPdfHistory] = useState<string | null>(null);
  const [llmConfig, setLlmConfig] = useState<LLMConfig>({
    model_path: "",
    model_name: "qwen3.5-4b",
    max_memory_mb: 8192,
    ocr_language: "fr",
    extraction_prompt: "",
    max_pdf_files_per_upload: 10,
  });
  const [isSavingModel, setIsSavingModel] = useState(false);
  const [installedModelIds, setInstalledModelIds] = useState<string[]>([]);
  const [isLoadingModelIds, setIsLoadingModelIds] = useState(false);
  const [modelIdsError, setModelIdsError] = useState<string | null>(null);
  const [isModelUploadDialogOpen, setIsModelUploadDialogOpen] = useState(false);
  const [selectedModelFiles, setSelectedModelFiles] = useState<File[]>([]);
  const [uploadedModelFiles, setUploadedModelFiles] = useState<UploadedModelFile[]>([]);
  const [isUploadingModelFiles, setIsUploadingModelFiles] = useState(false);
  const modelFilesInputRef = useRef<HTMLInputElement>(null);
  const [customOcrLanguage, setCustomOcrLanguage] = useState("");
  const [hfToken, setHfToken] = useState("");
  const [hfTokenVisible, setHfTokenVisible] = useState(false);
  const [hfTokenConfirm, setHfTokenConfirm] = useState(false);
  const [hfTokenInput, setHfTokenInput] = useState("");
  const [extractionPrompt, setExtractionPrompt] = useState("");
  const [isSavingHfToken, setIsSavingHfToken] = useState(false);
  const [createData, setCreateData] = useState<CreateUserRequest & { confirmPassword: string }>({
    matricule: "",
    first_name: "",
    family_name: "",
    password: "",
    confirmPassword: "",
    is_active: true,
    is_admin: false,
    is_reviewer: false,
  });
  const sessionDocuments = documents.filter((pdf) => sessionPdfIds.has(pdf.id));
  const filteredHistoryDocuments = [...documents]
    .filter((pdf) =>
      pdf.original_name.toLowerCase().includes(historySearchQuery.trim().toLowerCase()),
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const selectedExtraction = selectedResultPdfId
    ? (pdfExtractionHistory[selectedResultPdfId]?.[0] ?? null)
    : null;

  const refreshInstalledModelIds = async () => {
    setIsLoadingModelIds(true);
    setModelIdsError(null);
    try {
      const result = await UserService.getInstalledModels();
      setInstalledModelIds(result.models);
    } catch (cause) {
      setModelIdsError(formatError(cause));
    } finally {
      setIsLoadingModelIds(false);
    }
  };

  const uploadModelFiles = async () => {
    setIsUploadingModelFiles(true);
    setMessage(null);
    setError(null);
    try {
      const result = await UserService.uploadModelFiles(selectedModelFiles);
      setUploadedModelFiles(result.files);
      setSelectedModelFiles([]);
      if (modelFilesInputRef.current) modelFilesInputRef.current.value = "";
      setMessage("GGUF model files uploaded. Restart llama.cpp to activate them.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsUploadingModelFiles(false);
    }
  };

  useEffect(() => {
    if (!isChecking && !authError && !isAuthenticated) navigate("/login");
  }, [authError, isChecking, isAuthenticated, navigate]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isExtracting || isBatchExtracting) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isExtracting, isBatchExtracting]);

  useEffect(() => {
    const segments = location.pathname.split("/").filter(Boolean);
    const tab = segments[0] as Tab | undefined;
    if (
      tab === "overview" ||
      tab === "documents" ||
      tab === "settings" ||
      tab === "users" ||
      tab === "model" ||
      tab === "review"
    ) {
      setActiveTab(tab);
    } else {
      setActiveTab("documents");
    }

    if (tab === "settings") {
      const settingsTab = segments[1] as SettingsTab | undefined;
      if (settingsTab === "appearance" || settingsTab === "password" || settingsTab === "devices") {
        setActiveSettingsTab(settingsTab);
      } else {
        navigate("/settings/appearance", { replace: true });
      }
    } else if (location.pathname === "/" && isAuthenticated) {
      navigate("/overview", { replace: true });
    }
  }, [location.pathname, isAuthenticated, navigate]);

  useEffect(() => {
    if (!message && !error) {
      setToastVisible(false);
      return;
    }
    setToastVisible(true);
    const fadeTimer = window.setTimeout(() => setToastVisible(false), 3200);
    const clearTimer = window.setTimeout(() => {
      setMessage(null);
      setError(null);
    }, 3500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [message, error]);

  useEffect(() => {
    if (!user) return;
    let isCurrent = true;
    if (activeTab === "documents" && isReviewer) {
      navigate("/overview", { replace: true });
    } else if (activeTab === "documents") {
      setIsLoadingDocuments(true);
      setIsUploadLimitLoaded(false);
      PdfService.list()
        .then((result) => {
          if (isCurrent) setDocuments(result);
        })
        .catch((cause) => {
          if (isCurrent) setError(formatError(cause));
        })
        .finally(() => {
          if (isCurrent) setIsLoadingDocuments(false);
        });
      PdfService.getUploadLimit()
        .then((result) => {
          if (isCurrent) {
            setMaxPdfFilesPerUpload(result.max_files_per_upload);
            setIsUploadLimitLoaded(true);
          }
        })
        .catch((cause) => {
          if (isCurrent) setError(formatError(cause));
        });
    }
    if (activeTab === "overview" && !isReviewer) {
      setIsLoadingOverview(true);
      PdfService.getOverview(10, overviewOffset, {
        search: overviewSearch,
        userId: overviewUploaderId,
      })
        .then((result) => {
          if (isCurrent) setPdfOverview(result);
        })
        .catch((cause) => {
          if (isCurrent) setError(formatError(cause));
        })
        .finally(() => {
          if (isCurrent) setIsLoadingOverview(false);
        });
    }
    if (activeTab === "users" && isAdmin) {
      UserService.getUsers(50, 0)
        .then(setUsers)
        .catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "model" && isAdmin) {
      UserService.getLLMConfig()
        .then((config) => {
          setLlmConfig(config);
          setExtractionPrompt(config.extraction_prompt);
        })
        .catch((cause) => setError(formatError(cause)));
      void refreshInstalledModelIds();
      UserService.getHfToken()
        .then((result) => {
          setHfToken(result.hf_token);
          setHfTokenInput(result.hf_token);
        })
        .catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "settings") {
      AuthService.getSessions()
        .then((result) => setSessions(result.items))
        .catch((cause) => setError(formatError(cause)));
    }
    return () => {
      isCurrent = false;
    };
  }, [
    activeTab,
    isAdmin,
    isReviewer,
    navigate,
    overviewOffset,
    overviewRefreshKey,
    overviewSearch,
    overviewUploaderId,
    user,
  ]);

  if (isChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Loader size="lg" />
      </div>
    );
  }
  if (authError) {
    const backendUnavailable = authError instanceof ApiError && authError.status === 0;
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div
          role="alert"
          className="max-w-md rounded-lg border border-danger-line bg-danger-bg-soft p-6 text-danger shadow-sm"
        >
          <h1 className="text-lg font-semibold">
            {backendUnavailable ? (
              <Bilingual
                fr="Impossible de se connecter au serveur"
                en="Unable to connect to the server"
              />
            ) : (
              <Bilingual
                fr="Impossible de vérifier la session"
                en="Unable to verify your session"
              />
            )}
          </h1>
          <p className="mt-2 text-sm">
            {backendUnavailable ? (
              <Bilingual
                fr="Vérifiez que le backend est démarré et réessayez."
                en="Check that the backend is running and try again."
              />
            ) : (
              formatError(authError)
            )}
          </p>
          <Button type="button" className="mt-4" onClick={() => window.location.reload()}>
            <Bilingual fr="Réessayer" en="Retry" />
          </Button>
        </div>
      </div>
    );
  }
  if (!isAuthenticated || !user) return null;

  const refreshUsers = async () => {
    const result = await UserService.getUsers(50, 0);
    setUsers(result);
  };

  const uploadPdfs = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    if (files.length > maxPdfFilesPerUpload) {
      setError(`Sélectionnez au maximum ${maxPdfFilesPerUpload} PDF à la fois.`);
      return;
    }

    setIsUploading(true);
    setError(null);
    setMessage(null);
    try {
      const { results } = await PdfService.uploadMany(files);
      const successfulUploads = results.filter((result) => result.pdf !== null);
      const failedUploads = results.filter((result) => result.error !== null);
      setSessionPdfIds((current) => {
        const updated = new Set(current);
        successfulUploads.forEach((result) => {
          if (result.pdf) updated.add(result.pdf.id);
        });
        return updated;
      });
      if (successfulUploads.length > 0) {
        setMessage(
          `${successfulUploads.length} PDF sur ${files.length} téléversés ou déjà présents dans l’historique.`,
        );
      }
      setDocuments(await PdfService.list());
      if (failedUploads.length > 0) {
        setError(failedUploads.map((result) => `${result.filename}: ${result.error}`).join("; "));
      }
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsUploading(false);
    }
  };

  const extractPdf = async (pdf: UploadedPdf): Promise<string | null> => {
    console.info("[PDF] Extraction started", { pdfId: pdf.id, name: pdf.original_name });
    setIsExtracting(pdf.id);
    setExtractionProgress({
      status: "running",
      stage: "reading_pdf",
      current_page: null,
      total_pages: null,
    });
    setError(null);
    setMessage(null);

    // The progress socket is subscribed before the extraction POST starts so
    // fast early stages are not missed. Readiness also resolves when the
    // socket fails, keeping progress reporting non-blocking for extraction.
    let markReady!: () => void;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });
    const readyTimeout = window.setTimeout(markReady, 2000);
    const progressStream = PdfService.openExtractionProgress(pdf.id, {
      onProgress: (progress) => setExtractionProgress(progress),
      onReady: markReady,
      onUnavailable: (cause) => {
        console.warn("[PDF] Extraction progress stream unavailable", { pdfId: pdf.id, cause });
        markReady();
      },
    });

    try {
      await ready;
      window.clearTimeout(readyTimeout);
      const result = await PdfService.extract(pdf.id);
      console.info("[PDF] Extraction completed", { pdfId: pdf.id, pages: result.page_count });
      setPdfExtractionHistory((current) => {
        const previous = current[pdf.id] ?? [];
        return {
          ...current,
          [pdf.id]: [result, ...previous.filter((item) => item.id !== result.id)],
        };
      });
      setMessage("Données PDF extraites.");
      return null;
    } catch (cause) {
      console.error("[PDF] Extraction failed", { pdfId: pdf.id, cause });
      const errorMessage = formatError(cause);
      setError(errorMessage);
      return errorMessage;
    } finally {
      window.clearTimeout(readyTimeout);
      progressStream.close();
      setExtractionProgress(null);
      setIsExtracting(null);
    }
  };

  const extractAllSessionPdfs = async () => {
    if (sessionDocuments.length === 0) return;
    setIsBatchExtracting(true);
    setError(null);
    setMessage(null);
    const failures: string[] = [];
    try {
      for (let index = 0; index < sessionDocuments.length; index += 1) {
        const pdf = sessionDocuments[index];
        setBatchExtractionProgress({
          current: index + 1,
          total: sessionDocuments.length,
          name: pdf.original_name,
        });
        const errorMessage = await extractPdf(pdf);
        if (errorMessage) failures.push(`${pdf.original_name}: ${errorMessage}`);
      }
      if (failures.length > 0) {
        const completedCount = sessionDocuments.length - failures.length;
        setMessage(
          `Extraction terminée pour ${completedCount} PDF sur ${sessionDocuments.length}.`,
        );
        setError(failures.join("; "));
      } else {
        setMessage(`Extraction terminée pour les ${sessionDocuments.length} PDF.`);
      }
    } finally {
      setIsBatchExtracting(false);
      setBatchExtractionProgress(null);
    }
  };

  const loadPdfExtractions = async (pdfId: string): Promise<PdfExtractionResponse[] | null> => {
    if (pdfId in pdfExtractionHistory) return pdfExtractionHistory[pdfId] ?? [];

    setIsLoadingPdfHistory(pdfId);
    try {
      const results = await PdfService.listExtractions(pdfId);
      setPdfExtractionHistory((current) => ({ ...current, [pdfId]: results }));
      return results;
    } catch (cause) {
      setError(formatError(cause));
      return null;
    } finally {
      setIsLoadingPdfHistory(null);
    }
  };

  const openPdfResult = async (pdf: UploadedPdf) => {
    setSelectedResultPdfId(pdf.id);
    if ((await loadPdfExtractions(pdf.id)) === null) setSelectedResultPdfId(null);
  };

  const openOverviewPdf = async (pdf: PdfOverviewItem) => {
    setSelectedOverviewPdf(pdf);
    if ((await loadPdfExtractions(pdf.id)) === null) setSelectedOverviewPdf(null);
  };

  const removePdf = async (id: string) => {
    setError(null);
    try {
      await PdfService.delete(id);
      setDocuments((current) => current.filter((item) => item.id !== id));
      setSessionPdfIds((current) => {
        const updated = new Set(current);
        updated.delete(id);
        return updated;
      });
      if (selectedResultPdfId === id) setSelectedResultPdfId(null);
      setPdfExtractionHistory((current) => {
        const updated = { ...current };
        delete updated[id];
        return updated;
      });
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const deleteOverviewPdf = async () => {
    if (!overviewDeletePdfId) return;
    setIsDeletingOverviewPdf(true);
    setError(null);
    setMessage(null);
    try {
      await PdfService.delete(overviewDeletePdfId);
      const deletedIds = new Set([overviewDeletePdfId]);
      setDocuments((current) => current.filter((pdf) => !deletedIds.has(pdf.id)));
      setSessionPdfIds((current) => new Set([...current].filter((id) => !deletedIds.has(id))));
      setPdfExtractionHistory((current) => {
        const updated = { ...current };
        deletedIds.forEach((id) => delete updated[id]);
        return updated;
      });
      setSelectedOverviewPdf((current) => (current && deletedIds.has(current.id) ? null : current));
      setOverviewDeletePdfId(null);
      setMessage("PDF supprimé.");
      const remainingTotal = Math.max(0, (pdfOverview?.filtered_total ?? 0) - 1);
      const pageSize = pdfOverview?.limit ?? 10;
      const lastPageOffset = Math.max(
        0,
        Math.floor(Math.max(0, remainingTotal - 1) / pageSize) * pageSize,
      );
      setOverviewOffset((current) => Math.min(current, lastPageOffset));
      setOverviewRefreshKey((current) => current + 1);
    } catch (cause) {
      setOverviewDeletePdfId(null);
      setError(formatError(cause));
    } finally {
      setIsDeletingOverviewPdf(false);
    }
  };

  const createAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (createData.password !== createData.confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    try {
      await UserService.createUser({
        matricule: createData.matricule,
        first_name: createData.first_name,
        family_name: createData.family_name,
        password: createData.password,
        is_active: createData.is_active,
        is_admin: createData.is_admin,
        is_reviewer: createData.is_reviewer,
        restore_deleted: createData.restore_deleted,
      });
      setCreateData({
        matricule: "",
        first_name: "",
        family_name: "",
        password: "",
        confirmPassword: "",
        is_active: true,
        is_admin: false,
        is_reviewer: false,
        restore_deleted: false,
      });
      setShowCreateAccount(false);
      await refreshUsers();
      setMessage("Compte créé.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const saveModelConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSavingModel(true);
    setMessage(null);
    setError(null);
    try {
      const saved = await UserService.updateLLMConfig({
        ...llmConfig,
        extraction_prompt: extractionPrompt,
      });
      setLlmConfig(saved);
      setExtractionPrompt(saved.extraction_prompt);
      setMessage("Configuration du modèle enregistrée.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSavingModel(false);
    }
  };

  const saveHfToken = async () => {
    setIsSavingHfToken(true);
    setMessage(null);
    setError(null);
    try {
      const result = await UserService.updateHfToken(hfTokenInput);
      setHfToken(result.hf_token);
      setHfTokenConfirm(false);
      setMessage("Token Hugging Face enregistré.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSavingHfToken(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setIsSaving(true);
    try {
      await AuthService.changePassword({
        old_password: passwordData.oldPassword,
        new_password: passwordData.newPassword,
      });
      setPasswordData({ oldPassword: "", newPassword: "", confirmPassword: "" });
      setMessage("Mot de passe mis à jour. Reconnectez-vous pour continuer.");
      navigate("/login");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  const revokeSession = async (tokenId: string) => {
    setError(null);
    setMessage(null);
    try {
      await AuthService.revokeSession(tokenId);
      setSessions((current) => current.filter((session) => session.token_id !== tokenId));
      setMessage("Session révoquée.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const saveAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingAccount) return;
    setError(null);
    setMessage(null);
    setIsSaving(true);
    try {
      if (editingAccount.newPassword || editingAccount.confirmPassword) {
        if (editingAccount.newPassword !== editingAccount.confirmPassword) {
          setError("Les mots de passe ne correspondent pas.");
          setIsSaving(false);
          return;
        }
        if (editingAccount.newPassword.length < 8) {
          setError("Le mot de passe doit contenir au moins 8 caractères.");
          setIsSaving(false);
          return;
        }
      }
      await UserService.updateUser(editingAccount.matricule, {
        matricule: editingAccount.newMatricule,
        first_name: editingAccount.firstName,
        family_name: editingAccount.familyName,
        new_password: editingAccount.newPassword || undefined,
      });
      await refreshUsers();
      setEditingAccount(null);
      setMessage("Compte mis à jour.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  const changeStatus = async (matricule: string, isActive: boolean) => {
    setError(null);
    setMessage(null);
    try {
      await UserService.updateUser(matricule, { is_active: isActive });
      await refreshUsers();
      setMessage(isActive ? "Compte activé." : "Compte désactivé. Ses sessions sont fermées.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const changeRole = async (matricule: string, role: Role) => {
    setError(null);
    setMessage(null);
    try {
      await UserService.updateUser(matricule, {
        is_admin: role === "admin",
        is_reviewer: role === "reviewer",
      });
      // Having given up your own admin role, start again with the new one.
      if (matricule === user.matricule && role !== "admin") {
        window.location.assign("/overview");
        return;
      }
      await refreshUsers();
      setMessage("Rôle mis à jour.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const revokeAllSessions = async () => {
    setError(null);
    setMessage(null);
    try {
      await AuthService.revokeAllSessions();
      setSessions([]);
      setMessage("Toutes les sessions ont été révoquées. Reconnectez-vous.");
      navigate("/login");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const logout = async () => {
    try {
      await AuthService.logout();
      navigate("/login");
    } catch (cause) {
      setShowLogoutConfirmation(false);
      setError(formatError(cause));
    }
  };

  const overviewPageSize = pdfOverview?.limit ?? 10;
  const overviewTotal = pdfOverview?.total ?? 0;
  const overviewFilteredTotal = pdfOverview?.filtered_total ?? overviewTotal;
  const overviewPageCount = Math.max(1, Math.ceil(overviewFilteredTotal / overviewPageSize));
  const overviewPage = Math.floor(overviewOffset / overviewPageSize) + 1;
  const overviewRangeStart = overviewFilteredTotal === 0 ? 0 : overviewOffset + 1;
  const overviewRangeEnd = Math.min(overviewOffset + overviewPageSize, overviewFilteredTotal);
  const hasOverviewFilters = Boolean(overviewSearch.trim() || overviewUploaderId);
  const clearOverviewFilters = () => {
    setOverviewSearch("");
    setOverviewUploaderId("");
    setOverviewOffset(0);
  };
  const maxUserUploads = Math.max(
    1,
    ...(pdfOverview?.uploads_by_user.map((item) => item.upload_count) ?? []),
  );

  const tabs: Array<{ id: Tab; label: React.ReactNode }> = [
    {
      id: "settings",
      label: (
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Paramètres" en="Settings" />
        </div>
      ),
    },
    {
      id: "overview",
      label: (
        <div className="flex items-center gap-2">
          <Home className="h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Vue générale" en="Overview" />
        </div>
      ),
    },
    ...(isReviewer
      ? []
      : [
          {
            id: "documents" as Tab,
            label: (
              <div className="flex items-center gap-2">
                <File className="h-4 w-4" aria-hidden="true" />
                <Bilingual fr="Documents" en="Documents" />
              </div>
            ),
          },
        ]),
    ...(canReview
      ? [
          {
            id: "review" as Tab,
            label: (
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                <Bilingual fr="Vérification" en="Review" />
              </div>
            ),
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: "users" as Tab,
            label: (
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4" aria-hidden="true" />
                <Bilingual fr="Utilisateurs" en="Users" />
              </div>
            ),
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: "model" as Tab,
            label: (
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4" aria-hidden="true" />
                <Bilingual fr="Modèle" en="Model" />
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <Shell
        tabs={tabs.map((tab) => ({
          ...tab,
          path: tab.id === "settings" ? "/settings/appearance" : `/${tab.id}`,
        }))}
        activeTab={activeTab}
        busy={!!isExtracting || isBatchExtracting}
        userName={[user.first_name, user.family_name].filter(Boolean).join(" ") || user.matricule}
        role={
          isAdmin ? (
            <Bilingual fr="Administrateur" en="Administrator" />
          ) : isReviewer ? (
            <Bilingual fr="Réviseur" en="Reviewer" />
          ) : (
            <Bilingual fr="Utilisateur" en="User" />
          )
        }
        onNavigate={(path) => {
          navigate(path);
          setMessage(null);
          setError(null);
        }}
        onLogout={() => setShowLogoutConfirmation(true)}
      >
        {activeTab !== "users" && (
          <div className="title-rule mb-8 flex flex-wrap items-end justify-between gap-3 pb-3">
            <div
              className={
                (activeTab === "overview" && selectedOverviewPdf) ||
                (activeTab === "documents" && (showHistory || selectedResultPdfId))
                  ? "flex flex-col items-start gap-3"
                  : "flex items-end gap-3"
              }
            >
              {activeTab === "overview" && selectedOverviewPdf && (
                <BackButton onClick={() => setSelectedOverviewPdf(null)}>
                  <Bilingual fr="Retour à la vue générale" en="Back to overview" />
                </BackButton>
              )}
              {activeTab === "documents" && (showHistory || selectedResultPdfId) && (
                <BackButton
                  onClick={() => {
                    if (selectedResultPdfId) {
                      setSelectedResultPdfId(null);
                    } else {
                      setShowHistory(false);
                      setHistorySearchQuery("");
                    }
                  }}
                >
                  <Bilingual
                    fr={
                      selectedResultPdfId
                        ? showHistory
                          ? "Retour à l’historique"
                          : "Retour aux PDF"
                        : "Retour aux téléversements"
                    }
                    en={
                      selectedResultPdfId
                        ? showHistory
                          ? "Back to upload history"
                          : "Back to PDFs"
                        : "Back to uploads"
                    }
                  />
                </BackButton>
              )}
              <h1 className="min-w-0 break-words text-3xl font-bold text-ink">
                {activeTab === "overview" &&
                  (selectedOverviewPdf?.original_name ?? (
                    <Bilingual fr="Vue générale" en="Overview" />
                  ))}
                {activeTab === "documents" &&
                  (selectedResultPdfId ? (
                    (documents.find((pdf) => pdf.id === selectedResultPdfId)?.original_name ?? (
                      <Bilingual fr="Résultat d’extraction" en="Extraction result" />
                    ))
                  ) : showHistory ? (
                    <Bilingual fr="Historique des téléversements" en="Upload history" />
                  ) : (
                    <Bilingual fr="Documents" en="Documents" />
                  ))}
                {activeTab === "settings" && <Bilingual fr="Paramètres" en="Settings" />}
                {activeTab === "model" && (
                  <Bilingual fr="Configuration du modèle" en="Model configuration" />
                )}
                {activeTab === "review" && <Bilingual fr="Vérification" en="Review" />}
              </h1>
            </div>
            {activeTab === "model" && isAdmin && (
              <Button type="button" onClick={() => setIsModelUploadDialogOpen(true)}>
                <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                <Bilingual fr="Téléverser un modèle hors ligne" en="Upload offline model" />
              </Button>
            )}
          </div>
        )}

        {activeTab === "overview" &&
          (selectedOverviewPdf ? (
            <div className="space-y-5">
              {isAdmin && <OverviewPdfDetails pdf={selectedOverviewPdf} />}
              <Card>
                <h2 className="text-base font-semibold text-ink">
                  <Bilingual fr="Données d’extraction" en="Extraction data" />
                </h2>
                {isLoadingPdfHistory === selectedOverviewPdf.id ? (
                  <div
                    className="flex items-center justify-center gap-2 border-t border-line-soft py-12 text-sm text-ink-muted"
                    role="status"
                  >
                    <Loader size="sm" />
                    <Bilingual
                      fr="Chargement des données d’extraction..."
                      en="Loading extraction data..."
                    />
                  </div>
                ) : pdfExtractionHistory[selectedOverviewPdf.id]?.length ? (
                  <div className="mt-4 space-y-4 border-t border-line-soft pt-4">
                    {(pdfExtractionHistory[selectedOverviewPdf.id] ?? []).map((extraction) => (
                      <PdfExtractionDetails
                        key={extraction.id}
                        extraction={extraction}
                        fallbackPdfSizeBytes={selectedOverviewPdf.size_bytes}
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
          ) : isReviewer ? (
            <ReviewerOverview
              onOpen={(item) => navigate("/review", { state: { open: item } })}
              onShowQueue={() => navigate("/review")}
              onError={setError}
            />
          ) : !isAdmin ? (
            <UserOverview
              overview={pdfOverview}
              isLoading={isLoadingOverview}
              search={overviewSearch}
              offset={overviewOffset}
              onSearchChange={(search) => {
                setOverviewSearch(search);
                setOverviewOffset(0);
              }}
              onOffsetChange={setOverviewOffset}
              onOpen={(pdf) => void openOverviewPdf(pdf)}
              onUpload={() => navigate("/documents")}
            />
          ) : (
            <div className="space-y-5">
              <dl className="sheet grid divide-y divide-line-soft sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="px-6 py-4">
                  <dt className="text-sm text-ink-muted">
                    <Bilingual fr="Documents PDF" en="PDF documents" />
                  </dt>
                  <dd className="mt-1 font-display text-4xl font-bold">
                    {formatCount(pdfOverview?.total ?? null)}
                  </dd>
                </div>
                <div className="px-6 py-4">
                  <dt className="text-sm text-ink-muted">
                    <Bilingual fr="Espace utilisé" en="Storage used" />
                  </dt>
                  <dd className="mt-1 font-display text-4xl font-bold">
                    {formatFileSize(pdfOverview?.total_size_bytes)}
                  </dd>
                </div>
              </dl>
              {isAdmin && (
                <Card>
                  <h2 className="text-base font-semibold">
                    <Bilingual fr="Téléversements par utilisateur" en="PDF uploads by user" />
                  </h2>
                  {isLoadingOverview ? (
                    <div
                      className="flex justify-center border-t border-line-soft py-8"
                      role="status"
                    >
                      <Loader size="sm" />
                    </div>
                  ) : pdfOverview?.uploads_by_user.length ? (
                    <div className="mt-4 max-h-64 space-y-3 overflow-y-auto border-t border-line-soft pt-4">
                      {pdfOverview.uploads_by_user.map((item) => (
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
                            aria-label={
                              item.is_admin
                                ? `${item.upload_count} PDFs uploaded by admin`
                                : `${item.upload_count} PDFs uploaded by ${item.display_name}`
                            }
                          >
                            <div
                              className="h-full rounded-full bg-brand-strong"
                              style={{ width: `${(item.upload_count / maxUserUploads) * 100}%` }}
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
              )}
              <Card>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">
                    <Bilingual fr="Documents téléversés" en="Uploaded PDFs" />
                  </h2>
                </div>
                {isAdmin && (
                  <div className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
                    <Input
                      label={<Bilingual fr="Rechercher un PDF" en="Search PDFs" />}
                      type="search"
                      maxLength={255}
                      value={overviewSearch}
                      className="h-10 px-3 py-0 text-base leading-6"
                      onChange={(event) => {
                        setOverviewSearch(event.target.value);
                        setOverviewOffset(0);
                      }}
                    />
                    <label className="block text-sm font-medium text-ink-muted">
                      <span className="mb-1 block">
                        <Bilingual fr="Téléversé par" en="Uploaded by" />
                      </span>
                      <select
                        value={overviewUploaderId}
                        onChange={(event) => {
                          setOverviewUploaderId(event.target.value);
                          setOverviewOffset(0);
                        }}
                        className="h-10 w-full rounded-lg border border-line-card bg-surface-raised px-3 py-0 text-base leading-6 text-ink transition-all duration-200 hover:border-line-hover hover:shadow-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                      >
                        <option value="">Tous les utilisateurs</option>
                        {(pdfOverview?.uploads_by_user ?? []).map((uploader) => (
                          <option key={uploader.user_id} value={uploader.user_id}>
                            {uploader.is_admin ? "Admin" : uploader.display_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {hasOverviewFilters && (
                      <div className="flex items-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={clearOverviewFilters}
                        >
                          <Bilingual fr="Effacer les filtres" en="Clear filters" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                {isLoadingOverview ? (
                  <div className="flex justify-center border-t border-line-soft py-8" role="status">
                    <Loader size="sm" />
                  </div>
                ) : overviewFilteredTotal === 0 ? (
                  <div className="mt-5 border-t border-line-soft py-8 text-center">
                    <p className="text-sm text-ink-muted">
                      <Bilingual
                        fr={
                          hasOverviewFilters
                            ? "Aucun PDF ne correspond à ces filtres."
                            : "Aucun PDF téléversé pour le moment."
                        }
                        en={
                          hasOverviewFilters
                            ? "No PDFs match these filters."
                            : "No PDFs uploaded yet."
                        }
                      />
                    </p>
                    {hasOverviewFilters ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="mt-4"
                        onClick={clearOverviewFilters}
                      >
                        <Bilingual fr="Effacer les filtres" en="Clear filters" />
                      </Button>
                    ) : (
                      <Button type="button" className="mt-4" onClick={() => navigate("/documents")}>
                        <Bilingual fr="Téléverser un PDF" en="Upload a PDF" />
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      className="mt-4 max-h-[34rem] overflow-y-auto border-t border-line-soft"
                      role="region"
                      aria-label="PDF uploads"
                    >
                      <table className="hidden w-full table-fixed text-left text-xs xl:table">
                        <colgroup>
                          <col className={isAdmin ? "w-[18%]" : "w-[20%]"} />
                          <col className="w-[14%]" />
                          <col className="w-[18%]" />
                          <col className="w-[8%]" />
                          <col className="w-[10%]" />
                          <col className="w-[10%]" />
                          <col className="w-[10%]" />
                          <col className={isAdmin ? "w-[6%]" : "w-[10%]"} />
                          {isAdmin && <col className="w-[6%]" />}
                        </colgroup>
                        <thead className="sticky top-0 z-10 bg-surface text-ink-muted">
                          <tr>
                            <th className="break-words px-2 py-3 font-medium">
                              <Bilingual fr="Document" en="Document" />
                            </th>
                            <th className="break-words px-2 py-3 font-medium">
                              <Bilingual fr="Téléversé par" en="Uploaded by" />
                            </th>
                            <th className="break-words px-2 py-3 font-medium">
                              <Bilingual fr="Date" en="Date" />
                            </th>
                            <th className="break-words px-2 py-3 text-right font-medium">
                              <Bilingual fr="Taille" en="Size" />
                            </th>
                            <th className="break-words px-2 py-3 text-right font-medium">
                              <Bilingual fr="Durée OCR" en="OCR time" />
                            </th>
                            <th className="break-words px-2 py-3 text-right font-medium">
                              <Bilingual fr="Temps CPU OCR" en="OCR CPU time" />
                            </th>
                            <th className="break-words px-2 py-3 text-right font-medium">
                              <Bilingual fr="Mémoire max." en="Peak memory" />
                            </th>
                            <th className="whitespace-nowrap px-1 py-3 text-right font-medium">
                              <Bilingual fr="Confiance" en="Confidence" />
                            </th>
                            {isAdmin && (
                              <th className="px-2 py-3 text-center font-medium">
                                <Bilingual fr="Action" en="Action" />
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-soft">
                          {(pdfOverview?.items ?? []).map((pdf) => (
                            <tr key={pdf.id}>
                              <td className="break-words px-2 py-3 font-medium text-ink-secondary">
                                <button
                                  type="button"
                                  className="min-w-0 max-w-full break-all text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                  onClick={() => void openOverviewPdf(pdf)}
                                >
                                  {pdf.original_name}
                                </button>
                              </td>
                              <td className="break-words px-2 py-3 text-ink-muted">
                                {pdf.uploader_is_admin ? <AdminBadge /> : pdf.uploader_name}
                              </td>
                              <td className="break-words px-2 py-3 text-ink-muted">
                                <time dateTime={pdf.created_at}>
                                  {new Intl.DateTimeFormat("fr", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(pdf.created_at))}
                                </time>
                              </td>
                              <td className="break-words px-2 py-3 text-right text-ink-muted">
                                {formatFileSize(pdf.size_bytes)}
                              </td>
                              <td className="break-words px-2 py-3 text-right text-ink-muted">
                                {formatDuration(pdf.ocr_duration_ms)}
                              </td>
                              <td className="break-words px-2 py-3 text-right text-ink-muted">
                                {formatDuration(pdf.ocr_process_cpu_time_ms)}
                              </td>
                              <td className="break-words px-2 py-3 text-right text-ink-muted">
                                {formatFileSize(pdf.ocr_process_peak_rss_bytes)}
                              </td>
                              <td className="break-words px-2 py-3 text-right text-ink-muted">
                                {formatConfidence(pdf.average_ocr_confidence)}
                              </td>
                              {isAdmin && (
                                <td className="px-2 py-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setOverviewDeletePdfId(pdf.id)}
                                    aria-label={`Supprimer ${pdf.original_name}`}
                                    title="Supprimer le PDF"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-danger-bg hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <ul className="divide-y divide-line-soft xl:hidden">
                        {(pdfOverview?.items ?? []).map((pdf) => (
                          <li key={pdf.id} className="py-4">
                            <div className="grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                              <div className="min-w-0">
                                <div className="flex items-start gap-2">
                                  <button
                                    type="button"
                                    className="min-w-0 flex-1 break-words text-left text-sm font-medium text-ink-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                    onClick={() => void openOverviewPdf(pdf)}
                                  >
                                    {pdf.original_name}
                                  </button>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => setOverviewDeletePdfId(pdf.id)}
                                      aria-label={`Supprimer ${pdf.original_name}`}
                                      title="Supprimer le PDF"
                                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-danger-bg hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                                <p className="mt-2 text-xs text-ink-muted">
                                  <Bilingual fr="Téléversé par" en="Uploaded by" />:{" "}
                                  {pdf.uploader_is_admin ? <AdminBadge /> : pdf.uploader_name}
                                </p>
                                <time
                                  className="mt-1 block text-xs text-ink-muted"
                                  dateTime={pdf.created_at}
                                >
                                  {new Intl.DateTimeFormat("fr", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(pdf.created_at))}
                                </time>
                              </div>
                              <dl className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <dt className="text-ink-muted">
                                    <Bilingual fr="Taille" en="Size" />
                                  </dt>
                                  <dd className="mt-0.5 break-words text-ink-secondary">
                                    {formatFileSize(pdf.size_bytes)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-ink-muted">
                                    <Bilingual fr="Durée OCR" en="OCR time" />
                                  </dt>
                                  <dd className="mt-0.5 break-words text-ink-secondary">
                                    {formatDuration(pdf.ocr_duration_ms)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-ink-muted">
                                    <Bilingual fr="Temps CPU OCR" en="OCR CPU time" />
                                  </dt>
                                  <dd className="mt-0.5 break-words text-ink-secondary">
                                    {formatDuration(pdf.ocr_process_cpu_time_ms)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-ink-muted">
                                    <Bilingual fr="Mémoire max." en="Peak memory" />
                                  </dt>
                                  <dd className="mt-0.5 break-words text-ink-secondary">
                                    {formatFileSize(pdf.ocr_process_peak_rss_bytes)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-ink-muted">
                                    <Bilingual fr="Confiance moyenne" en="Avg. confidence" />
                                  </dt>
                                  <dd className="mt-0.5 break-words text-ink-secondary">
                                    {formatConfidence(pdf.average_ocr_confidence)}
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <p className="text-sm text-ink-muted">
                        <Bilingual
                          fr={`Affichage ${overviewRangeStart}–${overviewRangeEnd} sur ${overviewFilteredTotal}`}
                          en={`Showing ${overviewRangeStart}–${overviewRangeEnd} of ${overviewFilteredTotal}`}
                        />
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="rounded-md border border-brand-strong bg-brand text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60"
                          disabled={isLoadingOverview || overviewOffset === 0}
                          onClick={() =>
                            setOverviewOffset((current) => Math.max(0, current - overviewPageSize))
                          }
                        >
                          <Bilingual fr="Précédent" en="Previous" />
                        </Button>
                        <span className="text-sm text-ink-muted">
                          <Bilingual
                            fr={`Page ${overviewPage} sur ${overviewPageCount}`}
                            en={`Page ${overviewPage} of ${overviewPageCount}`}
                          />
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="rounded-md border border-brand-strong bg-brand text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60"
                          disabled={
                            isLoadingOverview ||
                            overviewOffset + overviewPageSize >= overviewFilteredTotal
                          }
                          onClick={() => setOverviewOffset((current) => current + overviewPageSize)}
                        >
                          <Bilingual fr="Suivant" en="Next" />
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </Card>
            </div>
          ))}

        {activeTab === "documents" && (
          <Card>
            {isLoadingDocuments ? (
              <div className="flex justify-center py-12" role="status">
                <Loader size="sm" />
              </div>
            ) : showHistory ? (
              selectedResultPdfId ? (
                isLoadingPdfHistory === selectedResultPdfId ? (
                  <div
                    className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted"
                    role="status"
                  >
                    <Loader size="sm" />
                    <Bilingual
                      fr="Chargement des résultats enregistrés..."
                      en="Loading saved results..."
                    />
                  </div>
                ) : pdfExtractionHistory[selectedResultPdfId]?.length ? (
                  <div className="space-y-4">
                    {pdfExtractionHistory[selectedResultPdfId].map((savedExtraction) => (
                      <PdfExtractionDetails
                        key={savedExtraction.id}
                        extraction={savedExtraction}
                        fallbackPdfSizeBytes={
                          documents.find((pdf) => pdf.id === selectedResultPdfId)?.size_bytes
                        }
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
                ) : (
                  <p className="rounded-md border border-dashed border-line-dashed py-12 text-center text-sm text-ink-faint">
                    <Bilingual
                      fr="Aucun résultat enregistré pour ce PDF."
                      en="No saved results for this PDF."
                    />
                  </p>
                )
              ) : (
                <>
                  {documents.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line-dashed py-12 text-center text-sm text-ink-faint">
                      <Bilingual fr="Aucun historique de téléversement." en="No upload history." />
                    </p>
                  ) : (
                    <>
                      <div className="mb-5 max-w-md">
                        <Input
                          label={<Bilingual fr="Rechercher un PDF" en="Search PDFs" />}
                          type="search"
                          value={historySearchQuery}
                          onChange={(event) => setHistorySearchQuery(event.target.value)}
                          placeholder="Rechercher par nom de fichier"
                        />
                      </div>
                      {filteredHistoryDocuments.length === 0 ? (
                        <p className="rounded-md border border-dashed border-line-dashed py-12 text-center text-sm text-ink-faint">
                          <Bilingual
                            fr="Aucun PDF ne correspond à cette recherche."
                            en="No PDFs match your search."
                          />
                        </p>
                      ) : (
                        <div className="divide-y divide-line-soft border-t border-line-soft">
                          {filteredHistoryDocuments.map((pdf) => (
                            <button
                              key={pdf.id}
                              type="button"
                              disabled={isLoadingPdfHistory !== null}
                              onClick={() => void openPdfResult(pdf)}
                              className="flex w-full items-center justify-between gap-4 px-3 py-4 text-left transition-colors hover:bg-surface-subtle disabled:cursor-wait disabled:opacity-60"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-ink-secondary">
                                  {pdf.original_name}
                                </span>
                                <time
                                  className="mt-1 block text-xs text-ink-faint"
                                  dateTime={pdf.created_at}
                                >
                                  {new Intl.DateTimeFormat("fr", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(pdf.created_at))}
                                </time>
                              </span>
                              {isLoadingPdfHistory === pdf.id && <Loader size="sm" />}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </>
              )
            ) : selectedResultPdfId ? (
              isLoadingPdfHistory === selectedResultPdfId ? (
                <div
                  className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted"
                  role="status"
                >
                  <Loader size="sm" />
                  <Bilingual
                    fr="Récupération du résultat enregistré..."
                    en="Fetching saved result..."
                  />
                </div>
              ) : selectedExtraction ? (
                <PdfExtractionDetails
                  extraction={selectedExtraction}
                  fallbackPdfSizeBytes={
                    documents.find((pdf) => pdf.id === selectedResultPdfId)?.size_bytes
                  }
                  title={<Bilingual fr="Résultat de l’analyse LLM" en="LLM analysis result" />}
                />
              ) : (
                <p className="rounded-md border border-dashed border-line-dashed py-12 text-center text-sm text-ink-faint">
                  <Bilingual
                    fr="Aucun résultat d’extraction enregistré pour ce PDF."
                    en="No saved extraction result for this PDF."
                  />
                </p>
              )
            ) : (
              <>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold">
                      <Bilingual fr="Documents PDF" en="PDF documents" />
                    </h2>
                    <p className="mt-1 text-sm text-ink-muted">
                      <Bilingual
                        fr="Téléversez et gérez vos fichiers PDF."
                        en="Upload and manage your PDF files."
                      />
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={
                        sessionDocuments.length === 0 ||
                        isUploading ||
                        isBatchExtracting ||
                        !!isExtracting
                      }
                      onClick={() => void extractAllSessionPdfs()}
                    >
                      <Bilingual
                        fr={`Tout extraire (${sessionDocuments.length})`}
                        en={`Extract all (${sessionDocuments.length})`}
                      />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isUploading || isBatchExtracting || !!isExtracting}
                      onClick={() => {
                        setSelectedResultPdfId(null);
                        setHistorySearchQuery("");
                        setShowHistory(true);
                      }}
                    >
                      <History className="mr-2 h-4 w-4" aria-hidden="true" />
                      <Bilingual fr="Historique" en="History" />
                    </Button>
                    <label
                      className={`inline-flex h-10 cursor-pointer items-center rounded-md bg-brand px-4 text-sm font-medium text-on-brand transition-colors duration-150 hover:bg-brand-hover ${isUploading || isBatchExtracting || !!isExtracting || !isUploadLimitLoaded ? "pointer-events-none opacity-60" : ""}`}
                    >
                      {isUploading ? (
                        <Bilingual fr="Téléversement..." en="Uploading PDFs..." />
                      ) : (
                        <Bilingual fr="Téléverser des PDF" en="Upload PDFs" />
                      )}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        multiple
                        onChange={uploadPdfs}
                        disabled={
                          isUploading || isBatchExtracting || !!isExtracting || !isUploadLimitLoaded
                        }
                      />
                    </label>
                  </div>
                </div>
                {(isExtracting || isBatchExtracting) && (
                  <div
                    className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-line-card bg-surface-raised px-3 py-2 text-sm text-ink-secondary"
                    role="status"
                  >
                    <Loader size="sm" />
                    {batchExtractionProgress ? (
                      <span>
                        <Bilingual
                          fr={`PDF ${batchExtractionProgress.current} sur ${batchExtractionProgress.total} : ${batchExtractionProgress.name}`}
                          en={`PDF ${batchExtractionProgress.current} of ${batchExtractionProgress.total}: ${batchExtractionProgress.name}`}
                        />
                        {" · "}
                      </span>
                    ) : isExtracting ? (
                      <span>
                        {documents.find((pdf) => pdf.id === isExtracting)?.original_name}
                        {" · "}
                      </span>
                    ) : null}
                    <span className="font-medium">
                      <ExtractionProgressLabel progress={extractionProgress} />
                    </span>
                    <div className="basis-full">
                      <ExtractionStages progress={extractionProgress} />
                    </div>
                  </div>
                )}
                <p className="mb-4 text-xs text-ink-muted">
                  <Bilingual
                    fr={`Sélectionnez jusqu’à ${maxPdfFilesPerUpload} PDF à la fois.`}
                    en={`Select up to ${maxPdfFilesPerUpload} PDFs at once.`}
                  />
                </p>

                {sessionDocuments.length === 0 ? (
                  <div className="rounded-md border border-dashed border-line-dashed py-12 text-center">
                    <p className="text-sm font-medium text-ink-secondary">
                      <Bilingual fr="Aucun PDF téléversé" en="No PDFs uploaded" />
                    </p>
                    <p className="mt-1 text-sm text-ink-faint">
                      <Bilingual
                        fr="Choisissez un PDF pour commencer."
                        en="Choose a PDF to begin."
                      />
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-line-soft border-t border-line-soft">
                    {sessionDocuments.map((pdf) => (
                      <div key={pdf.id} className="flex items-center justify-between gap-4 py-4">
                        <div className="min-w-0">
                          <button
                            type="button"
                            className="truncate text-left text-sm font-medium text-ink-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            aria-current={selectedResultPdfId === pdf.id ? "page" : undefined}
                            disabled={isLoadingPdfHistory !== null}
                            onClick={() => void openPdfResult(pdf)}
                          >
                            {pdf.original_name}
                          </button>
                          <p className="mt-1 text-xs text-ink-faint">
                            {Math.max(1, Math.round(pdf.size_bytes / 1024))} KB
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-8 w-8 shrink-0 bg-transparent p-0 shadow-none hover:translate-y-0 hover:bg-transparent hover:shadow-none active:translate-y-0 active:bg-transparent active:shadow-none disabled:bg-transparent"
                            onClick={() => void extractPdf(pdf)}
                            disabled={
                              isUploading ||
                              isBatchExtracting ||
                              (!!isExtracting && isExtracting !== pdf.id)
                            }
                            aria-label="Extraire les données"
                            title="Extraire les données"
                          >
                            <Play className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-8 w-8 shrink-0 bg-transparent p-0 shadow-none hover:translate-y-0 hover:bg-transparent hover:shadow-none active:translate-y-0 active:bg-transparent active:shadow-none disabled:bg-transparent"
                            onClick={() =>
                              PdfService.download(pdf).catch((cause) =>
                                setError(formatError(cause)),
                              )
                            }
                            aria-label="Télécharger le PDF"
                            title="Télécharger le PDF"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            className="h-8 w-8 shrink-0 border-transparent bg-transparent p-0 shadow-none hover:translate-y-0 hover:border-transparent hover:bg-transparent hover:shadow-none active:translate-y-0 active:border-transparent active:bg-transparent active:shadow-none disabled:border-transparent disabled:bg-transparent"
                            onClick={() => removePdf(pdf.id)}
                            disabled={isBatchExtracting || !!isExtracting}
                            aria-label="Supprimer le PDF"
                            title="Supprimer le PDF"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </Card>
        )}

        {activeTab === "settings" && (
          <SettingsPanel
            activeTab={activeSettingsTab}
            appearance={appearance}
            passwordData={passwordData}
            sessions={sessions}
            isSaving={isSaving}
            onTabChange={(settingsTab) => {
              setActiveSettingsTab(settingsTab);
              navigate(`/settings/${settingsTab}`);
            }}
            onAppearanceChange={setAppearance}
            onPasswordChange={setPasswordData}
            onChangePassword={changePassword}
            onRevokeSession={setSessionToRevoke}
            onRevokeAllSessions={() => setShowRevokeAllConfirmation(true)}
          />
        )}

        {activeTab === "model" && isAdmin && (
          <Card>
            <h2 className="text-base font-semibold">
              <Bilingual fr="Modèle LLM local" en="Local LLM model" />
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              <Bilingual
                fr="Sélectionnez un identifiant réellement servi par llama.cpp ou téléversez des fichiers GGUF pour une activation manuelle."
                en="Select a model ID currently served by llama.cpp, or upload GGUF files for manual activation."
              />
            </p>
            <form onSubmit={saveModelConfig} className="mt-6 space-y-4">
              <Input
                label={<Bilingual fr="Chemin ou dépôt du modèle" en="Model path or repository" />}
                type="text"
                value={llmConfig.model_path}
                onChange={(event) =>
                  setLlmConfig((current) => ({ ...current, model_path: event.target.value }))
                }
                placeholder="Qwen/Qwen3.5-4B or models/Qwen3.5-4B"
                required
              />
              <div>
                <label
                  htmlFor="llama-model-id"
                  className="mb-1 block text-sm font-medium text-ink-muted"
                >
                  <Bilingual
                    fr="Identifiant installé llama.cpp"
                    en="Installed llama.cpp model ID"
                  />
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="llama-model-id"
                    value={llmConfig.model_name}
                    onChange={(event) =>
                      setLlmConfig((current) => ({ ...current, model_name: event.target.value }))
                    }
                    required
                    className="min-w-0 flex-1 rounded-lg border border-line-card bg-surface-raised px-3 py-2 text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
                  >
                    {llmConfig.model_name && !installedModelIds.includes(llmConfig.model_name) && (
                      <option value={llmConfig.model_name}>
                        {`Configuré, non installé : ${llmConfig.model_name}`}
                      </option>
                    )}
                    {installedModelIds.map((modelId) => (
                      <option key={modelId} value={modelId}>
                        {modelId}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={refreshInstalledModelIds}
                    isLoading={isLoadingModelIds}
                    aria-label="Refresh installed llama.cpp model IDs"
                    title="Refresh installed llama.cpp model IDs"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
                {modelIdsError ? (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {modelIdsError}
                  </p>
                ) : installedModelIds.length === 0 ? (
                  <p className="mt-1 text-xs text-ink-muted">
                    <Bilingual
                      fr="Aucun modèle n’est actuellement signalé par llama.cpp."
                      en="llama.cpp currently reports no installed models."
                    />
                  </p>
                ) : !installedModelIds.includes(llmConfig.model_name) ? (
                  <p className="mt-1 text-xs text-danger">
                    <Bilingual
                      fr="L’identifiant enregistré ne correspond à aucun modèle installé. Choisissez un identifiant ci-dessus."
                      en="The saved ID does not match an installed model. Select an ID above."
                    />
                  </p>
                ) : null}
              </div>
              <Input
                label={<Bilingual fr="Mémoire maximale (Mo)" en="Maximum memory (MB)" />}
                type="number"
                min={256}
                max={1048576}
                value={llmConfig.max_memory_mb}
                onChange={(event) =>
                  setLlmConfig((current) => ({
                    ...current,
                    max_memory_mb: Number(event.target.value),
                  }))
                }
                required
              />
              <Input
                label={
                  <Bilingual
                    fr="Nombre maximal de PDF par utilisateur (par envoi et en cours d'extraction)"
                    en="Maximum PDFs per user (per upload and in extraction)"
                  />
                }
                type="number"
                min={1}
                max={100}
                value={llmConfig.max_pdf_files_per_upload}
                onChange={(event) =>
                  setLlmConfig((current) => ({
                    ...current,
                    max_pdf_files_per_upload: Number(event.target.value),
                  }))
                }
                required
              />
              <div className="mt-4">
                <label className="block text-sm font-medium text-ink-muted mb-2">
                  <Bilingual fr="Langue OCR" en="OCR language" />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {[
                    { code: "en", label: <Bilingual fr="Anglais" en="English" /> },
                    { code: "fr", label: <Bilingual fr="Français" en="French" /> },
                    {
                      code: "ch",
                      label: <Bilingual fr="Chinois simplifié" en="Chinese (Simplified)" />,
                    },
                    { code: "german", label: <Bilingual fr="Allemand" en="German" /> },
                    { code: "korean", label: <Bilingual fr="Coréen" en="Korean" /> },
                    { code: "japan", label: <Bilingual fr="Japonais" en="Japanese" /> },
                  ].map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      role="radio"
                      aria-checked={llmConfig.ocr_language === lang.code}
                      onClick={() =>
                        setLlmConfig((current) => ({ ...current, ocr_language: lang.code }))
                      }
                      className={`cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150 hover:shadow-sm ${llmConfig.ocr_language === lang.code ? "bg-brand border-brand-strong text-on-brand" : "border-line-card text-ink-muted hover:border-line-hover hover:bg-surface-subtle hover:text-ink-secondary"}`}
                    >
                      {lang.label}
                    </button>
                  ))}
                  <div className="col-span-full flex min-w-0 items-end gap-2">
                    <div className="min-w-0 w-full max-w-[240px]">
                      <Input
                        label={<Bilingual fr="Code personnalisé" en="Custom code" />}
                        type="text"
                        maxLength={10}
                        value={customOcrLanguage}
                        onChange={(event) => setCustomOcrLanguage(event.target.value)}
                        placeholder="ex. ara"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const code = customOcrLanguage.trim().toLowerCase();
                        if (code && !OCR_LANGUAGES.some((l) => l.code === code)) {
                          setLlmConfig((current) => ({ ...current, ocr_language: code }));
                          setCustomOcrLanguage("");
                        }
                      }}
                      disabled={!customOcrLanguage.trim()}
                      className="h-[42px] w-[150px] shrink-0"
                    >
                      <Bilingual fr="Ajouter" en="Add" />
                    </Button>
                  </div>
                </div>
                {customOcrLanguage && (
                  <p className="mt-1 text-xs text-ink-faint">
                    <Bilingual
                      fr="Le code sera utilisé par PaddleOCR."
                      en="Code will be used by PaddleOCR."
                    />
                  </p>
                )}
              </div>

              {/* HF Token */}
              <div className="mt-6">
                <label className="block text-sm font-medium text-ink-muted mb-2">
                  <Bilingual fr="Token Hugging Face" en="Hugging Face Token" />
                </label>
                <div className="flex w-full max-w-[440px] items-end gap-2">
                  <div className="relative min-w-0 max-w-[300px] flex-1">
                    <Input
                      type={hfTokenVisible ? "text" : "password"}
                      value={hfTokenInput}
                      onChange={(event) => setHfTokenInput(event.target.value)}
                      placeholder={hfTokenVisible ? "hf_..." : ""}
                      className="pr-12"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setHfTokenVisible((prev) => !prev)}
                      aria-label={
                        hfTokenVisible ? "Hide Hugging Face token" : "Show Hugging Face token"
                      }
                      aria-pressed={hfTokenVisible}
                      className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 border-0 bg-transparent px-0 py-0 shadow-none hover:bg-transparent hover:shadow-none"
                    >
                      {hfTokenVisible ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  {!hfTokenConfirm && hfTokenInput !== hfToken && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      className="h-[42px] w-[150px] shrink-0 whitespace-nowrap"
                      onClick={() => setHfTokenConfirm(true)}
                    >
                      <Bilingual fr="Modifier le token" en="Change token" />
                    </Button>
                  )}
                </div>
                {hfToken && (
                  <p className="mt-1 text-xs text-ink-faint">
                    <Bilingual
                      fr="Token déjà configuré. Modifier nécessite une confirmation."
                      en="Token already configured. Editing requires confirmation."
                    />
                  </p>
                )}
                {hfTokenConfirm && (
                  <div className="mt-3 p-3 rounded-lg border border-danger-line bg-danger-bg">
                    <p className="text-sm text-danger">
                      <Bilingual
                        fr="Êtes-vous sûr de vouloir modifier le token Hugging Face ?"
                        en="Are you sure you want to change the Hugging Face token?"
                      />
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setHfTokenConfirm(false)}
                      >
                        <Bilingual fr="Annuler" en="Cancel" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={saveHfToken}
                        isLoading={isSavingHfToken}
                      >
                        <Bilingual fr="Confirmer et enregistrer" en="Confirm and save" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Extraction Prompt */}
              <div className="mt-6">
                <label className="block text-sm font-medium text-ink-muted mb-2">
                  <Bilingual fr="Prompt d'extraction LLM" en="LLM Extraction Prompt" />
                </label>
                <p className="text-xs text-ink-faint mb-2">
                  <Bilingual
                    fr="Utilisez {text} comme placeholder pour le texte extrait par l'OCR."
                    en="Use {text} as placeholder for the OCR-extracted text."
                  />
                </p>
                <textarea
                  className="w-full px-3 py-2 border border-line-card bg-surface-raised text-ink placeholder:text-ink-faint rounded-lg transition-all duration-200 hover:border-line-hover hover:shadow-sm focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 font-mono text-sm"
                  rows={8}
                  value={extractionPrompt}
                  onChange={(event) => setExtractionPrompt(event.target.value)}
                  placeholder="Entrez le prompt d'extraction personnalisé..."
                ></textarea>
                <p className="mt-1 text-xs text-ink-faint">
                  <Bilingual
                    fr="Ce prompt est envoyé au LLM après l'OCR pour structurer les données extraites."
                    en="This prompt is sent to the LLM after OCR to structure the extracted data."
                  />
                </p>
              </div>

              <Button type="submit" isLoading={isSavingModel}>
                <Bilingual
                  fr="Enregistrer la configuration du modèle"
                  en="Save model configuration"
                />
              </Button>
            </form>
          </Card>
        )}

        {activeTab === "model" && isAdmin && (
          <RagDataPanel onMessage={setMessage} onError={setError} />
        )}

        {activeTab === "review" && canReview && (
          <ReviewPanel
            initialItem={(location.state as { open?: PdfReviewQueueItem } | null)?.open}
            onMessage={setMessage}
            onError={setError}
          />
        )}

        {activeTab === "users" && isAdmin && (
          <UsersPanel
            users={users}
            showCreate={showCreateAccount}
            createData={createData}
            editingAccount={editingAccount}
            isSaving={isSaving}
            onShowCreate={setShowCreateAccount}
            onCreateDataChange={setCreateData}
            onCreateAccount={createAccount}
            onEditingAccountChange={setEditingAccount}
            onSaveAccount={saveAccount}
            onRoleChange={changeRole}
            onStatusChange={changeStatus}
          />
        )}
      </Shell>

      {isModelUploadDialogOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isUploadingModelFiles) {
              setIsModelUploadDialogOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="model-upload-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto sheet animate-rise p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="model-upload-title" className="text-base font-semibold text-ink">
                  <Bilingual fr="Téléverser un modèle hors ligne" en="Upload an offline model" />
                </h2>
                <p className="mt-2 text-sm text-ink-muted">
                  <Bilingual
                    fr="Sélectionnez les fichiers GGUF du modèle, ses parties et éventuellement un projecteur. Limite de 24 Go par fichier. Les fichiers ne sont pas activés automatiquement."
                    en="Select the model GGUF file(s), shards, and optional projector. Maximum 24 GB per file. Uploads are not activated automatically."
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModelUploadDialogOpen(false)}
                disabled={isUploadingModelFiles}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Fermer"
                title="Fermer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <label
              htmlFor="gguf-model-files"
              className="mt-5 block text-sm font-medium text-ink-muted"
            >
              <Bilingual fr="Fichiers GGUF" en="GGUF files" />
            </label>
            <input
              ref={modelFilesInputRef}
              id="gguf-model-files"
              type="file"
              accept=".gguf"
              multiple
              onChange={(event) => setSelectedModelFiles(Array.from(event.target.files ?? []))}
              className="mt-1 block w-full text-sm text-ink-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand file:px-3 file:py-2 file:text-sm file:font-medium file:text-on-brand hover:file:bg-brand-hover"
            />
            {selectedModelFiles.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                {selectedModelFiles.map((file) => (
                  <li key={`${file.name}-${file.lastModified}`}>
                    {file.name} ({(file.size / 1024 ** 3).toFixed(2)} GB)
                  </li>
                ))}
              </ul>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-3"
              onClick={uploadModelFiles}
              disabled={selectedModelFiles.length === 0}
              isLoading={isUploadingModelFiles}
            >
              <Bilingual fr="Téléverser les fichiers" en="Upload files" />
            </Button>
            <p className="mt-3 text-xs text-ink-muted">
              <Bilingual
                fr="Pour les activer, configurez LLAMA_MODEL_PATH_IN_CONTAINER et redémarrez llama.cpp. Pour un projecteur, ajoutez aussi l’option --mmproj. Ensuite, actualisez la liste des identifiants."
                en="To activate them, set LLAMA_MODEL_PATH_IN_CONTAINER and restart llama.cpp. For a projector, also configure --mmproj. Then refresh the model IDs."
              />
            </p>
            {uploadedModelFiles.length > 0 && (
              <ul
                role="status"
                className="mt-3 space-y-1 border-t border-line-soft pt-3 text-xs text-ink-secondary"
              >
                {uploadedModelFiles.map((file) => (
                  <li key={file.filename}>
                    {file.filename}: <code>{file.path}</code>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {sessionToRevoke && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSessionToRevoke(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-session-title"
            className="w-full max-w-sm sheet animate-rise p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="revoke-session-title" className="text-base font-semibold text-ink">
                  <Bilingual fr="Supprimer la session" en="Delete session" />
                </h2>
                <p className="mt-2 text-sm text-ink-muted">
                  <Bilingual
                    fr="Voulez-vous vraiment supprimer cette session ? L'appareil devra se reconnecter."
                    en="Are you sure you want to delete this session? The device will need to sign in again."
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSessionToRevoke(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle"
                aria-label="Fermer"
                title="Fermer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setSessionToRevoke(null)}>
                <Bilingual fr="Annuler" en="Cancel" />
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  const tokenId = sessionToRevoke;
                  setSessionToRevoke(null);
                  if (tokenId) void revokeSession(tokenId);
                }}
              >
                <Bilingual fr="Supprimer" en="Delete" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {showRevokeAllConfirmation && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowRevokeAllConfirmation(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-all-title"
            className="w-full max-w-sm sheet animate-rise p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="revoke-all-title" className="text-base font-semibold text-ink">
                  <Bilingual fr="Supprimer toutes les sessions" en="Delete all sessions" />
                </h2>
                <p className="mt-2 text-sm text-ink-muted">
                  <Bilingual
                    fr="Voulez-vous vraiment supprimer toutes les sessions actives ? Vous devrez vous reconnecter."
                    en="Are you sure you want to delete all active sessions? You will need to sign in again."
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRevokeAllConfirmation(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle"
                aria-label="Fermer"
                title="Fermer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowRevokeAllConfirmation(false)}
              >
                <Bilingual fr="Annuler" en="Cancel" />
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setShowRevokeAllConfirmation(false);
                  void revokeAllSessions();
                }}
              >
                <Bilingual fr="Supprimer tout" en="Delete all" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {overviewDeletePdfId && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isDeletingOverviewPdf) {
              setOverviewDeletePdfId(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-overview-pdfs-title"
            className="w-full max-w-md sheet animate-rise p-6 shadow-xl"
          >
            <h2 id="delete-overview-pdfs-title" className="text-base font-semibold text-ink">
              <Bilingual fr="Supprimer le PDF ?" en="Delete this PDF?" />
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              <Bilingual
                fr="Cette action supprime définitivement le fichier PDF et ses données d’extraction."
                en="This permanently deletes the PDF file and its extraction data."
              />
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setOverviewDeletePdfId(null)}
                disabled={isDeletingOverviewPdf}
              >
                <Bilingual fr="Annuler" en="Cancel" />
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  void deleteOverviewPdf();
                }}
                isLoading={isDeletingOverviewPdf}
              >
                <Bilingual fr="Supprimer" en="Delete" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {showLogoutConfirmation && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowLogoutConfirmation(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-title"
            className="w-full max-w-md sheet animate-rise p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="logout-title" className="text-base font-semibold text-ink">
                  <Bilingual fr="Se déconnecter" en="Sign out" />
                </h2>
                <p className="mt-2 text-sm text-ink-muted">
                  <Bilingual
                    fr="Voulez-vous vraiment quitter PDF LLM ?"
                    en="Are you sure you want to sign out of PDF LLM?"
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLogoutConfirmation(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle"
                aria-label="Fermer"
                title="Fermer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowLogoutConfirmation(false)}
              >
                <Bilingual fr="Annuler" en="Cancel" />
              </Button>
              <Button type="button" variant="danger" onClick={logout}>
                <Bilingual fr="Se déconnecter" en="Sign out" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {(message || error) && (
        <Toast
          message={error || message || ""}
          type={error ? "error" : "success"}
          visible={toastVisible}
          onClose={() => {
            setToastVisible(false);
            window.setTimeout(() => {
              setMessage(null);
              setError(null);
            }, 300);
          }}
        />
      )}
    </>
  );
}
