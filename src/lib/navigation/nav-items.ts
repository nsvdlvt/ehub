export type NavIconKey =
  | "dashboard"
  | "classes"
  | "assignments"
  | "exams"
  | "questionBank"
  | "grading"
  | "calendar"
  | "analytics"
  | "settings"
  | "announcements"
  | "materials"
  | "lessons"
  | "studyGroups"
  | "students"
  | "history";

export type NavPermission = "manageClass" | "manageAssignments";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconKey;
  exact?: boolean;
  matchPrefixes?: string[];
  badge?: number;
  requiredPermission?: NavPermission;
  roles: Array<"teacher" | "student">;
}

export interface ClassSidebarContext {
  classId: string;
  name: string;
  code: string;
  subjectLabel?: string;
  schoolYearLabel?: string;
  teacherName?: string | null;
  teacherAvatarUrl?: string | null;
  backHref: string;
}

export interface GlobalHeaderNavItem {
  label: string;
  href: string;
  key: "overview" | "classes" | "calendar";
  matchPrefixes?: string[];
  exact?: boolean;
}

export function buildGlobalHeaderNav(role: "teacher" | "student"): GlobalHeaderNavItem[] {
  if (role === "teacher") {
    return [
      {
        key: "overview",
        label: "Tổng quan",
        href: "/teacher",
        exact: true,
        matchPrefixes: ["/teacher/statistics"],
      },
      {
        key: "classes",
        label: "Lớp học",
        href: "/teacher/classes",
        matchPrefixes: [
          "/teacher/classes",
          "/teacher/assignments",
          "/teacher/exams",
          "/teacher/grading",
          "/teacher/question-bank",
        ],
      },
      {
        key: "calendar",
        label: "Lịch học",
        href: "/teacher/calendar",
        matchPrefixes: ["/teacher/calendar"],
      },
    ];
  }

  return [
    {
      key: "overview",
      label: "Tổng quan",
      href: "/student",
      exact: true,
      matchPrefixes: ["/student/progress"],
    },
    {
      key: "classes",
      label: "Lớp học",
      href: "/student/classes",
      matchPrefixes: [
        "/student/classes",
        "/student/assignments",
        "/student/results",
        "/student/history",
      ],
    },
    {
      key: "calendar",
      label: "Lịch học",
      href: "/student/calendar",
      matchPrefixes: ["/student/calendar"],
    },
  ];
}

export function isGlobalHeaderNavActive(item: GlobalHeaderNavItem, pathname: string): boolean {
  if (item.exact && pathname === item.href) return true;
  if (item.matchPrefixes?.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return true;
  }
  return pathname === item.href;
}

export const TEACHER_NAV_ITEMS: NavItem[] = [
  {
    label: "Tổng quan",
    href: "/teacher",
    icon: "dashboard",
    exact: true,
    roles: ["teacher"],
  },
  {
    label: "Lớp học",
    href: "/teacher/classes",
    icon: "classes",
    roles: ["teacher"],
  },
  {
    label: "Lịch học",
    href: "/teacher/calendar",
    icon: "calendar",
    roles: ["teacher"],
  },
];

export const STUDENT_NAV_ITEMS: NavItem[] = [
  {
    label: "Tổng quan",
    href: "/student",
    icon: "dashboard",
    exact: true,
    roles: ["student"],
  },
  {
    label: "Lớp học",
    href: "/student/classes",
    icon: "classes",
    roles: ["student"],
  },
  {
    label: "Lịch học",
    href: "/student/calendar",
    icon: "calendar",
    roles: ["student"],
  },
];

/**
 * Class Sidebar Navigation (Spec Section 8) — exact 7 categories:
 * Bảng tin | Lịch học | Thành viên | Nhóm học tập | Bài tập | Bài giảng | Tài liệu
 */
export function buildTeacherClassNavItems(
  classId: string,
  badges?: { pendingAssignments?: number; announcements?: number }
): NavItem[] {
  const base = `/teacher/classes/${classId}`;
  return [
    {
      label: "Bảng tin",
      href: base,
      icon: "announcements",
      exact: true,
      matchPrefixes: [`${base}/announcements`],
      badge: badges?.announcements,
      requiredPermission: "manageClass",
      roles: ["teacher"],
    },
    {
      label: "Lịch học",
      href: `${base}/calendar`,
      icon: "calendar",
      matchPrefixes: [`${base}/calendar`],
      requiredPermission: "manageClass",
      roles: ["teacher"],
    },
    {
      label: "Thành viên",
      href: `${base}/students`,
      icon: "students",
      matchPrefixes: [`${base}/students`],
      requiredPermission: "manageClass",
      roles: ["teacher"],
    },
    {
      label: "Nhóm học tập",
      href: `${base}/study-groups`,
      icon: "studyGroups",
      matchPrefixes: [`${base}/study-groups`],
      requiredPermission: "manageClass",
      roles: ["teacher"],
    },
    {
      label: "Bài tập",
      href: `${base}/assignments`,
      icon: "assignments",
      matchPrefixes: [`${base}/assignments`, `${base}/exams`],
      badge: badges?.pendingAssignments,
      requiredPermission: "manageAssignments",
      roles: ["teacher"],
    },
    {
      label: "Bài giảng",
      href: `${base}/lessons`,
      icon: "lessons",
      matchPrefixes: [`${base}/lessons`],
      requiredPermission: "manageClass",
      roles: ["teacher"],
    },
    {
      label: "Tài liệu",
      href: `${base}/materials`,
      icon: "materials",
      matchPrefixes: [`${base}/materials`],
      requiredPermission: "manageClass",
      roles: ["teacher"],
    },
  ];
}

export function buildStudentClassNavItems(
  classId: string,
  badges?: { incompleteAssignments?: number; unreadAnnouncements?: number }
): NavItem[] {
  const base = `/student/classes/${classId}`;
  return [
    {
      label: "Bảng tin",
      href: base,
      icon: "announcements",
      exact: true,
      matchPrefixes: [`${base}/announcements`],
      badge: badges?.unreadAnnouncements,
      roles: ["student"],
    },
    {
      label: "Lịch học",
      href: `${base}/calendar`,
      icon: "calendar",
      matchPrefixes: [`${base}/calendar`],
      roles: ["student"],
    },
    {
      label: "Thành viên",
      href: `${base}/members`,
      icon: "students",
      matchPrefixes: [`${base}/members`],
      roles: ["student"],
    },
    {
      label: "Nhóm học tập",
      href: `${base}/study-groups`,
      icon: "studyGroups",
      matchPrefixes: [`${base}/study-groups`],
      roles: ["student"],
    },
    {
      label: "Bài tập",
      href: `${base}/assignments`,
      icon: "assignments",
      matchPrefixes: [`${base}/assignments`, `${base}/exams`, `${base}/grades`],
      badge: badges?.incompleteAssignments,
      roles: ["student"],
    },
    {
      label: "Bài giảng",
      href: `${base}/lessons`,
      icon: "lessons",
      matchPrefixes: [`${base}/lessons`],
      roles: ["student"],
    },
    {
      label: "Tài liệu",
      href: `${base}/materials`,
      icon: "materials",
      matchPrefixes: [`${base}/materials`],
      roles: ["student"],
    },
  ];
}

export function permittedItems(
  items: NavItem[],
  role: "teacher" | "student",
  permissions: Set<NavPermission>
): NavItem[] {
  return items.filter(
    (item) =>
      item.roles.includes(role) &&
      (!item.requiredPermission || permissions.has(item.requiredPermission))
  );
}

export function activeNavigation(
  items: NavItem[],
  pathname: string,
  context?: ClassSidebarContext
): string | null {
  const sorted = [...items].sort((a, b) => b.href.length - a.href.length);

  for (const item of sorted) {
    if (item.exact) {
      if (pathname === item.href) return item.href;
      if (item.matchPrefixes?.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
        return item.href;
      }
      continue;
    }

    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      return item.href;
    }
    if (item.matchPrefixes?.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      return item.href;
    }
  }

  if (context && (pathname === context.backHref || pathname.startsWith(`${context.backHref}/${context.classId}`))) {
    return items[0]?.href ?? null;
  }

  return null;
}
