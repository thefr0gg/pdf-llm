import { useEffect } from "react";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import { Bilingual } from "./lib/i18n";
import { APPEARANCE_STORAGE_KEY, applyAppearance, getStoredAppearance } from "./lib/theme";
// Fonts ship with the app, so no page load depends on an outside server.
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./app.css";

const themeInitScript = `(function(){try{var key=${JSON.stringify(APPEARANCE_STORAGE_KEY)};var saved=window.localStorage.getItem(key);var mode=saved==="light"||saved==="dark"||saved==="system"?saved:"system";var dark=mode==="dark"||(mode==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var theme=dark?"dark":"light";document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;}catch(error){document.documentElement.dataset.theme="light";document.documentElement.style.colorScheme="light";}})();`;

function ThemeBoot() {
  useEffect(() => {
    applyAppearance(getStoredAppearance());

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = () => {
      if (getStoredAppearance() === "system") applyAppearance("system");
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== APPEARANCE_STORAGE_KEY) return;
      applyAppearance(getStoredAppearance());
    };

    media.addEventListener("change", handleSystemChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      media.removeEventListener("change", handleSystemChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return null;
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <Meta />
        <Links />
      </head>
      <body>
        <ThemeBoot />
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Un problème est survenu";
  let details = "Une erreur inattendue s'est produite.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Erreur";
    details =
      error.status === 404 ? "La page demandée est introuvable." : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  const isNotFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <main className="flex min-h-screen items-center bg-canvas px-4 py-10 text-ink">
      <section className="sheet reveal mx-auto w-full max-w-lg p-8">
        <p className="w-fit">
          <span className="stamp text-danger">{isNotFound ? "Introuvable" : "Erreur"}</span>
        </p>
        <h1 className="mt-6 text-3xl font-semibold">
          {isNotFound ? <Bilingual fr="Page introuvable" en="Page not found" /> : message}
        </h1>
        <p className="mt-3 text-ink-muted">{details}</p>
        {stack && (
          <pre className="mt-6 overflow-x-auto rounded-md border border-line bg-surface-subtle p-4 font-mono text-sm">
            <code>{stack}</code>
          </pre>
        )}
        <Link
          to="/documents"
          className="mt-7 inline-flex h-10 items-center rounded-md bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-hover"
        >
          <Bilingual fr="Retour aux documents" en="Back to documents" />
        </Link>
      </section>
    </main>
  );
}
