/**
 * Login Page
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Route } from "./+types/login";
import { Button, Input } from "~/components/ui";
import { Toast } from "~/components/layout/toast";
import { LoginBackdrop } from "../components/login-backdrop";
import { useForm } from "../lib/hooks";
import { AuthService } from "../services/auth.service";
import { formatError } from "../lib/utils";
import { Bilingual } from "../lib/i18n";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Connexion - PDF LLM" },
    { name: "description", content: "Connexion à votre compte" },
  ];
}

interface LoginData {
  matricule: string;
  password: string;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => {
    if (!serverError) {
      setToastVisible(false);
      return;
    }

    setToastVisible(true);
    const fadeTimer = window.setTimeout(() => setToastVisible(false), 3200);
    const clearTimer = window.setTimeout(() => setServerError(null), 3500);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [serverError]);

  const form = useForm<LoginData>(
    {
      matricule: "",
      password: "",
    },
    async (values) => {
      setServerError(null);

      try {
        await AuthService.login(values);
        navigate("/overview");
      } catch (error) {
        const rawError = formatError(error);
        const lowerError = rawError.toLowerCase();
        if (
          lowerError.includes("invalid matricule") ||
          lowerError.includes("invalid password") ||
          (lowerError.includes("matricule") && lowerError.includes("password"))
        ) {
          setServerError("Matricule ou mot de passe invalide.");
        } else if (
          lowerError.includes("failed to fetch") ||
          lowerError.includes("network") ||
          lowerError.includes("unable to connect to the server")
        ) {
          setServerError(
            "Impossible de joindre le serveur. Vérifiez que le backend est démarré puis réessayez.",
          );
        } else {
          setServerError(`${rawError}`);
        }
      }
    },
  );

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12 sm:px-6">
      <LoginBackdrop />
      <div className="reveal relative w-full max-w-sm">
        <p className="flex items-center gap-2.5">
          <span className="stamp text-brand">PDF</span>
          <span className="font-display text-lg font-bold">LLM</span>
        </p>
        <h1 className="title-rule mt-10 pb-3 text-4xl font-bold">
          <Bilingual fr="Connexion" en="Sign in" />
        </h1>
        <form onSubmit={form.handleSubmit} className="mt-8 space-y-4">
          <Input
            label={<Bilingual fr="Matricule" en="Matricule" />}
            type="text"
            name="matricule"
            autoComplete="username"
            value={form.values.matricule}
            onChange={form.handleChange}
            onBlur={form.handleBlur}
            required
          />
          <Input
            label={<Bilingual fr="Mot de passe" en="Password" />}
            type="password"
            name="password"
            autoComplete="current-password"
            value={form.values.password}
            onChange={form.handleChange}
            onBlur={form.handleBlur}
            required
          />
          <Button type="submit" size="lg" isLoading={form.isSubmitting} className="w-full">
            <Bilingual fr="Se connecter" en="Sign in" />
          </Button>
        </form>
      </div>

      {serverError && (
        <Toast
          message={serverError}
          type="error"
          visible={toastVisible}
          onClose={() => {
            setToastVisible(false);
            window.setTimeout(() => setServerError(null), 300);
          }}
        />
      )}
    </div>
  );
}
