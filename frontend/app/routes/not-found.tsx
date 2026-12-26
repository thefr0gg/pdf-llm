import { Link } from "react-router";
import { Bilingual } from "~/lib/i18n";

export default function NotFoundPage() {
  return (
    <main className="min-h-screen bg-canvas px-4 py-10 text-ink">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-[1120px] items-center justify-center">
        <section className="text-center">
          <p className="mt-6 text-sm font-semibold uppercase tracking-[0.12em] text-brand-strong">404 Error</p>
          <h1 className="mt-3 text-4xl font-semibold text-ink sm:text-5xl"><Bilingual fr="Page introuvable" en="Page not found" /></h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-ink-muted sm:text-base">
            <Bilingual fr="La page demandée n'existe pas ou a été déplacée." en="The page you requested doesn't exist or may have moved." />
          </p>
          <Link
            to="/documents"
            className="mt-7 inline-flex h-10 items-center justify-center rounded-md bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-strong"
          >
            <Bilingual fr="Retour aux documents" en="Back to documents" />
          </Link>
        </section>
      </div>
    </main>
  );
}
