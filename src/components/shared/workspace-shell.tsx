"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BarChart3,
  Calendar,
  ClipboardList,
  Database,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Megaphone,
  Users,
} from "lucide-react";
import { AppSidebar } from "@/components/shared/app-sidebar";
import type { ClassSidebarContext, NavItem } from "@/lib/navigation/nav-items";
import { AppHeader } from "@/components/shared/app-header";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils/cn";

interface WorkspaceShellProps {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  schoolName?: string | null;
  roleLabel: string;
  classSidebar?: ClassSidebarContext;
  navItems: NavItem[];
  initialUnreadCount?: number;
  children: ReactNode;
}

const MOBILE_ICON_MAP = {
  dashboard: LayoutDashboard,
  classes: Users,
  "question-bank": Database,
  assignments: ClipboardList,
  exams: FileText,
  materials: FolderOpen,
  announcements: Megaphone,
  statistics: BarChart3,
  calendar: Calendar,
  results: Award,
};

export function WorkspaceShell({
  userId,
  fullName,
  email,
  avatarUrl,
  schoolName,
  roleLabel,
  classSidebar,
  navItems,
  initialUnreadCount = 0,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);

  useEffect(() => {
    let active = true;
    const fetchUnread = async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { count } = await supabase
          .from("user_notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("is_read", false);
        if (active && typeof count === "number") {
          setUnreadCount(count);
        }
      } catch {
        // Ignore
      }
    };

    void fetchUnread();

    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    try {
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(`sidebar-unread-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "user_notifications",
            filter: `user_id=eq.${userId}`,
          },
          () => {
            void fetchUnread();
          }
        )
        .subscribe();
    } catch {
      // Ignore
    }

    return () => {
      active = false;
      if (channel) {
        const supabase = createSupabaseBrowserClient();
        supabase.removeChannel(channel);
      }
    };
  }, [userId]);

  const settingsHref = navItems.find((i) => i.icon === "settings")?.href ?? "/profile";
  const mobileBottomItems = navItems.slice(0, 4);

  // Distraction-free mode for active online exam runner
  if (pathname.startsWith("/student/exam/")) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar
        roleLabel={roleLabel}
        schoolName={schoolName}
        classSidebar={classSidebar}
        items={navItems}
        unreadCount={unreadCount}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        <AppHeader
          userId={userId}
          fullName={fullName}
          email={email}
          avatarUrl={avatarUrl}
          roleLabel={roleLabel}
          classNameLabel={classSidebar?.name}
          settingsHref={settingsHref}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Breadcrumbs classLabel={classSidebar?.name} />
            {children}
          </div>
        </main>

        {/* Mobile Bottom Quick Navigation */}
        <nav
          aria-label="Điều hướng nhanh trên di động"
          className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-border bg-card/95 backdrop-blur-md lg:hidden"
        >
          {mobileBottomItems.map((item) => {
            const Icon =
              MOBILE_ICON_MAP[item.icon as keyof typeof MOBILE_ICON_MAP] ??
              LayoutDashboard;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate max-w-[72px]">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
