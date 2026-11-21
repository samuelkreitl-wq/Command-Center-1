import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppShell } from '@/components/app-shell';
import NotFound from '@/pages/not-found';
import Landing from '@/pages/landing';
import CommandCenterPage from '@/pages/command-center';
import ModulePage from '@/pages/module-page';
import ArchitecturePage from '@/pages/architecture';
import ConsolidationPage from '@/pages/consolidation';
import Btc15LedgerPage from '@/pages/btc15-ledger';
import {
  Route,
  Redirect,
  Switch,
  useLocation,
  Router as WouterRouter,
} from 'wouter';

const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#f4b942',
    colorForeground: '#251d35',
    colorMutedForeground: '#756d82',
    colorBackground: '#fffaf0',
    colorInput: '#fffdf8',
    colorInputForeground: '#251d35',
    colorDanger: '#b94a48',
    colorNeutral: '#ded6c8',
    fontFamily: 'Manrope, sans-serif',
    borderRadius: '0.75rem',
  },
};

function stripBase(path: string) {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

function HomeRedirect() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return null;
  return isSignedIn ? <Redirect to="/command-center" /> : <Landing />;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return null;
  return isSignedIn ? <>{children}</> : <Redirect to="/" />;
}

function CommandCenterRoute() {
  return <ProtectedRoute><AppShell><CommandCenterPage /></AppShell></ProtectedRoute>;
}

function ModuleRoute() {
  return <ProtectedRoute><AppShell><ModulePage /></AppShell></ProtectedRoute>;
}

function ArchitectureRoute() {
  return <ProtectedRoute><AppShell><ArchitecturePage /></AppShell></ProtectedRoute>;
}

function ConsolidationRoute() {
  return <ProtectedRoute><AppShell><ConsolidationPage /></AppShell></ProtectedRoute>;
}

function Btc15Route() {
  return <ProtectedRoute><AppShell><Btc15LedgerPage /></AppShell></ProtectedRoute>;
}

function Router() {
  return (
    // Keep a shared shell (sidebar, navbar) outside the boundary so it
    // survives a page crash.
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={HomeRedirect} />
        <Route path="/sign-in/*?" component={() => <div className="clerk-page"><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></div>} />
        <Route path="/sign-up/*?" component={() => <div className="clerk-page"><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></div>} />
        <Route path="/command-center" component={CommandCenterRoute} />
        <Route path="/architecture" component={ArchitectureRoute} />
        <Route path="/consolidation" component={ConsolidationRoute} />
        <Route path="/btc15" component={Btc15Route} />
        <Route path="/:module" component={ModuleRoute} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  if (!clerkPubKey) {
    throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY');
  }
  return (
    <WouterRouter base={basePath}>
      <ClerkProvider
        publishableKey={clerkPubKey}
        proxyUrl={clerkProxyUrl}
        appearance={clerkAppearance}
        signInUrl={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
        routerPush={(to) => window.history.pushState({}, '', stripBase(to))}
        routerReplace={(to) => window.history.replaceState({}, '', stripBase(to))}
      >
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <Router />
            <Toaster />
          </TooltipProvider>
        </QueryClientProvider>
      </ClerkProvider>
    </WouterRouter>
  );
}

export default App;
