/**
 * Login Page
 */

import { useState } from "react";
import { useNavigate } from "react-router";
import type { Route } from "./+types/login";
import { Button, Input, Alert } from "../components/common";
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

  const form = useForm<LoginData>(
    {
      matricule: "",
      password: "",
    },
    async (values) => {
      setServerError(null);

      try {
        await AuthService.login(values);
        navigate("/dashboard");
      } catch (error) {
        setServerError(formatError(error));
      }
    }
  );

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-primary-600 to-primary-800 items-center justify-center p-12">
        <div className="max-w-md text-white">
          <h2 className="text-3xl font-bold mb-4">Welcome back</h2>
          <p className="text-primary-100 text-lg">
            Sign in to pick up right where you left off.
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full">
          <h1 className="text-2xl font-bold text-gray-900 mb-1">Sign in</h1>
          <p className="text-gray-500 mb-8">Enter your credentials to continue</p>

          {serverError && (
            <Alert type="error" className="mb-6">
              {serverError}
            </Alert>
          )}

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
    </div>
  );
}
