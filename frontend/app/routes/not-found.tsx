import { Link } from "react-router";
import { Bilingual } from "~/lib/i18n";

export default function NotFoundPage() {
  return (
    <main className="min-h-screen bg-[#f7f8fa] px-4 py-10 text-[#1f2933]">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-[1120px] items-center justify-center">
        <section className="text-center">
          <p className="mt-6 text-sm font-semibold uppercase tracking-[0.12em] text-[#817a79]">404 Error</p>
          <h1 className="mt-3 text-4xl font-semibold text-[#202939] sm:text-5xl"><Bilingual fr="Page introuvable" en="Page not found" /></h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-[#667085] sm:text-base">
            <Bilingual fr="La page demandée n'existe pas ou a été déplacée." en="The page you requested doesn't exist or may have moved." />
          </p>
          <Link
            to="/documents"
            className="mt-7 inline-flex h-10 items-center justify-center rounded-md bg-[#b1a7a6] px-5 text-sm font-medium text-[#161a1d] hover:bg-[#817a79]"
          >
            <Bilingual fr="Retour aux documents" en="Back to documents" />
          </Link>
        </section>
      </div>
    </main>
  );
}
