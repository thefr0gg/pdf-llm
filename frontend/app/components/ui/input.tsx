import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "~/lib/utils";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  error?: string;
}

export function Input({ label, error, className, id, type, ...props }: InputProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const isPassword = type === "password";

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-ink-secondary mb-1">
          {label}
        </label>
      )}
      <div className={isPassword ? "relative" : undefined}>
        <input
          id={inputId}
          type={isPassword && isPasswordVisible ? "text" : type}
          className={cn(
            "w-full px-3 py-2 border border-line-strong bg-surface text-sm text-ink placeholder:text-ink-faint rounded-md transition-colors duration-150 hover:border-brand focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30",
            isPassword && "pr-10",
            error && "border-danger focus:ring-danger",
            className,
          )}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={isPasswordVisible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            aria-pressed={isPasswordVisible}
            onClick={() => setIsPasswordVisible((visible) => !visible)}
            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md border-0 bg-transparent p-0 text-ink-muted hover:bg-transparent hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {isPasswordVisible ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {error && <p className="text-danger text-sm mt-1">{error}</p>}
    </div>
  );
}
