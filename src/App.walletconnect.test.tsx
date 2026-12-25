// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import App from "./App";
import { offerWalletConnect } from "./lib/wallet";

vi.mock("./editor/ContractEditor", () => ({ ContractEditor: () => null }));

const ACCOUNT = "0123456789abcdef".repeat(4);

declare const jsdom: { window: Window };

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
  Element.prototype.scrollIntoView = () => {};
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event("close")); };
  offerWalletConnect("project");
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "xian");
  Reflect.deleteProperty(window, "xianProviders");
});

function installExtension() {
  let accounts: string[] = [];
  const provider = {
    request: async ({ method }: { method: string }) => {
      if (method === "xian_requestAccounts") accounts = [ACCOUNT];
      if (method === "xian_disconnect") accounts = [];
      return method === "xian_chainId" ? "chain-1" : accounts;
    },
    on: () => {},
    removeListener: () => {},
  };
  const providers = [{ metadata: { id: "extension", name: "Extension" }, provider }];
  Object.assign(window, { xian: { provider, providers }, xianProviders: providers });
}

const dialog = () => document.body.lastElementChild?.shadowRoot?.querySelector("dialog");
const dialogButton = (name: string) =>
  [...dialog()!.querySelectorAll("button")].find((entry) => entry.textContent!.includes(name) || entry.ariaLabel === name)!;
const connect = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Connect wallet" }));
  await waitFor(() => expect(dialog()).toBeTruthy());
};

it("connects the extension when the user picks it", async () => {
  installExtension();
  render(<App />);
  await connect();

  dialogButton("Browser extension").click();

  await screen.findByRole("button", { name: `Wallet ${ACCOUNT}` });
  fireEvent.click(screen.getByRole("tab", { name: /Activity/ }));
  expect(screen.getByText(`Wallet connected: ${ACCOUNT}`)).toBeTruthy();
});

it("says when the network a wallet would connect for is down", async () => {
  render(<App />);
  await connect();

  await waitFor(() => expect(dialog()!.textContent).toContain("The network of this site does not answer"));
});

it("closes without a complaint and can be opened again", async () => {
  render(<App />);
  await connect();
  dialogButton("Close").click();

  await waitFor(() => expect(dialog()).toBeFalsy());
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByText(/closed the wallet connection|No Xian wallet/)).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: /Activity/ }));
  expect(screen.queryByText(/Wallet connected/)).toBeNull();
  await connect();
});
