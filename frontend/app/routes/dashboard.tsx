"use client";

import { useEffect, useState } from "react";
import { LogOut, Settings, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import type { Route } from "./+types/dashboard";
import { Button, Card, Input, Loader } from "~/components/common";
import { useAuthRequired } from "~/lib/hooks";
import { formatError } from "~/lib/utils";
import { AuthService, type Session } from "~/services/auth.service";
import { PdfService, type PdfExtractionResponse, type UploadedPdf } from "~/services/pdf.service";
import { UserService, type CreateUserRequest, type LLMConfig, type UserListResponse } from "~/services/user.service";
import { SettingsPanel, type Appearance, type SettingsTab } from "~/components/dashboard/settings-panel";
import { UsersPanel, type EditingAccount } from "~/components/dashboard/users-panel";
import { Toast } from "~/components/toast";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Dashboard - PDF LLM" },
    { name: "description", content: "PDF workspace dashboard" },
  ];
}

type Tab = "overview" | "documents" | "settings" | "users" | "model";

export default function DashboardPage() {
  const { isAuthenticated, isChecking, user } = useAuthRequired();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = user?.scopes.split(",").includes("admin") ?? false;

  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const segment = location.pathname.split("/")[1] as Tab | undefined;
    return segment === "overview" || segment === "documents" || segment === "settings" || segment === "users" || segment === "model"
      ? segment
      : "documents";
  });
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTab>("appearance");
  const [appearance, setAppearance] = useState<Appearance>(() => {
    if (typeof window === "undefined") return "system";
    const saved = window.localStorage.getItem("pdf-workspace-appearance");
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  });
  const [passwordData, setPasswordData] = useState({ oldPassword: "", newPassword: "", confirmPassword: "" });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [showCreateAccount, setShowCreateAccount] = useState(false);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [editingAccount, setEditingAccount] = useState<EditingAccount | null>(null);
  const [documents, setDocuments] = useState<UploadedPdf[]>([]);
  const [users, setUsers] = useState<UserListResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [extraction, setExtraction] = useState<PdfExtractionResponse | null>(null);
  const [isExtracting, setIsExtracting] = useState<string | null>(null);
  const [llmConfig, setLlmConfig] = useState<LLMConfig>({
    model_path: "",
    model_name: "qwen3.5-4b",
    max_memory_mb: 8192,
  });
  const [isSavingModel, setIsSavingModel] = useState(false);
  const [createData, setCreateData] = useState<CreateUserRequest & { confirmPassword: string }>({
    matricule: "",
    first_name: "",
    family_name: "",
    password: "",
    confirmPassword: "",
    is_active: true,
    is_admin: false,
  });

  useEffect(() => {
    if (!isChecking && !isAuthenticated) navigate("/login");
  }, [isChecking, isAuthenticated, navigate]);

  useEffect(() => {
    const segments = location.pathname.split("/").filter(Boolean);
    const tab = segments[0] as Tab | undefined;
    if (tab === "overview" || tab === "documents" || tab === "settings" || tab === "users" || tab === "model") {
      setActiveTab(tab);
    } else {
      setActiveTab("documents");
    }

    if (tab === "settings") {
      const settingsTab = segments[1] as SettingsTab | undefined;
      if (settingsTab === "appearance" || settingsTab === "password" || settingsTab === "devices") {
        setActiveSettingsTab(settingsTab);
      } else {
        navigate("/settings/appearance", { replace: true });
      }
    } else if (location.pathname === "/" && isAuthenticated) {
      navigate("/overview", { replace: true });
    }
  }, [location.pathname, isAuthenticated, navigate]);

  useEffect(() => {
    if (!message && !error) {
      setToastVisible(false);
      return;
    }
    setToastVisible(true);
    const fadeTimer = window.setTimeout(() => setToastVisible(false), 3200);
    const clearTimer = window.setTimeout(() => {
      setMessage(null);
      setError(null);
    }, 3500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [message, error]);

  useEffect(() => {
    const applyAppearance = () => {
      const dark = appearance === "dark" || (appearance === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      window.localStorage.setItem("pdf-workspace-appearance", appearance);
    };
    applyAppearance();
    if (appearance !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", applyAppearance);
    return () => media.removeEventListener("change", applyAppearance);
  }, [appearance]);

  useEffect(() => {
    if (!user) return;
    if (activeTab === "overview" || activeTab === "documents") {
      PdfService.list().then(setDocuments).catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "users" && isAdmin) {
      UserService.getUsers(50, 0).then(setUsers).catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "model" && isAdmin) {
      UserService.getLLMConfig().then(setLlmConfig).catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "settings") {
      AuthService.getSessions().then((result) => setSessions(result.items)).catch((cause) => setError(formatError(cause)));
    }
  }, [activeTab, isAdmin, user]);

  if (isChecking) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa]"><Loader size="lg" /></div>;
  }
  if (!isAuthenticated || !user) return null;

  const refreshUsers = async () => {
    const result = await UserService.getUsers(50, 0);
    setUsers(result);
  };

  const uploadPdf = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setError(null);
    setMessage(null);
    try {
      await PdfService.upload(file);
      setDocuments(await PdfService.list());
      setMessage("PDF uploaded.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const extractPdf = async (pdf: UploadedPdf) => {
    console.info("[PDF] Extraction started", { pdfId: pdf.id, name: pdf.original_name });
    setIsExtracting(pdf.id);
    setError(null);
    setMessage(null);
    try {
      const result = await PdfService.extract(pdf.id);
      console.info("[PDF] Extraction completed", { pdfId: pdf.id, pages: result.page_count });
      setExtraction(result);
      setMessage("PDF data extracted.");
    } catch (cause) {
      console.error("[PDF] Extraction failed", { pdfId: pdf.id, cause });
      setError(formatError(cause));
    } finally {
      setIsExtracting(null);
    }
  };

  const removePdf = async (id: string) => {
    setError(null);
    try {
      await PdfService.delete(id);
      setDocuments((current) => current.filter((item) => item.id !== id));
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const createAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (createData.password !== createData.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    try {
      await UserService.createUser({
        matricule: createData.matricule,
        first_name: createData.first_name,
        family_name: createData.family_name,
        password: createData.password,
        is_active: createData.is_active,
        is_admin: createData.is_admin,
      });
      setCreateData({ matricule: "", first_name: "", family_name: "", password: "", confirmPassword: "", is_active: true, is_admin: false });
      setShowCreateAccount(false);
      await refreshUsers();
      setMessage("Account created.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const saveModelConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSavingModel(true);
    setMessage(null);
    setError(null);
    try {
      const saved = await UserService.updateLLMConfig(llmConfig);
      setLlmConfig(saved);
      setMessage("Model configuration saved. The next request will use the new model.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSavingModel(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setIsSaving(true);
    try {
      await AuthService.changePassword({
        old_password: passwordData.oldPassword,
        new_password: passwordData.newPassword,
      });
      setPasswordData({ oldPassword: "", newPassword: "", confirmPassword: "" });
      setMessage("Password updated. Sign in again to continue.");
      navigate("/login");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  const revokeSession = async (tokenId: string) => {
    setError(null);
    setMessage(null);
    try {
      await AuthService.revokeSession(tokenId);
      setSessions((current) => current.filter((session) => session.token_id !== tokenId));
      setMessage("Session revoked.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const saveAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingAccount) return;
    setError(null);
    setMessage(null);
    setIsSaving(true);
    try {
      if (editingAccount.newPassword || editingAccount.confirmPassword) {
        if (editingAccount.newPassword !== editingAccount.confirmPassword) {
          setError("Passwords do not match.");
          setIsSaving(false);
          return;
        }
        if (editingAccount.newPassword.length < 8) {
          setError("Password must contain at least 8 characters.");
          setIsSaving(false);
          return;
        }
      }
      await UserService.updateUser(editingAccount.matricule, {
        matricule: editingAccount.newMatricule,
        first_name: editingAccount.firstName,
        family_name: editingAccount.familyName,
        is_active: editingAccount.isActive,
        new_password: editingAccount.newPassword || undefined,
      });
      await refreshUsers();
      setEditingAccount(null);
      setMessage("Account updated.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleAccountStatus = async (matricule: string, isActive: boolean) => {
    setError(null);
    setMessage(null);
    try {
      await UserService.updateUser(matricule, { is_active: !isActive });
      await refreshUsers();
      setMessage(isActive ? "Account disabled. All sessions revoked." : "Account enabled.");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const revokeAllSessions = async () => {
    setError(null);
    setMessage(null);
    try {
      await AuthService.revokeAllSessions();
      setSessions([]);
      setMessage("All sessions revoked. Sign in again to continue.");
      navigate("/login");
    } catch (cause) {
      setError(formatError(cause));
    }
  };

  const logout = async () => {
    await AuthService.logout().catch(() => {});
    navigate("/login");
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "documents", label: "Documents" },
    ...(isAdmin ? [{ id: "users" as Tab, label: "Users" }] : []),
    ...(isAdmin ? [{ id: "model" as Tab, label: "Model" }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-[#1f2933]">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] border-r border-[#b3b5b7] bg-[#d3d3d3] px-4 py-5 lg:block">
        <div className="flex h-11 items-center px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#b1a7a6] text-sm font-semibold text-[#161a1d]">P</div>
          <span className="ml-3 text-[15px] font-semibold">PDF Workspace</span>
        </div>

        <nav className="mt-8 space-y-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { navigate(`/${tab.id}`); setMessage(null); setError(null); }}
              className={`w-full rounded-md px-3 py-2.5 text-left text-sm font-medium cursor-pointer transition-all duration-200 hover:translate-x-0.5 hover:shadow-sm ${
                activeTab === tab.id
                  ? "bg-[#edf4ff] text-[#175cd3]"
                  : "text-[#667085] hover:bg-[#f7f8fa] hover:text-[#344054]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="absolute bottom-5 left-4 right-4 border-t border-[#e7e9ed] pt-4">
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-medium text-[#344054]">{[user.first_name, user.family_name].filter(Boolean).join(" ") || user.matricule}</p>
            <p className="mt-0.5 text-xs text-[#98a2b3]">{isAdmin ? "Administrator" : "User"}</p>
          </div>
          <button type="button" onClick={() => setShowLogoutConfirmation(true)} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-[#b42318] hover:bg-[#fee4e2]">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-h-screen lg:ml-[248px]">
        <header className="sticky top-0 z-10 hidden h-16 items-center justify-end border-b border-[#b3b5b7] bg-[#f5f3f4] px-8 lg:flex">
          <button
            type="button"
            onClick={() => { navigate("/settings/appearance"); setMessage(null); setError(null); }}
            className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${activeTab === "settings" ? "bg-[#edf4ff] text-[#175cd3]" : "text-[#667085] hover:bg-[#f7f8fa] hover:text-[#344054]"}`}
            aria-label="Settings"
            title="Settings"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>
        <header className="sticky top-0 z-10 border-b border-[#b3b5b7] bg-[#f5f3f4] px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#b1a7a6] text-sm font-semibold text-[#161a1d]">P</div>
              <span className="ml-2 text-sm font-semibold">PDF Workspace</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => { navigate("/settings/appearance"); setMessage(null); setError(null); }}
                className={`flex h-9 w-9 items-center justify-center rounded-md ${activeTab === "settings" ? "bg-[#edf4ff] text-[#175cd3]" : "text-[#667085] hover:bg-[#f7f8fa]"}`}
                aria-label="Settings"
                title="Settings"
              >
                <Settings className="h-5 w-5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setShowLogoutConfirmation(true)} className="flex items-center gap-1 text-sm font-medium text-[#b42318]">
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </div>
          <nav className="mt-3 flex gap-1 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { navigate(`/${tab.id}`); setMessage(null); setError(null); }}
                className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium ${activeTab === tab.id ? "bg-[#edf4ff] text-[#175cd3]" : "text-[#667085]"}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </header>
        <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activeTab !== "users" && (
          <div className="mb-8 flex items-end justify-between">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#98a2b3]">Workspace</p>
              <h1 className="text-2xl font-semibold text-[#202939]">
                {activeTab === "overview" && "Overview"}
                {activeTab === "documents" && "Documents"}
                {activeTab === "settings" && "Settings"}
                {activeTab === "model" && "Model configuration"}
              </h1>
            </div>
          </div>
          )}


          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Card className="rounded-lg p-5 shadow-none">
                  <p className="text-sm text-[#667085]">Role</p>
                  <p className="mt-2 text-xl font-semibold">{isAdmin ? "Administrator" : "Standard user"}</p>
                </Card>
                <Card className="rounded-lg p-5 shadow-none">
                  <p className="text-sm text-[#667085]">Documents</p>
                  <p className="mt-2 text-xl font-semibold">{documents.length}</p>
                </Card>
                <Card className="rounded-lg p-5 shadow-none">
                  <p className="text-sm text-[#667085]">Account status</p>
                  <p className="mt-2 text-xl font-semibold">{user.is_active ? "Active" : "Inactive"}</p>
                </Card>
              </div>
              <Card className="rounded-lg shadow-none">
                <h2 className="text-base font-semibold">Recent activity</h2>
                <div className="mt-5 border-t border-[#edf0f3] py-8 text-center text-sm text-[#98a2b3]">
                  No recent activity.
                </div>
              </Card>
            </div>
          )}

          {activeTab === "documents" && (
            <Card className="rounded-lg shadow-none">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">PDF documents</h2>
                  <p className="mt-1 text-sm text-[#667085]">Upload and manage your PDF files.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowHistory((current) => !current)}
                    aria-expanded={showHistory}
                  >
                    History
                  </Button>
                  <label className={`inline-flex h-10 cursor-pointer items-center rounded-md bg-[#b1a7a6] px-4 text-sm font-medium text-[#161a1d] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#817a79] hover:shadow-md active:translate-y-0 active:shadow-sm ${isUploading ? "pointer-events-none opacity-60" : ""}`}>
                    {isUploading ? "Uploading..." : "Upload PDF"}
                    <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={uploadPdf} disabled={isUploading} />
                  </label>
                </div>
              </div>

              {showHistory && (
                <div className="mb-5 rounded-md border border-[#e7e9ed]">
                  <div className="border-b border-[#e7e9ed] px-4 py-3">
                    <h3 className="text-sm font-semibold">Upload history</h3>
                  </div>
                  {documents.length === 0 ? (
                    <p className="px-4 py-5 text-sm text-[#98a2b3]">No upload history.</p>
                  ) : (
                    <div className="divide-y divide-[#edf0f3]">
                      {[...documents].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map((pdf) => (
                        <div key={pdf.id} className="flex items-center justify-between gap-4 px-4 py-3">
                          <p className="min-w-0 truncate text-sm text-[#344054]">{pdf.original_name}</p>
                          <time className="shrink-0 text-xs text-[#98a2b3]" dateTime={pdf.created_at}>
                            {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(pdf.created_at))}
                          </time>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {extraction && (
                <div className="mb-5 rounded-md border border-[#e7e9ed] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">Extracted data</h3>
                    <button type="button" className="text-xs font-medium text-[#667085]" onClick={() => setExtraction(null)}>Close</button>
                  </div>
                  <p className="mt-2 text-xs text-[#98a2b3]">{extraction.page_count} pages</p>
                  <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-[#f7f8fa] p-3 text-xs text-[#344054]">{extraction.analysis}</pre>
                </div>
              )}

              {documents.length === 0 ? (
                <div className="rounded-md border border-dashed border-[#d0d5dd] py-12 text-center">
                  <p className="text-sm font-medium text-[#344054]">No PDFs uploaded</p>
                  <p className="mt-1 text-sm text-[#98a2b3]">Choose a PDF to begin.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#edf0f3] border-t border-[#edf0f3]">
                  {documents.map((pdf) => (
                    <div key={pdf.id} className="flex items-center justify-between gap-4 py-4">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#344054]">{pdf.original_name}</p>
                        <p className="mt-1 text-xs text-[#98a2b3]">{Math.max(1, Math.round(pdf.size_bytes / 1024))} KB</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button size="sm" variant="secondary" onClick={() => extractPdf(pdf)} isLoading={isExtracting === pdf.id}>Extract</Button>
                        <Button size="sm" variant="secondary" onClick={() => PdfService.download(pdf).catch((cause) => setError(formatError(cause)))}>Download</Button>
                        <Button size="sm" variant="danger" onClick={() => removePdf(pdf.id)}>Delete</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {activeTab === "settings" && (
            <SettingsPanel
              activeTab={activeSettingsTab}
              appearance={appearance}
              passwordData={passwordData}
              sessions={sessions}
              isSaving={isSaving}
              onTabChange={(settingsTab) => {
                setActiveSettingsTab(settingsTab);
                navigate(`/settings/${settingsTab}`);
              }}
              onAppearanceChange={setAppearance}
              onPasswordChange={setPasswordData}
              onChangePassword={changePassword}
              onRevokeSession={revokeSession}
              onRevokeAllSessions={revokeAllSessions}
            />
          )}

          {activeTab === "model" && isAdmin && (
            <Card className="max-w-2xl rounded-lg shadow-none">
              <h2 className="text-base font-semibold">Local LLM model</h2>
              <p className="mt-1 text-sm text-[#667085]">
                Use a Hugging Face repository ID or an absolute/local model directory.
              </p>
              <form onSubmit={saveModelConfig} className="mt-6 max-w-xl space-y-4">
                <Input
                  label="Model path or repository"
                  type="text"
                  value={llmConfig.model_path}
                  onChange={(event) => setLlmConfig((current) => ({ ...current, model_path: event.target.value }))}
                  placeholder="Qwen/Qwen3.5-4B or models/Qwen3.5-4B"
                  required
                />
                <Input
                  label="Model name"
                  type="text"
                  value={llmConfig.model_name}
                  onChange={(event) => setLlmConfig((current) => ({ ...current, model_name: event.target.value }))}
                  required
                />
                <Input
                  label="Maximum memory (MB)"
                  type="number"
                  min={256}
                  max={1048576}
                  value={llmConfig.max_memory_mb}
                  onChange={(event) => setLlmConfig((current) => ({ ...current, max_memory_mb: Number(event.target.value) }))}
                  required
                />
                <Button type="submit" isLoading={isSavingModel}>Save model configuration</Button>
              </form>
            </Card>
          )}

          {activeTab === "users" && isAdmin && (
            <UsersPanel
              users={users}
              showCreate={showCreateAccount}
              createData={createData}
              editingAccount={editingAccount}
              isSaving={isSaving}
              onShowCreate={setShowCreateAccount}
              onCreateDataChange={setCreateData}
              onCreateAccount={createAccount}
              onEditingAccountChange={setEditingAccount}
              onSaveAccount={saveAccount}
              onToggleAccountStatus={toggleAccountStatus}
            />
          )}
        </div>
      </main>

      {showLogoutConfirmation && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#101828]/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowLogoutConfirmation(false);
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="logout-title" className="w-full max-w-sm rounded-lg border border-[#b3b5b7] bg-[#d3d3d3] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="logout-title" className="text-base font-semibold text-[#202939]">Sign out</h2>
                <p className="mt-2 text-sm text-[#667085]">Are you sure you want to sign out of PDF Workspace?</p>
              </div>
              <button type="button" onClick={() => setShowLogoutConfirmation(false)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#667085] hover:bg-[#f7f8fa]" aria-label="Close" title="Close">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowLogoutConfirmation(false)}>Cancel</Button>
              <Button type="button" variant="danger" onClick={logout}>Sign out</Button>
            </div>
          </div>
        </div>
      )}

      {(message || error) && (
        <Toast
          message={error || message || ""}
          type={error ? "error" : "success"}
          visible={toastVisible}
          onClose={() => {
            setToastVisible(false);
            window.setTimeout(() => {
              setMessage(null);
              setError(null);
            }, 300);
          }}
        />
      )}
    </div>
  );
}
