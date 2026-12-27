import { CheckCircle2, XCircle, X } from "lucide-react";

interface ToastProps {
  message: string;
  type: "success" | "error";
  visible: boolean;
  onClose: () => void;
}

export function Toast({ message, type, visible, onClose }: ToastProps) {
  return (
    <div
      role={type === "error" ? "alert" : "status"}
      aria-live="polite"
      className={`fixed right-4 top-20 z-[70] flex max-w-sm items-start gap-3 rounded-[3px] border border-l-4 px-4 py-3 shadow-lg transition-all duration-300 ${visible ? "translate-y-0 opacity-100" : "-translate-y-2 pointer-events-none opacity-0"} ${type === "success" ? "border-success-line bg-success-bg text-success" : "border-danger-line bg-danger-bg-soft text-danger"}`}
    >
      {type === "success" ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      ) : (
        <XCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      )}
      <p
        className={`min-w-0 flex-1 text-sm font-medium ${type === "success" ? "text-success" : "text-danger"}`}
      >
        {message}
      </p>
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 opacity-70 transition-opacity hover:opacity-100"
        aria-label="Fermer la notification"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
