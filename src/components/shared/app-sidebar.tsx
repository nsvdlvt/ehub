"use client";

import { useState, type ComponentType } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Copy,
  Database,
  FileText,
  FolderOpen,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  PanelLeftClose,
  Settings,
  Users,
  UsersRound,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  activeNavigation,
  type ClassSidebarContext,
  type NavIconKey,
  type NavItem,
} from "@/lib/navigation/nav-items";
import type { SidebarVisibility } from "@/lib/navigation/mode";
import { useClassTeacherDisplay } from "@/components/shared/class-teacher-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn, getInitials } from "@/lib/utils/cn";

export type { ClassSidebarContext, NavIconKey, NavItem };

const ICONS: Record<NavIconKey, ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  classes: BookOpen,
  assignments: FileText,
  exams: CheckSquare,
  questionBank: Database,
  grading: CheckSquare,
  calendar: Calendar,
  analytics: BarChart3,
  settings: Settings,
  announcements: Megaphone,
  materials: FolderOpen,
  lessons: Video,
  studyGroups: UsersRound,
  students: Users,
  history: History,
};

interface AppSidebarProps {
  classSidebar?: ClassSidebarContext;
  items: NavItem[];
  visibility: SidebarVisibility;
  onHideSidebar: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function AppSidebar({
  classSidebar,
  items,
  visibility,
  onHideSidebar,
  mobileOpen = false,
  onCloseMobile,
}: AppSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const teacherContextDisplay = useClassTeacherDisplay();
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  if (!classSidebar) {
    return null;
  }

  const isStudent = classSidebar.backHref.startsWith("/student");
  const activeHref = activeNavigation(items, pathname, classSidebar);
  const teacherName =
    classSidebar.teacherName ??
    teacherContextDisplay?.teacherName ??
    "Giáo viên phụ trách";
  const teacherAvatarUrl =
    classSidebar.teacherAvatarUrl ?? teacherContextDisplay?.teacherAvatarUrl ?? null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(classSidebar.code);
      toast.success(`Đã sao chép mã lớp ${classSidebar.code}`);
    } catch {
      toast.error("Không thể sao chép mã lớp");
    }
  };

  const handleLeaveClass = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      const res = await fetch(`/api/student/classes/${classSidebar.code}/leave`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể rời khỏi lớp học");
        return;
      }
      toast.success("Bạn đã rời khỏi lớp học");
      setLeaveOpen(false);
      onCloseMobile?.();
      router.push("/student/classes");
      router.refresh();
    } finally {
      setLeaving(false);
    }
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-white text-[#1e293b]">
      {/* Class Header + Teacher Card */}
      <div className="shrink-0 border-b border-[#e2e4e8] px-4 pt-3.5 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              className="truncate text-[14.5px] font-semibold leading-snug text-[#1e293b]"
              title={classSidebar.name}
            >
              {classSidebar.name}
            </h2>
            <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#858585]">
              <span>Mã lớp:</span>
              <span className="font-mono font-medium text-[#475569]">
                {classSidebar.code}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                title="Sao chép mã lớp"
                className="rounded p-0.5 text-[#858585] hover:bg-[#f0f7fc] hover:text-[#2188db]"
              >
                <Copy className="h-3 w-3" />
              </button>
            </div>
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng danh mục"
              className="rounded-[6px] p-1 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#1e293b]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onHideSidebar}
              aria-label="Ẩn danh mục lớp"
              title="Ẩn danh mục lớp"
              className="rounded-[6px] p-1 text-[#858585] transition-colors hover:bg-[#f0f7fc] hover:text-[#2188db]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-3 border-t border-[#f1f5f9] pt-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-[#858585]">
            Giáo viên
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            {teacherAvatarUrl ? (
              <img
                src={teacherAvatarUrl}
                alt={teacherName}
                className="h-7 w-7 shrink-0 rounded-full border border-[#e2e4e8] object-cover"
              />
            ) : (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e3f1fc] text-[11px] font-semibold text-[#2188db]">
                {getInitials(teacherName)}
              </span>
            )}
            <span className="truncate text-[13px] font-medium text-[#334155]">
              {teacherName}
            </span>
          </div>
        </div>
      </div>

      {/* Category Navigation List */}
      <nav
        aria-label="Danh mục lớp học"
        className="flex-1 space-y-0.5 overflow-y-auto ehub-scroll px-2.5 py-3"
      >
        <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#858585]">
          Danh mục
        </p>

        {items.map((item) => {
          const Icon = ICONS[item.icon] ?? FileText;
          const active = activeHref === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={isMobileDrawer ? onCloseMobile : undefined}
              className={cn(
                "flex items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-[13.5px] transition-colors",
                active
                  ? "bg-[#f0f7fc] font-medium text-[#2188db]"
                  : "text-[#475569] hover:bg-[#f8fafc] hover:text-[#1e293b]"
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-[#2188db]" : "text-[#64748b]"
                  )}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && item.badge > 0 ? (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none",
                    active
                      ? "bg-[#2188db] text-white"
                      : "bg-[#f1f5f9] text-[#475569]"
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Fixed Bottom Action */}
      <div className="shrink-0 border-t border-[#e2e4e8] bg-white p-2.5">
        {isStudent ? (
          <button
            type="button"
            onClick={() => setLeaveOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-[13px] font-medium text-[#64748b] transition-colors hover:bg-red-50 hover:text-[#f44336]"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Rời khỏi lớp</span>
          </button>
        ) : (
          <div className="space-y-0.5">
            <Link
              href={`/teacher/classes/${classSidebar.code}/settings`}
              onClick={isMobileDrawer ? onCloseMobile : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-[13px] transition-colors",
                pathname.endsWith("/settings")
                  ? "bg-[#f0f7fc] font-medium text-[#2188db]"
                  : "text-[#475569] hover:bg-[#f8fafc] hover:text-[#1e293b]"
              )}
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span>Cài đặt lớp</span>
            </Link>
            <Link
              href={classSidebar.backHref}
              onClick={isMobileDrawer ? onCloseMobile : undefined}
              className="flex items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-[13px] text-[#64748b] transition-colors hover:bg-[#f8fafc] hover:text-[#1e293b]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>Danh sách lớp</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Class Sidebar — strictly "expanded" (232px) or completely absent ("hidden") */}
      {visibility === "expanded" ? (
        <aside className="hidden h-full w-[232px] shrink-0 border-r border-[#e2e4e8] bg-white md:block">
          {renderSidebarBody(false)}
        </aside>
      ) : null}

      {/* Mobile Full Drawer (expanded with icons + full text, never icon-only) */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[260px] max-w-[85vw] border-r border-[#e2e4e8] bg-white shadow-lg">
            {renderSidebarBody(true)}
          </aside>
        </div>
      ) : null}

      {/* Student Leave Class Confirmation Dialog */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent className="max-w-md rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[16px] font-semibold text-[#1e293b]">
              Rời khỏi lớp học?
            </DialogTitle>
            <DialogDescription className="text-[13.5px] text-[#64748b]">
              Bạn sắp rời khỏi lớp{" "}
              <span className="font-semibold text-[#1e293b]">{classSidebar.name}</span>{" "}
              (Mã lớp: {classSidebar.code}). Bạn sẽ không còn thấy bài tập mới của lớp
              này trừ khi tham gia lại bằng mã lớp.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLeaveOpen(false)}
              className="rounded-[6px] border-[#e2e4e8]"
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleLeaveClass}
              disabled={leaving}
              className="rounded-[6px]"
            >
              {leaving ? "Đang xử lý..." : "Xác nhận rời lớp"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
