import { Navigate, useLocation, useNavigate } from "react-router";
import { PageHeader } from "~/components/ui";
import { AppearanceSettings } from "~/features/settings/appearance-settings";
import { DeviceSettings } from "~/features/settings/device-settings";
import { PasswordSettings } from "~/features/settings/password-settings";
import { Bilingual } from "~/lib/i18n";
import { pageTitle } from "~/lib/page-title";
import type { Route } from "./+types/settings";

const SECTIONS = [
  {
    id: "appearance",
    label: <Bilingual fr="Apparence" en="Appearance" />,
    title: "Apparence",
    Panel: AppearanceSettings,
  },
  {
    id: "password",
    label: <Bilingual fr="Mot de passe" en="Password" />,
    title: "Mot de passe",
    Panel: PasswordSettings,
  },
  {
    id: "devices",
    label: <Bilingual fr="Appareils" en="Devices" />,
    title: "Appareils",
    Panel: DeviceSettings,
  },
];

export function meta({ location }: Route.MetaArgs) {
  const section = SECTIONS.find(({ id }) => id === location.pathname.split("/")[2]);
  return pageTitle(section ? `${section.title} - Paramètres` : "Paramètres");
}

export default function SettingsRoute() {
  const navigate = useNavigate();
  const active = useLocation().pathname.split("/")[2];
  const section = SECTIONS.find(({ id }) => id === active);
  if (!section) return <Navigate to="/settings/appearance" replace />;
  const { Panel } = section;

  return (
    <>
      <PageHeader title={<Bilingual fr="Paramètres" en="Settings" />} />
      <div className="grid items-start gap-4">
        <nav
          className="grid grid-cols-1 border-b border-line sm:grid-cols-3"
          aria-label="Settings sections"
        >
          {SECTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(`/settings/${id}`)}
              className={`min-w-0 cursor-pointer border-b-[3px] px-3 py-2.5 text-center text-sm font-medium ${active === id ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <Panel />
      </div>
    </>
  );
}
