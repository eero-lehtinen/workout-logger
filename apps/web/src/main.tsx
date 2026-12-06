import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DbGate } from "./components/db-gate.tsx";
import { SyncRunner } from "./components/sync-runner.tsx";
import { DatabaseProvider } from "./db/react.tsx";
import "./i18n/index.ts";
import { initAccount } from "./lib/account.ts";
import { onHealthRationale } from "./lib/health-connect.ts";
import { runningInstalled, watchInstall } from "./lib/install.ts";
import { routeBeforeSwitch, startLiveUpdates } from "./lib/live-update.ts";
import { isNative } from "./lib/platform.ts";
import { requestPersistenceOnce } from "./lib/storage.ts";
import { initTheme } from "./lib/theme.ts";
import { AppRouterProvider, createAppRouter } from "./router.tsx";
import "./styles.css";
import { ensureTemporal } from "./lib/temporal.ts";

await ensureTemporal();

const route = routeBeforeSwitch();
if (route) history.replaceState(null, "", route);

const router = createAppRouter();

const rootElement = document.getElementById("app");
if (!rootElement) {
  throw new Error("Missing #app element");
}

// Neither applies to the Android app: it isn't installed from the browser,
// and its WebView never grants persistence.
if (!isNative) {
  watchInstall();
  void requestPersistenceOnce(runningInstalled() ? "installed" : "browser");
}

initTheme();
initAccount();
startLiveUpdates();
onHealthRationale(() => void router.navigate({ to: "/privacy" }));

createRoot(rootElement).render(
  <StrictMode>
    <DatabaseProvider fallback={DbGate}>
      <SyncRunner />
      <AppRouterProvider router={router} />
    </DatabaseProvider>
  </StrictMode>,
);
