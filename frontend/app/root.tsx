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

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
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
    <main className="min-h-screen bg-[#f7f8fa] px-4 py-10 text-[#1f2933]">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-[1120px] items-center justify-center">
        {isNotFound ? (
          <section className="text-center">
            <p className="mt-6 text-sm font-semibold uppercase tracking-[0.12em] text-[#817a79]">404 Error</p>
            <h1 className="mt-3 text-4xl font-semibold text-[#202939] sm:text-5xl"><Bilingual fr="Page introuvable" en="Page not found" /></h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-[#667085] sm:text-base">
              The page you requested doesn't exist or may have moved.
            </p>
            <Link
              to="/documents"
              className="mt-7 inline-flex h-10 items-center justify-center rounded-md bg-[#b1a7a6] px-5 text-sm font-medium text-[#161a1d] hover:bg-[#817a79]"
            >
              <Bilingual fr="Retour aux documents" en="Back to documents" />
            </Link>
          </section>
        ) : (
          <section className="w-full max-w-md text-center">
            <h1 className="text-5xl font-bold text-[#202939]">{message}</h1>
            <p className="mt-4 text-base text-[#667085]">{details}</p>
            {stack && (
              <pre className="mt-6 w-full overflow-x-auto rounded-lg border border-[#b3b5b7] bg-[#d3d3d3] p-4 text-left text-sm">
                <code>{stack}</code>
              </pre>
            )}
            <Link
              to="/documents"
              className="mt-7 inline-flex h-10 items-center justify-center rounded-md bg-[#b1a7a6] px-5 text-sm font-medium text-[#161a1d] hover:bg-[#817a79]"
            >
              <Bilingual fr="Accéder aux documents" en="Go to documents" />
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}
