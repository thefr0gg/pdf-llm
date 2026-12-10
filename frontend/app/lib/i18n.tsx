interface BilingualProps {
  fr: string;
  en: string;
  frClassName?: string;
  enClassName?: string;
  className?: string;
}

export function Bilingual({
  fr,
  frClassName,
  className,
}: BilingualProps) {
  return <span className={`${frClassName ?? ""} ${className ?? ""}`}>{fr}</span>;
}

export function FrenchEnglish(fr: string, en: string) {
  return fr;
}
