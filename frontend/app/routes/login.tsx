/**
 * Login Page
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Route } from "./+types/login";
import { Button, Input } from "../components/common";
import { Toast } from "../components/toast";
import { useForm } from "../lib/hooks";
import { AuthService } from "../services/auth.service";
import { formatError } from "../lib/utils";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Login - PDF LLM" },
    { name: "description", content: "Login to your account" },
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
        setServerError(formatError(error));
      }
    }
  );

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex lg:w-1/2 bg-[#d3d3d3] items-center justify-center p-12">
        <div className="max-w-md text-[#161a1d]">
          <h2 className="text-3xl font-bold mb-4">Welcome back</h2>
          <p className="text-[#4f5559] text-lg">
            Sign in to pick up right where you left off.
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full">
          <h1 className="text-2xl font-bold text-[#161a1d] mb-1">Sign in</h1>
          <p className="text-[#62686c] mb-8">Enter your credentials to continue</p>

          <form onSubmit={form.handleSubmit} className="space-y-4">
            <Input
              label="Matricule"
              type="text"
              name="matricule"
              placeholder="Enter your matricule"
              value={form.values.matricule}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              required
            />

            <Input
              label="Password"
              type="password"
              name="password"
              placeholder="••••••••"
              value={form.values.password}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              required
            />

            <Button type="submit" isLoading={form.isSubmitting} className="w-full">
              Sign in
            </Button>
          </form>

        </div>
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
