import { describe, expect, it } from "vitest";
import { isExamFocusRoute, sidebarMode, type SidebarVisibility } from "../lib/navigation/mode";
import {
  activeNavigation,
  buildGlobalHeaderNav,
  buildStudentClassNavItems,
  buildTeacherClassNavItems,
  isGlobalHeaderNavActive,
  permittedItems,
  STUDENT_NAV_ITEMS,
  TEACHER_NAV_ITEMS,
  type NavPermission,
} from "../lib/navigation/nav-items";

const ALL_PERMISSIONS = new Set<NavPermission>([
  "manageClass",
  "manageAssignments",
]);

describe("Navigation architecture (two-state expanded|hidden & route mapping)", () => {
  it("never returns an icon-only or compact sidebar mode anywhere", () => {
    const routes = [
      "/",
      "/login",
      "/teacher",
      "/teacher/classes",
      "/teacher/calendar",
      "/teacher/classes/ABC12",
      "/teacher/classes/ABC12/announcements",
      "/teacher/classes/ABC12/calendar",
      "/teacher/classes/ABC12/students",
      "/teacher/classes/ABC12/study-groups",
      "/teacher/classes/ABC12/assignments",
      "/teacher/classes/ABC12/lessons",
      "/teacher/classes/ABC12/materials",
      "/teacher/classes/ABC12/assignments/create",
      "/teacher/classes/ABC12/assignments/create/import",
      "/teacher/classes/ABC12/assignments/create/manual",
      "/teacher/classes/ABC12/assignments/create/document",
      "/teacher/classes/ABC12/assignments/create/draft-1/review",
      "/teacher/classes/ABC12/assignments/create/draft-1/document-review",
      "/teacher/classes/ABC12/assignments/a-1",
      "/student",
      "/student/classes",
      "/student/calendar",
      "/student/classes/ABC12",
      "/student/classes/ABC12/calendar",
      "/student/classes/ABC12/members",
      "/student/classes/ABC12/study-groups",
      "/student/classes/ABC12/assignments",
      "/student/classes/ABC12/lessons",
      "/student/classes/ABC12/materials",
      "/student/exam/attempt-1",
      "/student/results/attempt-1",
    ];

    for (const route of routes) {
      const mode: SidebarVisibility = sidebarMode(route);
      expect(["expanded", "hidden"]).toContain(mode);
      expect(mode).not.toBe("compact");
    }
  });

  it("maps global navigation, class sidebar, focus workspaces, exam, and result routes per Spec Section 7", () => {
    // Global navigation routes (header only, no sidebar)
    expect(sidebarMode("/teacher")).toBe("hidden");
    expect(sidebarMode("/teacher/classes")).toBe("hidden");
    expect(sidebarMode("/teacher/calendar")).toBe("hidden");
    expect(sidebarMode("/student")).toBe("hidden");
    expect(sidebarMode("/student/classes")).toBe("hidden");
    expect(sidebarMode("/student/calendar")).toBe("hidden");

    // Class Sidebar routes
    expect(sidebarMode("/teacher/classes/X")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/announcements")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/calendar")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/students")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/study-groups")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/assignments")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/lessons")).toBe("expanded");
    expect(sidebarMode("/teacher/classes/X/materials")).toBe("expanded");

    expect(sidebarMode("/student/classes/X")).toBe("expanded");
    expect(sidebarMode("/student/classes/X/calendar")).toBe("expanded");
    expect(sidebarMode("/student/classes/X/members")).toBe("expanded");
    expect(sidebarMode("/student/classes/X/study-groups")).toBe("expanded");
    expect(sidebarMode("/student/classes/X/assignments")).toBe("expanded");
    expect(sidebarMode("/student/classes/X/lessons")).toBe("expanded");
    expect(sidebarMode("/student/classes/X/materials")).toBe("expanded");

    // Focus Workspaces (hidden sidebar)
    expect(sidebarMode("/teacher/classes/X/assignments/create")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments/create/import")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments/create/manual")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments/create/document")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments/create/D1/review")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments/create/D1/document-review")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments/A1")).toBe("hidden");
    expect(sidebarMode("/teacher/classes/X/assignments", true)).toBe("hidden");

    // Exam & Result workspaces
    expect(sidebarMode("/student/exam/ATT1")).toBe("hidden");
    expect(sidebarMode("/student/results/ATT1")).toBe("hidden");
    expect(isExamFocusRoute("/student/exam/ATT1")).toBe(true);
    expect(isExamFocusRoute("/student/results/ATT1")).toBe(false);
  });

  it("builds exact 7 Class Sidebar categories and unified Global Header tabs", () => {
    const teacherItems = buildTeacherClassNavItems("CS101");
    expect(teacherItems.map((i) => i.label)).toEqual([
      "Bảng tin",
      "Lịch học",
      "Thành viên",
      "Nhóm học tập",
      "Bài tập",
      "Bài giảng",
      "Tài liệu",
    ]);

    const studentItems = buildStudentClassNavItems("CS101");
    expect(studentItems.map((i) => i.label)).toEqual([
      "Bảng tin",
      "Lịch học",
      "Thành viên",
      "Nhóm học tập",
      "Bài tập",
      "Bài giảng",
      "Tài liệu",
    ]);

    const teacherHeader = buildGlobalHeaderNav("teacher");
    expect(teacherHeader.map((i) => i.label)).toEqual(["Tổng quan", "Lớp học", "Lịch học"]);
    expect(isGlobalHeaderNavActive(teacherHeader[0]!, "/teacher")).toBe(true);
    expect(isGlobalHeaderNavActive(teacherHeader[1]!, "/teacher/classes/CS101/assignments")).toBe(true);
    expect(isGlobalHeaderNavActive(teacherHeader[2]!, "/teacher/calendar")).toBe(true);

    expect(activeNavigation(teacherItems, "/teacher/classes/CS101/assignments")).toBe(
      "/teacher/classes/CS101/assignments"
    );
    expect(activeNavigation(studentItems, "/student/classes/CS101")).toBe(
      "/student/classes/CS101"
    );
    expect(permittedItems(TEACHER_NAV_ITEMS, "teacher", ALL_PERMISSIONS).length).toBe(3);
    expect(permittedItems(STUDENT_NAV_ITEMS, "student", ALL_PERMISSIONS).length).toBe(3);
  });
});
