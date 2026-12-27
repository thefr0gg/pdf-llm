import { Check, Monitor, Moon, Sun } from "lucide-react";
import { Card } from "~/components/ui";
import { useSession } from "~/features/session/session";
import { Bilingual } from "~/lib/i18n";

export function AppearanceSettings() {
  const { appearance, setAppearance } = useSession();

  return (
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
              onClick={() => setAppearance(value)}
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
  );
}
