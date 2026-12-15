/**
 * Common UI Components
 */

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "../lib/utils";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  isLoading = false,
  className,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const baseStyles =
    "font-medium rounded-lg cursor-pointer transition-colors duration-150 ease-out inline-flex items-center justify-center shadow-sm disabled:pointer-events-none disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b1a7a6] focus-visible:ring-offset-2";

  const variantStyles = {
    primary: "bg-primary-600 text-[#161a1d] hover:bg-primary-700 disabled:bg-[#d3d3d3]",
    secondary: "bg-[#f5f3f4] text-[#161a1d] hover:bg-[#d3d3d3] disabled:bg-[#d3d3d3]",
    danger: "border border-[#fda29b] bg-[#fee4e2] text-[#b42318] hover:border-[#fda29b] hover:bg-[#fecdca] disabled:border-[#d3d3d3] disabled:bg-[#d3d3d3] disabled:text-[#62686c]",
  };

  const sizeStyles = {
    sm: "px-3 py-1.5 text-sm",
    md: "px-4 py-2 text-base",
    lg: "px-6 py-3 text-lg",
  };

  return (
    <button
      className={cn(
        baseStyles,
        variantStyles[variant],
        sizeStyles[size],
        isLoading && "opacity-50 cursor-not-allowed",
        className
      )}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <>
          <svg
            className="animate-spin -ml-1 mr-2 h-4 w-4"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
          Loading...
        </>
      ) : (
        children
      )}
    </button>
  );
}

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
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-[#62686c] mb-1"
        >
          {label}
        </label>
      )}
      <div className={isPassword ? "relative" : undefined}>
        <input
          id={inputId}
          type={isPassword && isPasswordVisible ? "text" : type}
          className={cn(
            "w-full px-3 py-2 border border-[#bfc0c1] bg-[#f5f3f4] text-[#161a1d] rounded-lg transition-all duration-200 hover:border-[#a7aaac] hover:shadow-sm focus:outline-none focus:border-[#b1a7a6] focus:ring-2 focus:ring-[#b1a7a6]/30",
            isPassword && "pr-10",
            error && "border-red-500 focus:ring-red-500",
            className
          )}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={isPasswordVisible ? "Hide password" : "Show password"}
            aria-pressed={isPasswordVisible}
            onClick={() => setIsPasswordVisible((visible) => !visible)}
            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md border-0 bg-transparent p-0 text-[#62686c] hover:bg-transparent hover:text-[#161a1d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b1a7a6]"
          >
            {isPasswordVisible
              ? <EyeOff className="h-4 w-4" aria-hidden="true" />
              : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        )}
      </div>
      {error && <p className="text-red-500 text-sm mt-1">{error}</p>}
    </div>
  );
}

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function Card({ className, children, ...props }: CardProps) {
  return (
    <div
      className={cn("bg-[#d3d3d3] rounded-xl border border-[#bfc0c1] shadow-none p-6 transition-[border-color,transform] duration-200 hover:border-[#817a79]", className)}
      {...props}
    >
      {children}
    </div>
  );
}

interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  type?: "success" | "error" | "warning" | "info";
  children: React.ReactNode;
}

export function Alert({ type = "info", className, children, ...props }: AlertProps) {
  const typeStyles = {
    success: "bg-[#d3d3d3] border-[#817a79] text-[#161a1d]",
    error: "bg-[#f5f3f4] border-[#161a1d] text-[#161a1d]",
    warning: "bg-[#d3d3d3] border-[#817a79] text-[#161a1d]",
    info: "bg-[#f5f3f4] border-[#b3b5b7] text-[#161a1d]",
  };

  return (
    <div
      className={cn("border rounded-lg p-4", typeStyles[type], className)}
      {...props}
    >
      {children}
    </div>
  );
}

interface LoaderProps {
  size?: "sm" | "md" | "lg";
}

export function Loader({ size = "md" }: LoaderProps) {
  const sizeClasses = {
    sm: "h-4 w-4",
    md: "h-8 w-8",
    lg: "h-12 w-12",
  };

  return (
    <svg
      className={cn("animate-spin text-primary-600", sizeClasses[size])}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}
