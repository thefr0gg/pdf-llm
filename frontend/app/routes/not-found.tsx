import { Link } from "react-router";
import { Bilingual } from "~/lib/i18n";
import { pageTitle } from "~/lib/page-title";

export const meta = () => pageTitle("Page introuvable");

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center bg-canvas px-4 py-10 text-ink">
      <section className="sheet reveal mx-auto w-full max-w-lg p-8">
        <p className="w-fit">
          <span className="stamp text-danger">Introuvable</span>
        </p>
        <h1 className="mt-6 text-3xl font-semibold">
          <Bilingual fr="Page introuvable" en="Page not found" />
        </h1>
        <p className="mt-3 text-ink-muted">
          <Bilingual
            fr="La page demandée n'existe pas ou a été déplacée."
            en="The page you requested doesn't exist or may have moved."
          />
        </p>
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
