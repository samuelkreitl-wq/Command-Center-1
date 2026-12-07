import React from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider, SignIn, SignUp } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { Route, Router as WouterRouter, Switch, useLocation } from "wouter";
import App from "./App";
import { saveDeskToken } from "./lib/desk-auth";
import "./index.css";
import "./auth.css";

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#a9c66c",
    colorForeground: "#e6ece8",
    colorMutedForeground: "#91a19e",
    colorDanger: "#d69d79",
    colorBackground: "#101719",
    colorInput: "#0a0e10",
    colorInputForeground: "#e6ece8",
    colorNeutral: "#e6ece8",
    fontFamily: "Manrope, sans-serif",
    borderRadius: "2px",
  },
  elements: {
    rootBox: { width: "100%", display: "flex", justifyContent: "center" },
    cardBox: {
      width: "440px",
      maxWidth: "100%",
      overflow: "hidden",
      backgroundColor: "#101719",
      border: "1px solid #293638",
      boxShadow: "0 24px 80px rgba(0,0,0,.45)",
    },
    card: { backgroundColor: "transparent", boxShadow: "none", border: "0" },
    footer: { backgroundColor: "transparent", boxShadow: "none", border: "0" },
    headerTitle: { color: "#e6ece8", fontWeight: 800 },
    headerSubtitle: { color: "#91a19e" },
    formFieldLabel: { color: "#c8d2cd" },
    formFieldInput: { color: "#e6ece8", backgroundColor: "#0a0e10", borderColor: "#384747" },
    formButtonPrimary: { color: "#172015", backgroundColor: "#a9c66c" },
    footerActionText: { color: "#91a19e" },
    footerActionLink: { color: "#a9c66c" },
    dividerText: { color: "#91a19e" },
    socialButtonsBlockButtonText: { color: "#e6ece8" },
    alertText: { color: "#e6ece8" },
  },
};

function SignInPage() {
  return (
    <div className="auth-route">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="auth-route">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

function ClerkRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: "Welcome to Sophia", subtitle: "Sign in to open your Developer Console." } },
        signUp: { start: { title: "Create your Sophia account", subtitle: "Accounts require a separate Developer role for system access." } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <Switch>
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
        <Route component={App} />
      </Switch>
    </ClerkProvider>
  );
}

function DeskTokenEntry() {
  const [token, setToken] = React.useState("");
  return (
    <form className="topbar-right" onSubmit={(event) => {
      event.preventDefault();
      saveDeskToken(token);
      window.location.reload();
    }}>
      <input aria-label="Desk token" className="input" type="password" autoComplete="off"
        placeholder="Desk token" value={token} onChange={(event) => setToken(event.target.value)} />
      <button className="button-secondary" type="submit">Save token</button>
    </form>
  );
}

function Root() {
  if (!clerkPubKey) return <><DeskTokenEntry /><App /></>;
  return (
    <WouterRouter base={basePath}>
      <ClerkRoutes />
    </WouterRouter>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><Root /></React.StrictMode>,
);

