import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "An unexpected error occurred";
}

export function validatePasswordStrength(password: string) {
  const feedback: string[] = [];
  if (password.length < 8) feedback.push("Use at least 8 characters.");
  if (!/[A-Z]/.test(password)) feedback.push("Add an uppercase letter.");
  if (!/[a-z]/.test(password)) feedback.push("Add a lowercase letter.");
  if (!/[0-9]/.test(password)) feedback.push("Add a number.");
  return { isStrong: feedback.length === 0, feedback };
}
