import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Toast } from "~/components/layout/toast";
import { createLogger } from "~/lib/logger";
import { formatError } from "~/lib/utils";

const log = createLogger("App");

export interface Notify {
  success: (message: string) => void;
  error: (message: string) => void;
  /** Log the cause of a failure and show its message. */
  failure: (cause: unknown) => void;
  clear: () => void;
}

const NotifyContext = createContext<Notify | null>(null);

/** Messages shown to the user. The returned object never changes. */
export function useNotify(): Notify {
  const notify = useContext(NotifyContext);
  if (!notify) throw new Error("useNotify needs the app layout");
  return notify;
}

/** Holds the toast. It is cleared when `page` changes. */
export function NotifyProvider({ page, children }: { page: string; children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [shownOn, setShownOn] = useState(page);

  // Reset while rendering, so a new page's own messages are not wiped by an effect.
  if (page !== shownOn) {
    setShownOn(page);
    setMessage(null);
    setError(null);
  }

  const notify = useMemo<Notify>(
    () => ({
      success: setMessage,
      error: setError,
      failure: (cause) => {
        log.error("Request failed", cause);
        setError(formatError(cause));
      },
      clear: () => {
        setMessage(null);
        setError(null);
      },
    }),
    [],
  );

  useEffect(() => {
    if (!message && !error) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const fadeTimer = window.setTimeout(() => setVisible(false), 3200);
    const clearTimer = window.setTimeout(notify.clear, 3500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [message, error, notify]);

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      {(message || error) && (
        <Toast
          message={error || message || ""}
          type={error ? "error" : "success"}
          visible={visible}
          onClose={() => {
            setVisible(false);
            window.setTimeout(notify.clear, 300);
          }}
        />
      )}
    </NotifyContext.Provider>
  );
}
