/**
 * Dashboard Page (Protected Route)
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Route } from "./+types/dashboard";
import { useAuthRequired } from "~/lib/hooks";
import { Card, Loader, Button, Input, Alert } from "~/components/common";
import { UserService } from "~/services/user.service";
import { formatError } from "~/lib/utils";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Dashboard - webapp-template" },
    { name: "description", content: "Your dashboard" },
  ];
}

const PLACEHOLDER_STATS = [
  { label: "Total Users", value: "—", accent: "text-primary-600" },
  { label: "Active Sessions", value: "—", accent: "text-emerald-600" },
  { label: "API Calls", value: "—", accent: "text-violet-600" },
];

export default function DashboardPage() {
  const { isAuthenticated, isChecking, user } = useAuthRequired();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isChecking && !isAuthenticated) {
      navigate("/login");
    }
  }, [isChecking, isAuthenticated, navigate]);

  useEffect(() => {
    if (user) setEmail(user.email);
  }, [user]);

  if (isChecking) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return null;
  }

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await UserService.updateUser(user.id, { email });
      setSaveMessage("Profile updated.");
    } catch (error) {
      setSaveError(formatError(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto py-12 px-4 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-600 mt-1">
          Welcome back, <span className="font-medium">{user.email}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {PLACEHOLDER_STATS.map((stat) => (
          <Card key={stat.label}>
            <h3 className="text-sm font-medium text-gray-500 mb-2">{stat.label}</h3>
            <p className={`text-3xl font-bold ${stat.accent}`}>{stat.value}</p>
            <p className="text-xs text-gray-400 mt-1">Demo placeholder</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Account</h2>

        {saveMessage && (
          <Alert type="success" className="mb-4">
            {saveMessage}
          </Alert>
        )}
        {saveError && (
          <Alert type="error" className="mb-4">
            {saveError}
          </Alert>
        )}

        <form onSubmit={handleSaveEmail} className="flex flex-col sm:flex-row gap-3 sm:items-end">
          <div className="flex-1">
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <Button type="submit" isLoading={isSaving}>
            Save
          </Button>
        </form>
      </Card>
    </div>
  );
}
