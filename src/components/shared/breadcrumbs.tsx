"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";

const SEGMENT_LABELS: Record<string, string> = {
  teacher: "Giáo viên",
  student: "Học sinh",
  classes: "Lớp học",
  students: "Học sinh",
  "question-bank": "Ngân hàng câu hỏi",
  exams: "Đề thi",
  create: "Tạo mới",
  edit: "Chỉnh sửa",
  preview: "Xem trước",
  import: "Tách từ file",
  manual: "Tạo thủ công",
  document: "File gốc",
  review: "Đáp án",
  extensions: "Mở rộng",
  "document-review": "Xem lại tài liệu",
  publish: "Thông tin bài tập",
  statistics: "Thống kê",
  assignments: "Bài tập",
  monitor: "Theo dõi",
  grading: "Chấm bài",
  results: "Kết quả",
  history: "Lịch sử làm bài",
  progress: "Tiến độ học tập",
  calendar: "Lịch",
  notifications: "Thông báo",
  announcements: "Thông báo",
  materials: "Tài liệu",
  members: "Thành viên",
  grades: "Điểm số",
  settings: "Cài đặt",
  profile: "Hồ sơ",
  help: "Trợ giúp",
};

function formatSegment(seg: string, prevSeg?: string, classLabel?: string): string {
  if (SEGMENT_LABELS[seg]) return SEGMENT_LABELS[seg];
  if (prevSeg === "classes" && classLabel) {
    return classLabel;
  }
  // UUID or dynamic ID -> shorten cleanly
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(seg)) {
    return "Chi tiết";
  }
  return seg
    .split("-")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
}

export function Breadcrumbs({ classLabel }: { classLabel?: string }) {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length <= 1) {
    return null;
  }

  const rootHref = segments[0] === "teacher" ? "/teacher" : segments[0] === "student" ? "/student" : "/";

  return (
    <nav aria-label="Đường dẫn" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Link href={rootHref} className="inline-flex items-center gap-1 hover:text-foreground transition-colors">
        <Home className="h-3.5 w-3.5" />
      </Link>
      {segments.map((seg, idx) => {
        const href = "/" + segments.slice(0, idx + 1).join("/");
        const isLast = idx === segments.length - 1;
        const label = formatSegment(seg, segments[idx - 1], classLabel);
        return (
          <span key={href} className="inline-flex items-center gap-1.5">
            <ChevronRight className="h-3 w-3 opacity-60" />
            {isLast || segments[idx - 1] === "create" || href === "/teacher/results" ? (
              <span className="font-medium text-foreground">{label}</span>
            ) : (
              <Link href={href} className="hover:text-foreground transition-colors">
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
