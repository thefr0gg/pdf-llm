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
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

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
  let message = "Oops!";
  let details = "Une erreur inattendue s'est produite.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "La page demandée est introuvable."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  const isNotFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <main className="min-h-screen bg-canvas px-4 py-10 text-ink">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-[1120px] items-center justify-center">
        {isNotFound ? (
          <section className="text-center">
            <p className="mt-6 text-sm font-semibold uppercase tracking-[0.12em] text-brand-strong">404 Error</p>
            <h1 className="mt-3 text-4xl font-semibold text-ink sm:text-5xl"><Bilingual fr="Page introuvable" en="Page not found" /></h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-ink-muted sm:text-base">
              The page you requested doesn't exist or may have moved.
            </p>
            <Link
              to="/documents"
              className="mt-7 inline-flex h-10 items-center justify-center rounded-md bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-strong"
            >
              <Bilingual fr="Retour aux documents" en="Back to documents" />
            </Link>
          </section>
        ) : (
          <section className="w-full max-w-md text-center">
            <h1 className="text-5xl font-bold text-ink">{message}</h1>
            <p className="mt-4 text-base text-ink-muted">{details}</p>
            {stack && (
              <pre className="mt-6 w-full overflow-x-auto rounded-lg border border-line bg-surface p-4 text-left text-sm">
                <code>{stack}</code>
              </pre>
            )}
            <Link
              to="/documents"
              className="mt-7 inline-flex h-10 items-center justify-center rounded-md bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-strong"
            >
              <Bilingual fr="Accéder aux documents" en="Go to documents" />
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}
