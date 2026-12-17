import { Check, Globe, Laptop, Monitor, Moon, Smartphone, Sun, Trash2 } from "lucide-react";
import { Button, Card, Input } from "~/components/common";
import type { Session } from "~/services/auth.service";
import { Bilingual } from "~/lib/i18n";

export type Appearance = "light" | "dark" | "system";
export type SettingsTab = "appearance" | "password" | "devices";

interface SettingsPanelProps {
  activeTab: SettingsTab;
  appearance: Appearance;
  passwordData: { oldPassword: string; newPassword: string; confirmPassword: string };
  sessions: Session[];
  isSaving: boolean;
  onTabChange: (tab: SettingsTab) => void;
  onAppearanceChange: (appearance: Appearance) => void;
  onPasswordChange: (passwordData: { oldPassword: string; newPassword: string; confirmPassword: string }) => void;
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
      <nav className="grid grid-cols-1 gap-1 rounded-lg border border-[#b3b5b7] bg-[#f5f3f4] p-1 sm:grid-cols-3" aria-label="Settings sections">
        {([
          ["appearance", <Bilingual fr="Apparence" en="Appearance" />],
          ["password", <Bilingual fr="Mot de passe" en="Password" />],
          ["devices", <Bilingual fr="Appareils" en="Devices" />],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTabChange(id)}
            className={`min-w-0 cursor-pointer rounded-md px-3 py-2.5 text-center text-sm font-medium transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm ${activeTab === id ? "bg-[#edf4ff] text-[#175cd3]" : "text-[#667085] hover:bg-[#f7f8fa] hover:text-[#344054]"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === "appearance" && (
        <Card className="w-full rounded-lg shadow-none">
          <h2 className="text-base font-semibold"><Bilingual fr="Apparence" en="Appearance" /></h2>
          <p className="mt-1 text-sm text-[#667085]"><Bilingual fr="Choisissez l'apparence de PDF Workspace sur cet appareil." en="Choose how PDF Workspace looks on this device." /></p>
          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Appearance">
            {([["light", "Light", Sun], ["dark", "Dark", Moon], ["system", "System", Monitor]] as const).map(([value, label, Icon]) => {
              const selected = appearance === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onAppearanceChange(value)}
                  className={`relative flex min-h-24 cursor-pointer items-center gap-3 rounded-lg border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 ${selected ? "border-[#817a79] bg-[#b1a7a6] text-[#161a1d]" : "border-[#b3b5b7] text-[#62686c] hover:border-[#817a79] hover:bg-[#f5f3f4]"}`}
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${value === "dark" ? "bg-[#161a1d] text-[#f5f3f4]" : value === "light" ? "bg-[#f5f3f4] text-[#161a1d] ring-1 ring-[#b3b5b7]" : "bg-[#b1a7a6] text-[#161a1d]"}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{label}</p>
                    <p className="mt-0.5 text-xs opacity-75">{value === "system" ? "Match device" : `${label} theme`}</p>
                  </div>
                  {selected && (
                    <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border border-[#161a1d] bg-[#161a1d] text-[#f5f3f4]">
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
        <Card className="w-full rounded-lg shadow-none">
          <h2 className="text-base font-semibold"><Bilingual fr="Mot de passe" en="Password" /></h2>
          <p className="mt-1 text-sm text-[#667085]"><Bilingual fr="Modifier votre mot de passe déconnectera toutes les sessions actives." en="Changing your password signs out all active sessions." /></p>
          <form onSubmit={onChangePassword} className="mt-5 space-y-4">
            <div className="max-w-md space-y-4">
              <Input label={<Bilingual fr="Mot de passe actuel" en="Current password" />} type="password" value={passwordData.oldPassword} onChange={(event) => onPasswordChange({ ...passwordData, oldPassword: event.target.value })} required />
              <Input label={<Bilingual fr="Nouveau mot de passe" en="New password" />} type="password" value={passwordData.newPassword} onChange={(event) => onPasswordChange({ ...passwordData, newPassword: event.target.value })} required />
              <Input label={<Bilingual fr="Confirmer le nouveau mot de passe" en="Confirm new password" />} type="password" value={passwordData.confirmPassword} onChange={(event) => onPasswordChange({ ...passwordData, confirmPassword: event.target.value })} required />
            </div>
            <Button type="submit" isLoading={isSaving}><Bilingual fr="Réinitialiser le mot de passe" en="Reset password" /></Button>
          </form>
        </Card>
      )}

      {activeTab === "devices" && (
        <Card className="rounded-lg shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold"><Bilingual fr="Appareils connectés" en="Connected devices" /></h2>
              <p className="mt-1 text-sm text-[#667085]"><Bilingual fr="Sessions actives pour ce compte." en="Sessions where this account is currently signed in." /></p>
            </div>
            {sessions.length > 0 && <Button type="button" variant="danger" size="sm" onClick={onRevokeAllSessions}><Bilingual fr="Déconnecter tous les appareils" en="Sign out all devices" /></Button>}
          </div>
          <div className="mt-5 divide-y divide-[#edf0f3] border-t border-[#edf0f3]">
            {sessions.length === 0 ? (
              <p className="py-6 text-sm text-[#98a2b3]"><Bilingual fr="Aucune session active." en="No active sessions." /></p>
            ) : sessions.map((session) => {
              const sessionText = session.device_id.toLowerCase();
              const browser = /edg\/|edgios|edge/.test(sessionText)
                ? "Edge"
                : /chrome|chromium/.test(sessionText)
                  ? "Chrome"
                  : /firefox/.test(sessionText)
                    ? "Firefox"
                    : /safari/.test(sessionText)
                      ? "Safari"
                      : "Browser";
              const DeviceIcon = /mobile|android|iphone|ipad/.test(sessionText) ? Smartphone : /tablet/.test(sessionText) ? Laptop : Monitor;
              const parts = session.device_id.split(" |");
              const ipAddress = parts[0]?.trim();
              return (
              <div key={session.token_id} className="flex items-center justify-between gap-4 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#e7e9ed] bg-[#f7f8fa] text-[#667085]">
                    <DeviceIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#344054]">{browser} {ipAddress ? `· ${ipAddress}` : ""}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#98a2b3]">
                      <Globe className="h-3 w-3" aria-hidden="true" />
                      {session.is_current ? "Cet appareil" : "Connecté"} · {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(session.created_at))}
                    </p>
                  </div>
                </div>
                {!session.is_current && (
                  <button type="button" onClick={() => onRevokeSession(session.token_id)} className="shrink-0 rounded-md p-2 text-[#667085] hover:bg-[#f7f8fa] hover:text-[#b42318]" aria-label="Révoquer la session" title="Révoquer la session">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
