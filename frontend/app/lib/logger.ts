/** Console logging with the part of the app as a prefix, e.g. "[PDF] …". */
export function createLogger(scope: string) {
  const prefix = `[${scope}]`;
  return {
    debug: (message: string, details?: unknown) => console.debug(prefix, message, details ?? ""),
    info: (message: string, details?: unknown) => console.info(prefix, message, details ?? ""),
    warn: (message: string, details?: unknown) => console.warn(prefix, message, details ?? ""),
    error: (message: string, details?: unknown) => console.error(prefix, message, details ?? ""),
  };
}
