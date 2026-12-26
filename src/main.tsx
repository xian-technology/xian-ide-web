import { typeCommasAsPoints } from "@xian-tech/client";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./lib/monaco-setup";
import { offerWalletConnect } from "./lib/wallet";

// The project ID is public. An empty VITE_WALLETCONNECT_PROJECT_ID leaves only the browser extension.
offerWalletConnect(import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? "5b4c41698ebed6e52ba745b9111eada9");

typeCommasAsPoints(document);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
