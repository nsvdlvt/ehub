"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  ChevronDown,
  Database,
  History,
  LogOut,
  Menu,
  PanelLeftOpen,
  Settings,
  User,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { NotificationCenter } from "@/components/shared/notification-center";
import { buildGlobalHeaderNav, isGlobalHeaderNavActive } from "@/lib/navigation/nav-items";
import type { SidebarVisibility } from "@/lib/navigation/mode";
import { cn, getInitials } from "@/lib/utils/cn";

interface AppHeaderProps {
  userId: string;
  fullName: string;
  email: string;
  roleLabel: string;
  avatarUrl?: string | null;
  settingsHref: string;
  onOpenMobileMenu?: () => void;
  /** Optional class sidebar visibility & desktop reopen button */
  canToggleSidebar?: boolean;
  sidebarVisibility?: SidebarVisibility;
  onShowSidebar?: () => void;
  /** Kept optional for backwards compatibility; global header is always unified */
  resultNavigation?: boolean;
}

export function AppHeader({
  userId,
  fullName,
  email,
  roleLabel,
  avatarUrl,
  settingsHref,
  onOpenMobileMenu,
  canToggleSidebar = false,
  sidebarVisibility = "hidden",
  onShowSidebar,
}: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [openAtPath, setOpenAtPath] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuOpen = openAtPath === pathname;

  const isTeacher =
    pathname.startsWith("/teacher") || settingsHref.startsWith("/teacher");
  const role: "teacher" | "student" = isTeacher ? "teacher" : "student";
  const homeHref = role === "teacher" ? "/teacher" : "/student";
  const headerItems = buildGlobalHeaderNav(role);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenAtPath(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenAtPath(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-[#e2e4e8] bg-white px-3 sm:px-5">
      {/* Left: Reopen sidebar control (when hidden / mobile) + EHub logo */}
      <div className="flex min-w-0 items-center gap-2.5">
        {canToggleSidebar && onOpenMobileMenu ? (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở danh mục lớp"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#e2e4e8] bg-white text-[#475569] hover:bg-[#f0f7fc] hover:text-[#2188db] md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        ) : null}

        {canToggleSidebar && sidebarVisibility === "hidden" && onShowSidebar ? (
          <button
            type="button"
            onClick={onShowSidebar}
            aria-label="Mở danh mục lớp"
            title="Mở danh mục lớp"
            className="hidden items-center gap-1.5 rounded-[6px] border border-[#e2e4e8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#334155] transition-colors hover:border-[#2188db]/40 hover:bg-[#f0f7fc] hover:text-[#2188db] md:inline-flex"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" />
            <span>Danh mục lớp</span>
          </button>
        ) : null}

        <Link
          href={homeHref}
          className="inline-flex items-center gap-2 rounded-[6px] py-1 pr-2 text-[#1e293b] transition-opacity hover:opacity-90"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#2188db] text-sm font-bold tracking-tight text-white">
            E
          </span>
          <span className="text-[16px] font-bold tracking-tight text-[#1e293b]">
            EHub
          </span>
        </Link>
      </div>

      {/* Center: Global Primary Navigation */}
      <nav
        aria-label="Điều hướng chính"
        className="flex h-full items-center gap-1 sm:gap-2"
      >
        {headerItems.map((item) => {
          const active = isGlobalHeaderNavActive(item, pathname);
          return (
            <Link
              key={item.key}
              href={item.href}
              className={cn(
                "relative flex h-full items-center px-3 text-[13.5px] font-medium transition-colors sm:px-4",
                active
                  ? "text-[#2188db]"
                  : "text-[#4b5563] hover:bg-[#f8fafc] hover:text-[#1e293b]"
              )}
            >
              <span>{item.label}</span>
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute right-2 bottom-0 left-2 h-[2.5px] rounded-t-full bg-[#2188db]"
                />
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Right: Notification center + Account menu */}
      <div className="flex items-center gap-2">
        <NotificationCenter userId={userId} />

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenAtPath((prev) => (prev === pathname ? null : pathname))
            }
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="inline-flex h-9 items-center gap-2 rounded-[6px] border border-transparent px-2 py-1 text-left transition-colors hover:border-[#e2e4e8] hover:bg-[#f8fafc]"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-7 w-7 rounded-full border border-[#e2e4e8] object-cover"
              />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#e3f1fc] text-[11px] font-semibold text-[#2188db]">
                {getInitials(fullName || email)}
              </span>
            )}
            <span className="hidden max-w-[140px] truncate text-[13px] font-medium text-[#1e293b] sm:inline">
              {fullName || "Tài khoản"}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#858585]" />
          </button>

          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-60 rounded-[6px] border border-[#e2e4e8] bg-white py-1.5 shadow-sm"
            >
              <div className="border-b border-[#e2e4e8] px-3 py-2">
                <p className="truncate text-[13px] font-semibold text-[#1e293b]">
                  {fullName}
                </p>
                <p className="truncate text-[11.5px] text-[#858585]">{email}</p>
                <span className="mt-1 inline-block rounded bg-[#f0f7fc] px-1.5 py-0.5 text-[10.5px] font-medium text-[#2188db]">
                  {roleLabel}
                </span>
              </div>

              <div className="py-1">
                {role === "teacher" ? (
                  <>
                    <Link
                      href="/teacher/question-bank"
                      role="menuitem"
                      className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                    >
                      <Database className="h-3.5 w-3.5" />
                      Ngân hàng câu hỏi
                    </Link>
                    <Link
                      href="/teacher/statistics"
                      role="menuitem"
                      className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Thống kê giảng dạy
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/student/history"
                      role="menuitem"
                      className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                    >
                      <History className="h-3.5 w-3.5" />
                      Lịch sử làm bài
                    </Link>
                    <Link
                      href="/student/progress"
                      role="menuitem"
                      className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Tiến độ học tập
                    </Link>
                  </>
                )}

                <Link
                  href="/profile"
                  role="menuitem"
                  className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                >
                  <User className="h-3.5 w-3.5" />
                  Hồ sơ cá nhân
                </Link>
                <Link
                  href={settingsHref}
                  role="menuitem"
                  className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-[#334155] hover:bg-[#f0f7fc] hover:text-[#2188db]"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Cài đặt
                </Link>
              </div>

              <div className="border-t border-[#e2e4e8] pt-1">
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  role="menuitem"
                  className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] text-[#f44336] hover:bg-red-50 disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {signingOut ? "Đang đăng xuất..." : "Đăng xuất"}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
