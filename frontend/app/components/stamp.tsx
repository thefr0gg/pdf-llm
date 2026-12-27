import { cn } from "../lib/utils";

const TONES = {
  success: "text-success",
  danger: "text-danger",
  brand: "text-brand",
};

/** A status printed like a rubber stamp. `land` plays it being pressed down. */
export function Stamp({
  children,
  tone = "brand",
  land = false,
  className,
}: {
  children: React.ReactNode;
  tone?: keyof typeof TONES;
  land?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("stamp", TONES[tone], land && "animate-stamp", className)}>{children}</span>
  );
}
