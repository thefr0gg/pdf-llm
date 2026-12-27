import { createContext, useContext } from "react";
import type { User } from "~/lib/auth";
import type { Appearance } from "~/lib/theme";

export interface Session {
  user: User;
  isAdmin: boolean;
  /** Admins and reviewers may verify anyone's extractions. */
  canReview: boolean;
  /** Reviewers check other people's documents and upload none of their own. */
  isReviewer: boolean;
  /** Navigation is blocked while something that must not be left is running. */
  setBusy: (busy: boolean) => void;
  appearance: Appearance;
  setAppearance: (appearance: Appearance) => void;
}

export const SessionContext = createContext<Session | null>(null);

/** The signed-in account. Only for pages under the app layout. */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs the app layout");
  return session;
}
