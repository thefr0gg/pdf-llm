import { Fragment, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, File, Home, Server, Settings, Users } from "lucide-react";
import { Outlet, useLocation, useNavigate } from "react-router";
import type { Route } from "./+types/app-layout";
import { Shell, type ShellTab } from "~/components/layout/shell";
import { Button, ConfirmDialog, Loader } from "~/components/ui";
import { UploadsProvider } from "~/features/documents/uploads-session";
import { NotifyProvider, useNotify } from "~/features/session/notifications";
import { SessionContext, type Session } from "~/features/session/session";
import { ApiError } from "~/lib/api";
import { fullName } from "~/lib/format";
import { useAuthRequired } from "~/lib/hooks";
import { Bilingual } from "~/lib/i18n";
import { roleOf, type Role } from "~/lib/roles";
import { useAppearance } from "~/lib/theme";
import { formatError } from "~/lib/utils";
import { AuthService } from "~/services/auth.service";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Tableau de bord - PDF LLM" },
    { name: "description", content: "Tableau de bord de l'espace PDF" },
  ];
}

const ROLE_LABELS: Record<Role, React.ReactNode> = {
  admin: <Bilingual fr="Administrateur" en="Administrator" />,
  reviewer: <Bilingual fr="Réviseur" en="Reviewer" />,
  user: <Bilingual fr="Utilisateur" en="User" />,
};

function tabLabel(Icon: typeof Home, fr: string, en: string) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-4 w-4" aria-hidden="true" />
      <Bilingual fr={fr} en={en} />
    </div>
  );
}

/** The navigation entries a role can see. */
function tabsFor(role: Role): ShellTab[] {
  const tab = (id: string, label: React.ReactNode, path = `/${id}`): ShellTab => ({
    id,
    label,
    path,
  });
  return [
    tab("settings", tabLabel(Settings, "Paramètres", "Settings"), "/settings/appearance"),
    tab("overview", tabLabel(Home, "Vue générale", "Overview")),
    ...(role === "reviewer" ? [] : [tab("documents", tabLabel(File, "Documents", "Documents"))]),
    ...(role === "user" ? [] : [tab("review", tabLabel(ClipboardCheck, "Vérification", "Review"))]),
    ...(role === "admin"
      ? [
          tab("users", tabLabel(Users, "Utilisateurs", "Users")),
          tab("model", tabLabel(Server, "Modèle", "Model")),
        ]
      : []),
  ];
}

/** Shown when the session could not be checked at all. */
function AuthFailure({ cause }: { cause: unknown }) {
  const unreachable = cause instanceof ApiError && cause.status === 0;
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div
        role="alert"
        className="max-w-md rounded-lg border border-danger-line bg-danger-bg-soft p-6 text-danger shadow-sm"
      >
        <h1 className="text-lg font-semibold">
          {unreachable ? (
            <Bilingual
              fr="Impossible de se connecter au serveur"
              en="Unable to connect to the server"
            />
          ) : (
            <Bilingual fr="Impossible de vérifier la session" en="Unable to verify your session" />
          )}
        </h1>
        <p className="mt-2 text-sm">
          {unreachable ? (
            <Bilingual
              fr="Vérifiez que le backend est démarré et réessayez."
              en="Check that the backend is running and try again."
            />
          ) : (
            formatError(cause)
          )}
        </p>
        <Button type="button" className="mt-4" onClick={() => window.location.reload()}>
          <Bilingual fr="Réessayer" en="Retry" />
        </Button>
      </div>
    </div>
  );
}

function SignOutDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const notify = useNotify();

  const signOut = async () => {
    try {
      await AuthService.logout();
      navigate("/login");
    } catch (cause) {
      onClose();
      notify.failure(cause);
    }
  };

  return (
    <ConfirmDialog
      id="logout-title"
      closeButton
      title={<Bilingual fr="Se déconnecter" en="Sign out" />}
      description={
        <Bilingual
          fr="Voulez-vous vraiment quitter PDF LLM ?"
          en="Are you sure you want to sign out of PDF LLM?"
        />
      }
      confirmLabel={<Bilingual fr="Se déconnecter" en="Sign out" />}
      onConfirm={() => void signOut()}
      onCancel={onClose}
    />
  );
}

/** Everything around a signed-in page: the access check, navigation and messages. */
export default function AppLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isChecking, user, authError } = useAuthRequired(pathname);
  const [busy, setBusy] = useState(false);
  const { appearance, setAppearance } = useAppearance();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);

  useEffect(() => {
    if (!isChecking && !authError && !isAuthenticated) navigate("/login");
  }, [authError, isChecking, isAuthenticated, navigate]);

  const session = useMemo<Session | null>(() => {
    if (!user) return null;
    const role = roleOf(user.scopes);
    return {
      user,
      isAdmin: role === "admin",
      canReview: role !== "user",
      isReviewer: role === "reviewer",
      setBusy,
      appearance,
      setAppearance,
    };
  }, [user, appearance, setAppearance]);

  if (isChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Loader size="lg" />
      </div>
    );
  }
  if (authError) return <AuthFailure cause={authError} />;
  if (!isAuthenticated || !session) return null;

  const role = roleOf(session.user.scopes);

  return (
    <SessionContext.Provider value={session}>
      <NotifyProvider page={pathname}>
        <UploadsProvider>
          <Shell
            tabs={tabsFor(role)}
            activeTab={pathname.split("/")[1]}
            busy={busy}
            userName={fullName(session.user) || session.user.matricule}
            role={ROLE_LABELS[role]}
            onNavigate={(path) => navigate(path)}
            onLogout={() => setConfirmingSignOut(true)}
          >
            {/* A page starts afresh each time it is opened. */}
            <Fragment key={pathname}>
              <Outlet />
            </Fragment>
          </Shell>
        </UploadsProvider>
        {confirmingSignOut && <SignOutDialog onClose={() => setConfirmingSignOut(false)} />}
      </NotifyProvider>
    </SessionContext.Provider>
  );
}
