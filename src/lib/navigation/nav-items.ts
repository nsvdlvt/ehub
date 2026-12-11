export type NavIconKey =
  | "dashboard"
  | "classes"
  | "question-bank"
  | "exams"
  | "assignments"
  | "grading"
  | "statistics"
  | "calendar"
  | "notifications"
  | "announcements"
  | "materials"
  | "settings"
  | "results"
  | "history"
  | "progress";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconKey;
  exact?: boolean;
  showUnreadBadge?: boolean;
  badgeCount?: number;
}

export interface ClassSidebarContext {
  classId: string;
  name: string;
  code: string;
  subjectLabel: string;
  schoolYearLabel: string;
  backHref: string;
}

export const TEACHER_NAV_ITEMS: NavItem[] = [
  { label: "Tổng quan", href: "/teacher", icon: "dashboard", exact: true },
  { label: "Lớp học", href: "/teacher/classes", icon: "classes" },
  { label: "Ngân hàng câu hỏi", href: "/teacher/question-bank", icon: "question-bank" },
  { label: "Đề thi", href: "/teacher/exams", icon: "exams" },
  {
    label: "Thông báo",
    href: "/notifications",
    icon: "notifications",
    showUnreadBadge: true,
  },
  { label: "Cài đặt", href: "/teacher/settings", icon: "settings" },
];

export const STUDENT_NAV_ITEMS: NavItem[] = [
  { label: "Tổng quan", href: "/student", icon: "dashboard", exact: true },
  { label: "Lớp học", href: "/student/classes", icon: "classes" },
  { label: "Kết quả học tập", href: "/student/results", icon: "results" },
  {
    label: "Thông báo",
    href: "/student/notifications",
    icon: "notifications",
    showUnreadBadge: true,
  },
  { label: "Cài đặt", href: "/student/settings", icon: "settings" },
];

export function buildTeacherClassNavItems(
  classId: string,
  badges?: { pendingAssignments?: number; announcements?: number }
): NavItem[] {
  const base = `/teacher/classes/${classId}`;
  return [
    { label: "Tổng quan", href: base, icon: "dashboard", exact: true },
    { label: "Học sinh", href: `${base}/students`, icon: "classes" },
    {
      label: "Bài tập",
      href: `${base}/assignments`,
      icon: "assignments",
      badgeCount: badges?.pendingAssignments,
    },
    { label: "Tài liệu", href: `${base}/materials`, icon: "materials" },
    {
      label: "Thông báo",
      href: `${base}/announcements`,
      icon: "announcements",
      badgeCount: badges?.announcements,
    },
    { label: "Thống kê", href: `${base}/statistics`, icon: "statistics" },
    { label: "Cài đặt lớp", href: `${base}/settings`, icon: "settings" },
  ];
}

export function buildStudentClassNavItems(
  classId: string,
  badges?: {
    incompleteAssignments?: number;
    unreadAnnouncements?: number;
  }
): NavItem[] {
  const base = `/student/classes/${classId}`;
  return [
    { label: "Tổng quan", href: base, icon: "dashboard", exact: true },
    {
      label: "Bài tập",
      href: `${base}/assignments`,
      icon: "assignments",
      badgeCount: badges?.incompleteAssignments,
    },
    { label: "Tài liệu", href: `${base}/materials`, icon: "materials" },
    {
      label: "Thông báo",
      href: `${base}/announcements`,
      icon: "announcements",
      badgeCount: badges?.unreadAnnouncements,
    },
    { label: "Thành viên", href: `${base}/members`, icon: "classes" },
    { label: "Điểm số", href: `${base}/grades`, icon: "results" },
  ];
}
