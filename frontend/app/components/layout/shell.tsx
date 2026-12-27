import { useEffect, useState, type ReactNode } from "react";
import { LogOut } from "lucide-react";
import { Bilingual } from "~/lib/i18n";

export interface ShellTab {
  id: string;
  path: string;
  label: ReactNode;
}

// The page is revealed once per visit, not every time a section changes.
let revealed = false;

interface ShellProps {
  tabs: ShellTab[];
  activeTab: string;
  busy: boolean;
  userName: string;
  role: ReactNode;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  children: ReactNode;
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="stamp text-brand">PDF</span>
      <span className="font-display text-lg font-bold">LLM</span>
    </span>
  );
}

export function Shell({
  tabs,
  activeTab,
  busy,
  userName,
  role,
  onNavigate,
  onLogout,
  children,
}: ShellProps) {
  const [reveal, setReveal] = useState(() => !revealed);

  useEffect(() => {
    revealed = true;
    const timer = window.setTimeout(() => setReveal(false), 900);
    return () => window.clearTimeout(timer);
  }, []);

  const main = tabs.filter((tab) => tab.id !== "settings");
  const settings = tabs.find((tab) => tab.id === "settings");

  // In the sidebar the current tab is a folder divider joined to the page.
  const divider = (tab: ShellTab) => (
    <button
      key={tab.id}
      type="button"
      disabled={busy}
      aria-current={activeTab === tab.id ? "page" : undefined}
      onClick={() => onNavigate(tab.path)}
      className={`block w-full rounded-l-md border-l-4 py-2.5 pl-3 text-left text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
        activeTab === tab.id
          ? "border-brand bg-canvas text-ink"
          : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink"
      }`}
    >
      {tab.label}
    </button>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[232px] flex-col bg-surface-track py-5 pl-4 lg:flex">
        <div className="flex h-11 items-center px-1">
          <Brand />
        </div>
        <nav className="mt-8 flex-1 space-y-1">{main.map(divider)}</nav>
        {settings && divider(settings)}
        <div className="mr-4 mt-4 border-t border-line pt-4">
          <p className="truncate px-1 text-sm font-semibold">{userName}</p>
          <p className="px-1 text-xs text-ink-muted">{role}</p>
          <button
            type="button"
            onClick={onLogout}
            className="mt-2 flex w-full items-center gap-2 rounded-md px-1 py-2 text-left text-sm font-medium text-danger hover:bg-danger-bg"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <Bilingual fr="Se déconnecter" en="Sign out" />
          </button>
        </div>
      </aside>

      <main className="min-h-screen lg:ml-[232px]">
        <header className="sticky top-0 z-10 bg-surface-track px-4 pt-3 lg:hidden">
          <div className="flex items-center justify-between">
            <Brand />
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1 text-sm font-medium text-danger"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <Bilingual fr="Se déconnecter" en="Sign out" />
            </button>
          </div>
          <nav className="mt-3 flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {[...main, ...(settings ? [settings] : [])].map((tab) => (
              <button
                key={tab.id}
                type="button"
                disabled={busy}
                aria-current={activeTab === tab.id ? "page" : undefined}
                onClick={() => onNavigate(tab.path)}
                className={`shrink-0 rounded-t-md border-b-0 px-3 py-2 text-sm font-medium disabled:opacity-50 ${activeTab === tab.id ? "bg-canvas text-ink" : "text-ink-muted"}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </header>
        <div
          className={`mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 ${reveal ? "reveal" : ""}`}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
