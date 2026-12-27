import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Button, Card, ConfirmDialog } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import { AuthService, type Session } from "~/services/auth.service";
import { SessionListItem } from "./session-list-item";

/** Where the account is signed in, with a way to sign those devices out. */
export function DeviceSettings() {
  const notify = useNotify();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [toRevoke, setToRevoke] = useState<string | null>(null);
  const [confirmingRevokeAll, setConfirmingRevokeAll] = useState(false);

  useEffect(() => {
    AuthService.getSessions()
      .then((result) => setSessions(result.items))
      .catch(notify.failure);
  }, [notify]);

  const revoke = async (tokenId: string) => {
    setToRevoke(null);
    notify.clear();
    try {
      await AuthService.revokeSession(tokenId);
      setSessions((current) => current.filter((session) => session.token_id !== tokenId));
      notify.success("Session révoquée.");
    } catch (cause) {
      notify.failure(cause);
    }
  };

  const revokeAll = async () => {
    setConfirmingRevokeAll(false);
    notify.clear();
    try {
      await AuthService.revokeAllSessions();
      setSessions([]);
      notify.success("Toutes les sessions ont été révoquées. Reconnectez-vous.");
      navigate("/login");
    } catch (cause) {
      notify.failure(cause);
    }
  };

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              <Bilingual fr="Appareils connectés" en="Connected devices" />
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              <Bilingual
                fr="Sessions actives pour ce compte."
                en="Sessions where this account is currently signed in."
              />
            </p>
          </div>
          {sessions.length > 0 && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setConfirmingRevokeAll(true)}
            >
              <Bilingual fr="Déconnecter tous les appareils" en="Sign out all devices" />
            </Button>
          )}
        </div>
        <div className="mt-5 divide-y divide-line-soft border-t border-line-soft">
          {sessions.length === 0 ? (
            <p className="py-6 text-sm text-ink-faint">
              <Bilingual fr="Aucune session active." en="No active sessions." />
            </p>
          ) : (
            sessions.map((session) => (
              <SessionListItem key={session.token_id} session={session} onRevoke={setToRevoke} />
            ))
          )}
        </div>
      </Card>

      {toRevoke && (
        <ConfirmDialog
          id="revoke-session-title"
          closeButton
          title={<Bilingual fr="Supprimer la session" en="Delete session" />}
          description={
            <Bilingual
              fr="Voulez-vous vraiment supprimer cette session ? L'appareil devra se reconnecter."
              en="Are you sure you want to delete this session? The device will need to sign in again."
            />
          }
          confirmLabel={<Bilingual fr="Supprimer" en="Delete" />}
          onConfirm={() => void revoke(toRevoke)}
          onCancel={() => setToRevoke(null)}
        />
      )}

      {confirmingRevokeAll && (
        <ConfirmDialog
          id="revoke-all-title"
          closeButton
          title={<Bilingual fr="Supprimer toutes les sessions" en="Delete all sessions" />}
          description={
            <Bilingual
              fr="Voulez-vous vraiment supprimer toutes les sessions actives ? Vous devrez vous reconnecter."
              en="Are you sure you want to delete all active sessions? You will need to sign in again."
            />
          }
          confirmLabel={<Bilingual fr="Supprimer tout" en="Delete all" />}
          onConfirm={() => void revokeAll()}
          onCancel={() => setConfirmingRevokeAll(false)}
        />
      )}
    </>
  );
}
