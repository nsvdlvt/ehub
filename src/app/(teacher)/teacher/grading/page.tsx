import Link from "next/link";
import { CheckSquare } from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { formatDateTime, formatScore } from "@/lib/utils/cn";

interface GradingQueueRow {
  id: string;
  studentName: string;
  studentEmail: string;
  assignmentTitle: string;
  attemptNumber: number;
  status: string;
  scoreLabel: string;
  submittedAt: string | null;
}

export default async function TeacherGradingQueuePage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();

  const { data: teacherAssignments } = await supabase
    .from("assignments")
    .select("id, title, assignment_mode, exam_version_id")
    .eq("school_id", user.schoolId!)
    .eq("teacher_id", user.id);

  const versions=(teacherAssignments??[]).map(a=>a.exam_version_id).filter(Boolean);
  const {data:manual}=versions.length?await supabase.from("questions").select("exam_version_id").in("exam_version_id",versions).in("question_type",["essay","file_upload","short_answer"]):{data:[]};
  const assignmentIds=(teacherAssignments??[]).filter(a=>a.assignment_mode==="original_document"||a.assignment_mode==="mixed"||manual?.some(q=>q.exam_version_id===a.exam_version_id)).map(a=>a.id);

  let rows: GradingQueueRow[] = [];
  if (assignmentIds.length > 0) {
    const { data: attempts } = await supabase
      .from("exam_attempts")
      .select(
        "id, attempt_number, status, total_score, max_score, submitted_at, assignment:assignments(title), student:profiles!exam_attempts_student_id_fkey(full_name, email)"
      )
      .eq("school_id", user.schoolId!)
      .in("assignment_id", assignmentIds)
      .in("status", ["submitted", "auto_submitted", "graded"])
      .order("submitted_at", { ascending: false });

    rows = (attempts ?? []).map((att) => {
      const stu = Array.isArray(att.student) ? att.student[0] : att.student;
      const aObj = Array.isArray(att.assignment) ? att.assignment[0] : att.assignment;
      return {
        id: att.id,
        studentName: stu?.full_name || "Học sinh",
        studentEmail: stu?.email || "",
        assignmentTitle: aObj?.title || "Bài giao",
        attemptNumber: att.attempt_number,
        status: att.status,
        scoreLabel: formatScore(Number(att.total_score), Number(att.max_score)),
        submittedAt: att.submitted_at,
      };
    });
  }

  const columns: DataTableColumn<GradingQueueRow>[] = [
    {
      key: "student",
      header: "Học sinh",
      render: (r) => (
        <div>
          <p className="font-medium">{r.studentName}</p>
          <p className="text-xs text-muted-foreground">{r.studentEmail}</p>
        </div>
      ),
    },
    {
      key: "assignment",
      header: "Bài giao",
      render: (r) => (
        <div>
          <p className="font-medium">{r.assignmentTitle}</p>
          <p className="text-xs text-muted-foreground">Lần làm #{r.attemptNumber}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (r) => (
        <Badge
          variant={r.status === "graded" ? "success" : "warning"}
        >
          {r.status === "graded" ? "Đã chấm" : "Cần chấm"}
        </Badge>
      ),
    },
    {
      key: "score",
      header: "Điểm",
      render: (r) => <span className="font-semibold">{r.scoreLabel}</span>,
    },
    {
      key: "submitted",
      header: "Thời gian nộp",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatDateTime(r.submittedAt)}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      className: "text-right",
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/teacher/grading/${r.id}`}>
            {r.status === "graded" ? "Điều chỉnh điểm" : "Chấm bài"}
          </Link>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Danh sách chấm bài</h1>
        <p className="text-sm text-muted-foreground">
          Xem lại các câu trắc nghiệm đã chấm tự động, chấm câu tự luận và ghi nhận điều chỉnh điểm.
        </p>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.id}
        emptyState={
          <EmptyState
            icon={CheckSquare}
            title="Chưa có bài nộp nào cần chấm"
            description="Bài nộp của học sinh cho các bài giao của bạn sẽ tự động hiển thị tại đây."
          />
        }
      />
    </div>
  );
}
