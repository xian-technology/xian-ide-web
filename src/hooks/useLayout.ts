import { useState } from "react";

import { useMediaQuery } from "./useMediaQuery";
import { useStoredState } from "./useStoredState";

export type DrawerTab = "problems" | "activity";
/** On a phone one of these fills the screen at a time. */
export type MobileView = "files" | "code" | "panel" | "drawer";

export interface SizeLimits { initial: number; min: number; max: number }
export const SIDEBAR: SizeLimits = { initial: 232, min: 190, max: 420 };
export const PANEL: SizeLimits = { initial: 340, min: 290, max: 560 };
export const DRAWER: SizeLimits = { initial: 220, min: 120, max: 520 };

export function clampSize(size: number, { min, max }: SizeLimits): number {
  return Math.max(min, Math.min(max, size));
}

const storedSize = (limits: SizeLimits) => (stored: unknown) =>
  (typeof stored === "number" ? clampSize(stored, limits) : limits.initial);
const sidebarSize = storedSize(SIDEBAR);
const panelSize = storedSize(PANEL);
const drawerSize = storedSize(DRAWER);
const openByDefault = (stored: unknown) => stored !== false;
const storedDrawerTab = (stored: unknown): DrawerTab | null =>
  (stored === "problems" || stored === "activity" ? stored : null);

export function useLayout() {
  const [sidebarWidth, setSidebarWidth] = useStoredState("xian-ide-sidebar-width", sidebarSize);
  const [panelWidth, setPanelWidth] = useStoredState("xian-ide-panel-width", panelSize);
  const [drawerHeight, setDrawerHeight] = useStoredState("xian-ide-bottom-height", drawerSize);
  const [sidebarOpen, setSidebarOpen] = useStoredState("xian-ide-sidebar-open", openByDefault);
  const [panelOpen, setPanelOpen] = useStoredState("xian-ide-panel-open", openByDefault);
  const [drawerTab, setDrawerTab] = useStoredState("xian-ide-drawer", storedDrawerTab);
  const [mobileView, setMobileView] = useState<MobileView>("code");
  const mobile = useMediaQuery("(max-width: 760px)");

  return {
    mobile, mobileView, setMobileView,
    sidebarWidth, setSidebarWidth, sidebarOpen, setSidebarOpen,
    panelWidth, setPanelWidth, panelOpen, setPanelOpen,
    drawerHeight, setDrawerHeight, drawerTab, setDrawerTab,
  };
}

export type Layout = ReturnType<typeof useLayout>;
