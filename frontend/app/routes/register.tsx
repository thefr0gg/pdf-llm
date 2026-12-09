/**
 * Register Page
 */

import { useState } from "react";
import { useNavigate, Link } from "react-router";
import type { Route } from "./+types/register";
import { Button, Input, Alert } from "../components/common";
import { useForm } from "../lib/hooks";
import { AuthService } from "../services/auth.service";
import { formatError, validatePasswordStrength } from "../lib/utils";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Register - webapp-template" },
    { name: "description", content: "Create a new account" },
  ];
}

interface RegisterData {
  email: string;
  password: string;
  confirmPassword: string;
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<RegisterData>(
    {
      email: "",
      password: "",
      confirmPassword: "",
    },
    async (values) => {
      setServerError(null);

      if (values.password !== values.confirmPassword) {
        setServerError("Passwords do not match");
        return;
      }

      const passwordValidation = validatePasswordStrength(values.password);
      if (!passwordValidation.isStrong) {
        setServerError(`Password is too weak. ${passwordValidation.feedback.join(" ")}`);
        return;
      }

      try {
        await AuthService.register({
          email: values.email,
          password: values.password,
        });
        navigate("/dashboard");
      } catch (error) {
        setServerError(formatError(error));
      }
    }
  );

  return (
    <div className="min-h-[calc(100vh-140px)] flex">
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-primary-600 to-primary-800 items-center justify-center p-12">
        <div className="max-w-md text-white">
          <h2 className="text-3xl font-bold mb-4">Get started</h2>
          <p className="text-primary-100 text-lg">
            Create an account to unlock your dashboard.
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full">
          <h1 className="text-2xl font-bold text-gray-900 mb-1">Create an account</h1>
          <p className="text-gray-500 mb-8">It only takes a minute</p>

          {serverError && (
            <Alert type="error" className="mb-6">
              {serverError}
            </Alert>
          )}

          <form onSubmit={form.handleSubmit} className="space-y-4">
            <Input
              label="Email"
              type="email"
              name="email"
              placeholder="you@example.com"
              value={form.values.email}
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

            <Input
              label="Confirm Password"
              type="password"
              name="confirmPassword"
              placeholder="••••••••"
              value={form.values.confirmPassword}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              required
            />

            <Button type="submit" isLoading={form.isSubmitting} className="w-full">
              Create account
            </Button>
          </form>

          <p className="text-center text-sm text-gray-600 mt-6">
            Already have an account?{" "}
            <Link to="/login" className="text-primary-600 hover:text-primary-700 font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
