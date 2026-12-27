import { Globe, Laptop, Monitor, Smartphone, Trash2 } from "lucide-react";
import { formatDateTime } from "~/lib/format";
import type { Session } from "~/services/auth.service";

/** The browser, address and kind of device, read from the session's device id. */
function describeDevice(deviceId: string) {
  const text = deviceId.toLowerCase();
  const browser = /edg\/|edgios|edge/.test(text)
    ? "Edge"
    : /chrome|chromium/.test(text)
      ? "Chrome"
      : /firefox/.test(text)
        ? "Firefox"
        : /safari/.test(text)
          ? "Safari"
          : "Navigateur";
  const Icon = /mobile|android|iphone|ipad/.test(text)
    ? Smartphone
    : /tablet/.test(text)
      ? Laptop
      : Monitor;
  return { browser, Icon, ipAddress: deviceId.split(" |")[0]?.trim() };
}

export function SessionListItem({
  session,
  onRevoke,
}: {
  session: Session;
  onRevoke: (tokenId: string) => void;
}) {
  const { browser, Icon, ipAddress } = describeDevice(session.device_id);

  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line-soft bg-surface-subtle text-ink-muted">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink-secondary">
            {browser} {ipAddress ? `· ${ipAddress}` : ""}
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-ink-faint">
            <Globe className="h-3 w-3" aria-hidden="true" />
            {session.is_current ? "Cet appareil" : "Connecté"} ·{" "}
            {formatDateTime(session.created_at)}
          </p>
        </div>
      </div>
      {!session.is_current && (
        <button
          type="button"
          onClick={() => onRevoke(session.token_id)}
          className="shrink-0 rounded-md p-2 text-ink-muted hover:bg-surface-hover hover:text-danger"
          aria-label="Révoquer la session"
          title="Révoquer la session"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
