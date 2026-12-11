import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3, Eye, Send } from "lucide-react";
import { canManageExam, requireTeacherUser } from "@/lib/permissions/rbac";
import { loadTeacherClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import {
  QuestionEditorClient,
  type EditableQuestion,
} from "@/components/question/question-editor-client";

export default async function TeacherClassExamDetailPage({
  params,
}: {
  params: Promise<{ id: string; examId: string }>;
}) {
  const { id: classParam, examId } = await params;
  const user = await requireTeacherUser();
  const [{ meta }, canExam, supabase] = await Promise.all([
    loadTeacherClassMeta(user, classParam),
    canManageExam(user, examId),
    createSupabaseServerClient(),
  ]);
  if (!canExam) notFound();
  const classId = meta.id;
  const classCode = meta.code;
  const { data: exam } = await supabase
    .from("exams")
    .select("*")
    .eq("id", examId)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!exam) notFound();
  // Prevent cross-class exam confusion if exam belongs explicitly to another class
  if (exam.class_id && exam.class_id !== classId) notFound();

  let versionNumber = 1;
  let isVersionLocked = false;
  let initialQuestions: EditableQuestion[] = [];

  if (exam.current_version_id) {
    const { data: version } = await supabase
      .from("exam_versions")
      .select("id, version_number, is_locked")
      .eq("id", exam.current_version_id)
      .maybeSingle();

    if (version) {
      versionNumber = version.version_number;
      isVersionLocked = Boolean(version.is_locked);

      const { data: questions } = await supabase
        .from("questions")
        .select("*, question_options(*)")
        .eq("exam_version_id", version.id)
        .order("order_index");

      initialQuestions = (questions ?? []).map((q) => {
        const opts = Array.isArray(q.question_options)
          ? [...q.question_options].sort((a, b) => a.order_index - b.order_index)
          : [];
        return {
          localId: q.id,
          question_type: q.question_type,
          prompt_json: q.prompt_json,
          prompt_text: q.prompt_text,
          answer_key: (q.answer_key ?? {}) as Record<string, unknown>,
          explanation_json: q.explanation_json,
          points: Number(q.points ?? 1),
          difficulty: q.difficulty,
          tags: q.tags ?? [],
          metadata: (q.metadata ?? {}) as Record<string, unknown>,
          options: opts.map((o) => ({
            localId: o.id,
            label: o.label,
            content_json: o.content_json,
            content_text: o.content_text,
            match_target: o.match_target ?? "",
            is_correct: Boolean(o.is_correct),
          })),
        };
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/teacher/classes/${classCode}/exams`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại bài kiểm tra của lớp
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/teacher/exams/${exam.id}/preview`}>
              <Eye className="h-3.5 w-3.5" />
              Xem trước
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/teacher/exams/${exam.id}/statistics`}>
              <BarChart3 className="h-3.5 w-3.5" />
              Thống kê đề
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link
              href={`/teacher/classes/${classCode}/assignments/create?examId=${exam.id}&kind=exam`}
            >
              <Send className="h-3.5 w-3.5" />
              Giao cho lớp này
            </Link>
          </Button>
        </div>
      </div>

      <QuestionEditorClient
        examId={exam.id}
        initialTitle={exam.title}
        initialDescription={exam.description ?? ""}
        initialInstructions={exam.instructions ?? ""}
        initialDuration={exam.default_duration_minutes}
        initialStatus={exam.status}
        versionNumber={versionNumber}
        isVersionLocked={isVersionLocked}
        initialQuestions={initialQuestions}
      />
    </div>
  );
}
