import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { BrowserRouter } from "react-router";
import { Toaster } from "sonner";
import "@fontsource-variable/hanken-grotesk";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/portal.css";
import App from "./App";
import { setSignedOutHandler } from "./lib/api";
import { useTheme } from "./lib/theme";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15 * 1000,
      retry: (count, error) => count < 2 && !(error.status >= 400 && error.status < 500),
    },
  },
});
setSignedOutHandler(() => client.setQueryData(["me"], null));

function Toasts() {
  return <Toaster theme={useTheme()} position="bottom-right" closeButton />;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toasts />
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>
);
