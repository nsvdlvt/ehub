export type SidebarVisibility = "expanded" | "hidden";

const CLASS_SIDEBAR_SUBROUTES = new Set([
  "",
  "announcements",
  "calendar",
  "students",
  "members",
  "study-groups",
  "assignments",
  "lessons",
  "materials",
  "exams",
  "grades",
  "settings",
  "statistics",
]);

/**
 * Route-based Class Sidebar visibility per Navigation Architecture (Sections 5 & 7).
 * Strictly two states: "expanded" (Class Sidebar routes) or "hidden" (width 0, removed from layout).
 * Icon-only / mini / compact rails are strictly prohibited.
 */
export function sidebarMode(path: string, preview = false): SidebarVisibility {
  if (preview) return "hidden";

  // Match /teacher/classes/[id]/... or /student/classes/[id]/...
  const classMatch = path.match(/^\/(?:teacher|student)\/classes\/([^/]+)(?:\/(.*))?$/);
  if (!classMatch) return "hidden";

  const rest = classMatch[2] ?? "";
  if (!rest) return "expanded";

  const segments = rest.split("/").filter(Boolean);
  const firstSegment = segments[0] ?? "";

  // Teacher assignment creation, review, detail, edit, and monitoring are Focus Workspaces (hidden sidebar)
  if (firstSegment === "assignments" && segments.length > 1) {
    // Allow student direct assignment info view only if needed, keep teacher detail & create* hidden
    if (path.startsWith("/teacher/")) {
      return "hidden";
    }
    return "hidden";
  }

  // Student member profile subpages stay expanded; nested exams view is focus workspace
  if (firstSegment === "exams" && segments.length > 1) {
    return "hidden";
  }

  if (CLASS_SIDEBAR_SUBROUTES.has(firstSegment)) {
    return "expanded";
  }

  return "hidden";
}

/**
 * Whether a route is an active distraction-free Exam / Preview screen where Global Header is omitted.
 */
export function isExamFocusRoute(path: string, preview = false): boolean {
  if (preview) return true;
  return (
    /^\/student\/exam\/[^/]+$/.test(path) ||
    /^\/teacher\/exams\/[^/]+\/preview$/.test(path)
  );
}
