import { createContext, useContext, type ReactNode } from "react";
import { useClerk, useUser } from "@clerk/react";

/** Clerk sign-in state for the S3 Developer Console. Clerk is optional: without a publishable key the desk still runs on the desk token. */
export type AuthSession = {
  configured: boolean;
  loaded: boolean;
  signedIn: boolean;
  signOut: (redirectUrl: string) => void;
};

const NO_CLERK: AuthSession = { configured: false, loaded: true, signedIn: false, signOut: () => undefined };

const AuthSessionContext = createContext<AuthSession>(NO_CLERK);

/** Render only inside ClerkProvider. */
export function ClerkSessionBridge({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useUser();
  const { signOut } = useClerk();
  const value: AuthSession = {
    configured: true,
    loaded: isLoaded,
    signedIn: Boolean(isSignedIn),
    signOut: (redirectUrl) => void signOut({ redirectUrl }),
  };
  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSession {
  return useContext(AuthSessionContext);
}
