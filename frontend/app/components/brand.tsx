/** The platform's logo, the same drawing as the favicon, beside its name. */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="PDF" width={32} height={32} />
      <span className="font-display text-lg font-bold">PDF LLM</span>
    </span>
  );
}
