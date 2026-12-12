"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AppSidebar } from "@/components/shared/app-sidebar";
import { AppHeader } from "@/components/shared/app-header";
import {
  isExamFocusRoute,
  sidebarMode,
  type SidebarVisibility,
} from "@/lib/navigation/mode";
import type { ClassSidebarContext, NavItem } from "@/lib/navigation/nav-items";

interface WorkspaceShellProps {
  userId: string;
  fullName: string;
  email: string;
  roleLabel: string;
  avatarUrl?: string | null;
  schoolName?: string;
  classSidebar?: ClassSidebarContext;
  navItems: NavItem[];
  children: ReactNode;
}

function isMultiPaneWorkspace(pathname: string): boolean {
  return (
    /^\/(?:teacher|student)\/classes\/[^/]+\/assignments(?:\/.*)?$/.test(pathname) ||
    /^\/student\/results\/[^/]+$/.test(pathname) ||
    /^\/teacher\/grading\/[^/]+$/.test(pathname)
  );
}

export function WorkspaceShell({
  userId,
  fullName,
  email,
  roleLabel,
  avatarUrl,
  classSidebar,
  navItems,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const query = useSearchParams();
  const isPreview = query.get("tab") === "exam" && query.get("preview") === "1";

  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const settingsHref = classSidebar
    ? classSidebar.backHref.replace(/\/classes$/, "/settings")
    : navItems.find((i) => i.icon === "settings")?.href ?? "/profile";

  if (isExamFocusRoute(pathname, isPreview)) {
    return <>{children}</>;
  }

  const routeMode = sidebarMode(pathname, isPreview);
  const hasClassSidebar = Boolean(classSidebar) && routeMode === "expanded";
  const visibility: SidebarVisibility =
    hasClassSidebar && !sidebarHidden ? "expanded" : "hidden";
  const multiPane = isMultiPaneWorkspace(pathname);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-[#1e293b]">
      <AppHeader
        userId={userId}
        fullName={fullName}
        email={email}
        roleLabel={roleLabel}
        avatarUrl={avatarUrl}
        settingsHref={settingsHref}
        canToggleSidebar={hasClassSidebar}
        sidebarVisibility={visibility}
        onShowSidebar={() => setSidebarHidden(false)}
        onOpenMobileMenu={() => setMobileOpen(true)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {hasClassSidebar ? (
          <AppSidebar
            classSidebar={classSidebar}
            items={navItems}
            visibility={visibility}
            onHideSidebar={() => setSidebarHidden(true)}
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
          />
        ) : null}

        <main
          className={
            multiPane
              ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white"
              : "min-h-0 min-w-0 flex-1 overflow-y-auto ehub-scroll bg-white p-4 sm:p-6"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
