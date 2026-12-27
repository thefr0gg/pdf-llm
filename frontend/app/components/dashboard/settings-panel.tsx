import { Check, Globe, Laptop, Monitor, Moon, Smartphone, Sun, Trash2 } from "lucide-react";
import { Button, Card, Input } from "~/components/common";
import type { Session } from "~/services/auth.service";
import { Bilingual } from "~/lib/i18n";
import type { Appearance } from "~/lib/theme";

export type SettingsTab = "appearance" | "password" | "devices";

interface SettingsPanelProps {
  activeTab: SettingsTab;
  appearance: Appearance;
  passwordData: { oldPassword: string; newPassword: string; confirmPassword: string };
  sessions: Session[];
  isSaving: boolean;
  onTabChange: (tab: SettingsTab) => void;
  onAppearanceChange: (appearance: Appearance) => void;
  onPasswordChange: (passwordData: {
    oldPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => void;
  onChangePassword: (event: React.FormEvent) => void;
  onRevokeSession: (tokenId: string) => void;
  onRevokeAllSessions: () => void;
}

export function SettingsPanel({
  activeTab,
  appearance,
  passwordData,
  sessions,
  isSaving,
  onTabChange,
  onAppearanceChange,
  onPasswordChange,
  onChangePassword,
  onRevokeSession,
  onRevokeAllSessions,
}: SettingsPanelProps) {
  return (
    <div className="grid items-start gap-4">
      <nav
        className="grid grid-cols-1 border-b border-line sm:grid-cols-3"
        aria-label="Settings sections"
      >
        {(
          [
            ["appearance", <Bilingual fr="Apparence" en="Appearance" />],
            ["password", <Bilingual fr="Mot de passe" en="Password" />],
            ["devices", <Bilingual fr="Appareils" en="Devices" />],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTabChange(id)}
            className={`min-w-0 cursor-pointer border-b-[3px] px-3 py-2.5 text-center text-sm font-medium ${activeTab === id ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === "appearance" && (
        <Card className="w-full">
          <h2 className="text-base font-semibold">
            <Bilingual fr="Apparence" en="Appearance" />
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            <Bilingual
              fr="Choisissez l'apparence de PDF LLM sur cet appareil."
              en="Choose how PDF Workspace looks on this device."
            />
          </p>
          <div
            className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Apparence"
          >
            {(
              [
                ["light", "Clair", Sun],
                ["dark", "Sombre", Moon],
                ["system", "Système", Monitor],
              ] as const
            ).map(([value, label, Icon]) => {
              const selected = appearance === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onAppearanceChange(value)}
                  className={`relative flex min-h-24 cursor-pointer items-center gap-3 rounded-[3px] border-2 p-3 text-left ${selected ? "border-brand bg-surface-subtle text-ink" : "border-line text-ink-muted hover:border-line-strong"}`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${value === "dark" ? "bg-preview-dark text-preview-dark-ink ring-1 ring-line" : value === "light" ? "bg-preview-light text-preview-light-ink ring-1 ring-line" : "bg-brand text-on-brand"}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{label}</p>
                    <p className="mt-0.5 text-xs opacity-75">
                      {value === "system" ? "Comme l’appareil" : `Thème ${label.toLowerCase()}`}
                    </p>
                  </div>
                  {selected && (
                    <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-on-brand">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {activeTab === "password" && (
        <Card className="w-full">
          <h2 className="text-base font-semibold">
            <Bilingual fr="Mot de passe" en="Password" />
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            <Bilingual
              fr="Modifier votre mot de passe déconnectera toutes les sessions actives."
              en="Changing your password signs out all active sessions."
            />
          </p>
          <form onSubmit={onChangePassword} className="mt-5 space-y-4">
            <div className="max-w-md space-y-4">
              <Input
                label={<Bilingual fr="Mot de passe actuel" en="Current password" />}
                type="password"
                value={passwordData.oldPassword}
                onChange={(event) =>
                  onPasswordChange({ ...passwordData, oldPassword: event.target.value })
                }
                required
              />
              <Input
                label={<Bilingual fr="Nouveau mot de passe" en="New password" />}
                type="password"
                value={passwordData.newPassword}
                onChange={(event) =>
                  onPasswordChange({ ...passwordData, newPassword: event.target.value })
                }
                required
              />
              <Input
                label={
                  <Bilingual fr="Confirmer le nouveau mot de passe" en="Confirm new password" />
                }
                type="password"
                value={passwordData.confirmPassword}
                onChange={(event) =>
                  onPasswordChange({ ...passwordData, confirmPassword: event.target.value })
                }
                required
              />
            </div>
            <Button type="submit" isLoading={isSaving}>
              <Bilingual fr="Réinitialiser le mot de passe" en="Reset password" />
            </Button>
          </form>
        </Card>
      )}

      {activeTab === "devices" && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">
                <Bilingual fr="Appareils connectés" en="Connected devices" />
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                <Bilingual
                  fr="Sessions actives pour ce compte."
                  en="Sessions where this account is currently signed in."
                />
              </p>
            </div>
            {sessions.length > 0 && (
              <Button type="button" variant="danger" size="sm" onClick={onRevokeAllSessions}>
                <Bilingual fr="Déconnecter tous les appareils" en="Sign out all devices" />
              </Button>
            )}
          </div>
          <div className="mt-5 divide-y divide-line-soft border-t border-line-soft">
            {sessions.length === 0 ? (
              <p className="py-6 text-sm text-ink-faint">
                <Bilingual fr="Aucune session active." en="No active sessions." />
              </p>
            ) : (
              sessions.map((session) => {
                const sessionText = session.device_id.toLowerCase();
                const browser = /edg\/|edgios|edge/.test(sessionText)
                  ? "Edge"
                  : /chrome|chromium/.test(sessionText)
                    ? "Chrome"
                    : /firefox/.test(sessionText)
                      ? "Firefox"
                      : /safari/.test(sessionText)
                        ? "Safari"
                        : "Navigateur";
                const DeviceIcon = /mobile|android|iphone|ipad/.test(sessionText)
                  ? Smartphone
                  : /tablet/.test(sessionText)
                    ? Laptop
                    : Monitor;
                const parts = session.device_id.split(" |");
                const ipAddress = parts[0]?.trim();
                return (
                  <div
                    key={session.token_id}
                    className="flex items-center justify-between gap-4 py-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line-soft bg-surface-subtle text-ink-muted">
                        <DeviceIcon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink-secondary">
                          {browser} {ipAddress ? `· ${ipAddress}` : ""}
                        </p>
                        <p className="mt-1 flex items-center gap-1 text-xs text-ink-faint">
                          <Globe className="h-3 w-3" aria-hidden="true" />
                          {session.is_current ? "Cet appareil" : "Connecté"} ·{" "}
                          {new Intl.DateTimeFormat("fr", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(session.created_at))}
                        </p>
                      </div>
                    </div>
                    {!session.is_current && (
                      <button
                        type="button"
                        onClick={() => onRevokeSession(session.token_id)}
                        className="shrink-0 rounded-md p-2 text-ink-muted hover:bg-surface-hover hover:text-danger"
                        aria-label="Révoquer la session"
                        title="Révoquer la session"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
