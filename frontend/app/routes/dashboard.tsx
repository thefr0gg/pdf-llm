"use client";

import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Route } from "./+types/dashboard";
import { Alert, Button, Card, Input, Loader } from "~/components/common";
import { useAuthRequired } from "~/lib/hooks";
import { formatError } from "~/lib/utils";
import { AuthService } from "~/services/auth.service";
import { PdfService, type PdfExtractionResponse, type UploadedPdf } from "~/services/pdf.service";
import { UserService, type CreateUserRequest, type LLMConfig, type UserListResponse } from "~/services/user.service";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Dashboard - PDF LLM" },
    { name: "description", content: "PDF workspace dashboard" },
  ];
}

type Tab = "overview" | "documents" | "account" | "users" | "model";

export default function DashboardPage() {
  const { isAuthenticated, isChecking, user } = useAuthRequired();
  const navigate = useNavigate();
  const isAdmin = user?.scopes.split(",").includes("admin") ?? false;

  const [activeTab, setActiveTab] = useState<Tab>("documents");
  const [matricule, setMatricule] = useState("");
  const [documents, setDocuments] = useState<UploadedPdf[]>([]);
  const [users, setUsers] = useState<UserListResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
    password: "",
    confirmPassword: "",
    is_active: true,
    is_admin: false,
  });

  useEffect(() => {
    if (!isChecking && !isAuthenticated) navigate("/login");
  }, [isChecking, isAuthenticated, navigate]);

  useEffect(() => {
    if (user) setMatricule(user.matricule);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (activeTab === "documents") {
      PdfService.list().then(setDocuments).catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "users" && isAdmin) {
      UserService.getUsers(50, 0).then(setUsers).catch((cause) => setError(formatError(cause)));
    }
    if (activeTab === "model" && isAdmin) {
      UserService.getLLMConfig().then(setLlmConfig).catch((cause) => setError(formatError(cause)));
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

  const saveAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      await UserService.updateUser(user.matricule, { matricule });
      setMessage("Account details updated.");
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsSaving(false);
    }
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
    setIsExtracting(pdf.id);
    setError(null);
    setMessage(null);
    try {
      const result = await PdfService.extract(pdf.id);
      setExtraction(result);
      setMessage("PDF data extracted.");
    } catch (cause) {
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
        password: createData.password,
        is_active: createData.is_active,
        is_admin: createData.is_admin,
      });
      setCreateData({ matricule: "", password: "", confirmPassword: "", is_active: true, is_admin: false });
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

  const logout = async () => {
    await AuthService.logout().catch(() => {});
    navigate("/login");
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    ...(isAdmin ? [{ id: "overview" as Tab, label: "Overview" }] : []),
    { id: "documents", label: "Documents" },
    { id: "account", label: "Account" },
    ...(isAdmin ? [{ id: "users" as Tab, label: "Users" }] : []),
    ...(isAdmin ? [{ id: "model" as Tab, label: "Model" }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-[#1f2933]">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] border-r border-[#e7e9ed] bg-white px-4 py-5 lg:block">
        <div className="flex h-11 items-center px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1769e0] text-sm font-semibold text-white">P</div>
          <span className="ml-3 text-[15px] font-semibold">PDF Workspace</span>
        </div>

        <nav className="mt-8 space-y-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setActiveTab(tab.id); setMessage(null); setError(null); }}
              className={`w-full rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors ${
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
            <p className="truncate text-sm font-medium text-[#344054]">{user.matricule}</p>
            <p className="mt-0.5 text-xs text-[#98a2b3]">{isAdmin ? "Administrator" : "User"}</p>
          </div>
          <button type="button" onClick={logout} className="w-full rounded-md px-3 py-2 text-left text-sm font-medium text-[#667085] hover:bg-[#f7f8fa]">
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-h-screen lg:ml-[248px]">
        <header className="sticky top-0 z-10 border-b border-[#e7e9ed] bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1769e0] text-sm font-semibold text-white">P</div>
              <span className="ml-2 text-sm font-semibold">PDF Workspace</span>
            </div>
            <button type="button" onClick={logout} className="text-sm font-medium text-[#667085]">Sign out</button>
          </div>
          <nav className="mt-3 flex gap-1 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setActiveTab(tab.id); setMessage(null); setError(null); }}
                className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium ${activeTab === tab.id ? "bg-[#edf4ff] text-[#175cd3]" : "text-[#667085]"}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </header>
        <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mb-8 flex items-end justify-between">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#98a2b3]">Workspace</p>
              <h1 className="text-2xl font-semibold text-[#202939]">
                {activeTab === "overview" && "Overview"}
                {activeTab === "documents" && "Documents"}
                {activeTab === "account" && "Account"}
                {activeTab === "users" && "User management"}
                {activeTab === "model" && "Model configuration"}
              </h1>
            </div>
          </div>

          {message && <Alert type="success" className="mb-5">{message}</Alert>}
          {error && <Alert type="error" className="mb-5">{error}</Alert>}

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
                  <label className={`inline-flex h-10 cursor-pointer items-center rounded-md bg-[#1769e0] px-4 text-sm font-medium text-white hover:bg-[#155abf] ${isUploading ? "pointer-events-none opacity-60" : ""}`}>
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

          {activeTab === "account" && (
            <Card className="max-w-2xl rounded-lg shadow-none">
              <h2 className="text-base font-semibold">Account details</h2>
              <p className="mt-1 text-sm text-[#667085]">Update the matricule for this account.</p>
              <form onSubmit={saveAccount} className="mt-6 max-w-md space-y-4">
                <Input label="Matricule" type="text" value={matricule} onChange={(event) => setMatricule(event.target.value)} required />
                <Button type="submit" isLoading={isSaving}>Save changes</Button>
              </form>
            </Card>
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
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
              <Card className="rounded-lg shadow-none">
                <h2 className="text-base font-semibold">Accounts</h2>
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#edf0f3] text-xs font-semibold uppercase tracking-[0.06em] text-[#98a2b3]">
                        <th className="pb-3">Matricule</th>
                        <th className="pb-3">Role</th>
                        <th className="pb-3">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users?.items.map((item) => (
                        <tr key={item.matricule} className="border-b border-[#edf0f3] last:border-0">
                          <td className="py-4 font-medium text-[#344054]">{item.matricule}</td>
                          <td className="py-4 text-[#667085]">{item.scopes.split(",").includes("admin") ? "Admin" : "User"}</td>
                          <td className="py-4 text-[#667085]">{item.is_active ? "Active" : "Inactive"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="rounded-lg shadow-none">
                <h2 className="text-base font-semibold">Create account</h2>
                <form onSubmit={createAccount} className="mt-5 space-y-4">
                  <Input label="Matricule" type="text" value={createData.matricule} onChange={(event) => setCreateData((current) => ({ ...current, matricule: event.target.value }))} required />
                  <Input label="Password" type="password" value={createData.password} onChange={(event) => setCreateData((current) => ({ ...current, password: event.target.value }))} required />
                  <Input label="Confirm password" type="password" value={createData.confirmPassword} onChange={(event) => setCreateData((current) => ({ ...current, confirmPassword: event.target.value }))} required />
                  <label className="flex items-center gap-2 text-sm text-[#344054]">
                    <input type="checkbox" checked={createData.is_active} onChange={(event) => setCreateData((current) => ({ ...current, is_active: event.target.checked }))} />
                    Active
                  </label>
                  <label className="flex items-center gap-2 text-sm text-[#344054]">
                    <input type="checkbox" checked={createData.is_admin} onChange={(event) => setCreateData((current) => ({ ...current, is_admin: event.target.checked }))} />
                    Administrator
                  </label>
                  <Button type="submit" className="w-full">Create account</Button>
                </form>
              </Card>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
