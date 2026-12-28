/** The platform's logo beside its name; `large` is the sign-in page's. */
export function Brand({ large = false }: { large?: boolean }) {
  return (
    <span className={`flex items-center ${large ? "gap-3.5" : "gap-2.5"}`}>
      <img
        src="/logo.svg"
        alt=""
        width={large ? 80 : 36}
        height={large ? 80 : 36}
        // The drawing has a margin of its own: pull the page onto the column's edge and the name.
        className={large ? "-mx-[9px]" : undefined}
      />
      <span className={`font-display font-bold ${large ? "text-6xl leading-none" : "text-lg"}`}>
        PDF LLM
      </span>
    </span>
  );
}
