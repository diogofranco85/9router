"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "../Sidebar";
import Header from "../Header";
import { useAppShell } from "@/shared/hooks/useAppShell";

function isFullHeightPath(pathname = "") {
  return pathname === "/dashboard/basic-chat" || pathname === "/chat" || pathname.startsWith("/chat/");
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const { isWorkspace } = useAppShell();
  const fullHeight = isFullHeightPath(pathname);

  useEffect(() => {
    if (!isWorkspace) return;
    const onClick = (event) => {
      const link = event.target?.closest?.("a[href^='/dashboard']");
      if (!link) return;
      const href = link.getAttribute("href");
      if (!href) return;
      event.preventDefault();
      window.location.assign(href.replace(/^\/dashboard/, "/workspace"));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [isWorkspace, pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    document.documentElement.classList.add("lg-sidebar-open");
    const handleEscape = (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.documentElement.classList.remove("lg-sidebar-open");
      document.removeEventListener("keydown", handleEscape);
    };
  }, [sidebarOpen]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg lg-stage lg-app-shell">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 lg-scrim lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - Desktop */}
      <div className="dashboard-sidebar hidden lg:flex p-3 pr-0">
        <Sidebar />
      </div>

      {/* Sidebar - Mobile */}
      <div
        inert={!sidebarOpen}
        className={`lg-mobile-sidebar fixed inset-y-0 left-0 z-50 p-3 transform lg:hidden transition-transform duration-500 [transition-timing-function:var(--lg-ease-spring)] ${
          sidebarOpen ? "translate-x-0" : "-translate-x-[110%]"
        }`}
      >
        <Sidebar onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Main content */}
      <main className="flex flex-col flex-1 h-full min-w-0 relative transition-colors duration-300 isolate p-3">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <div className={`lg-scroll-region flex-1 overflow-y-auto custom-scrollbar ${fullHeight ? "flex flex-col overflow-hidden" : "dashboard-content px-2 pb-8 pt-4 lg:px-4 lg:pt-5"}`}>
          <div className={`${fullHeight ? "flex-1 w-full h-full min-h-0 flex flex-col" : "max-w-7xl mx-auto"}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}
