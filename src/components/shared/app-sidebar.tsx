"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  ClipboardList,
  Database,
  FileText,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { cn, getInitials } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import type {
  ClassSidebarContext,
  NavIconKey,
  NavItem,
} from "@/lib/navigation/nav-items";

export type { ClassSidebarContext, NavIconKey, NavItem };

const ICON_MAP = {
  dashboard: LayoutDashboard,
  classes: Users,
  "question-bank": Database,
  exams: FileText,
  assignments: ClipboardList,
  grading: CheckSquare,
  statistics: BarChart3,
  calendar: Calendar,
  notifications: Bell,
  announcements: Megaphone,
  materials: FolderOpen,
  settings: Settings,
  results: Award,
  history: History,
  progress: TrendingUp,
} satisfies Record<NavIconKey, React.ComponentType<{ className?: string }>>;

interface AppSidebarProps {
  roleLabel: string;
  schoolName?: string | null;
  classSidebar?: ClassSidebarContext;
  items: NavItem[];
  unreadCount?: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function AppSidebar({
  roleLabel,
  schoolName,
  classSidebar,
  items,
  unreadCount = 0,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: AppSidebarProps) {
  const pathname = usePathname();

  const isActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const navContent = (isMobile = false) => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 overflow-hidden"
          onClick={isMobile ? onCloseMobile : undefined}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
            <GraduationCap className="h-5 w-5" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="text-base font-bold tracking-tight">EHub</p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                {roleLabel}
              </p>
            </div>
          )}
        </Link>

        {isMobile ? (
          <Button variant="ghost" size="icon" onClick={onCloseMobile} aria-label="Đóng thanh điều hướng">
            <X className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            className="hidden lg:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        )}
      </div>

      {classSidebar ? (
        <div className="mx-3 mt-3 space-y-2.5">
          <Link
            href={classSidebar.backHref}
            onClick={isMobile ? onCloseMobile : undefined}
            title={collapsed && !isMobile ? "Quay lại danh sách lớp" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-xl border border-border bg-secondary/40 px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
              collapsed && !isMobile && "justify-center px-2"
            )}
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            {(!collapsed || isMobile) && <span>Danh sách lớp</span>}
          </Link>

          <div
            className={cn(
              "rounded-xl border border-primary/20 bg-primary/5 p-2.5",
              collapsed && !isMobile && "flex justify-center p-2"
            )}
            title={classSidebar.name}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                {getInitials(classSidebar.name)}
              </div>
              {(!collapsed || isMobile) && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-foreground">
                    {classSidebar.name}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {classSidebar.subjectLabel}
                  </p>
                  <p className="truncate text-[10px] font-medium text-primary/80">
                    {classSidebar.schoolYearLabel} • {classSidebar.code}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (!collapsed || isMobile) && schoolName ? (
        <div className="mx-3 mt-3 rounded-xl border border-border bg-muted/50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Đơn vị trường học
          </p>
          <p className="truncate text-xs font-medium">{schoolName}</p>
        </div>
      ) : null}

      <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
        {items.map((item) => {
          const Icon = ICON_MAP[item.icon];
          const active = isActive(item);
          const itemBadge =
            typeof item.badgeCount === "number"
              ? item.badgeCount
              : item.showUnreadBadge
                ? unreadCount
                : 0;
          const showBadge = itemBadge > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={isMobile ? onCloseMobile : undefined}
              title={collapsed && !isMobile ? item.label : undefined}
              className={cn(
                "relative flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                collapsed && !isMobile && "justify-center px-2"
              )}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              </span>
              {showBadge ? (
                <span
                  className={cn(
                    "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold",
                    active
                      ? "bg-primary-foreground text-primary"
                      : "bg-primary text-primary-foreground",
                    collapsed && !isMobile && "absolute right-1 top-1 h-4 min-w-[16px] px-1 text-[10px]"
                  )}
                >
                  {itemBadge > 99 ? "99+" : itemBadge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-3 space-y-2">
        <Link
          href="/help"
          onClick={isMobile ? onCloseMobile : undefined}
          title={collapsed && !isMobile ? "Trợ giúp" : undefined}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
            collapsed && !isMobile && "justify-center px-2"
          )}
        >
          <HelpCircle className="h-4 w-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Trợ giúp</span>}
        </Link>
        {(!collapsed || isMobile) && (
          <div className="flex items-center gap-2.5 rounded-xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
            <BookOpen className="h-4 w-4 shrink-0 text-accent" />
            <span className="truncate">Nền tảng Giáo dục EHub</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex lg:flex-col lg:shrink-0 border-r border-border bg-card transition-all duration-200",
          collapsed ? "lg:w-[72px]" : "lg:w-64"
        )}
      >
        {navContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="fixed inset-y-0 left-0 w-72 border-r border-border bg-card shadow-2xl">
            {navContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
