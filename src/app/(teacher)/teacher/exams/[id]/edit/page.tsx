import { notFound } from "next/navigation";
import { canManageExam, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  QuestionEditorClient,
  type EditableQuestion,
} from "@/components/question/question-editor-client";

export default async function TeacherExamEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireTeacherUser();
  if (!(await canManageExam(user, id))) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: exam } = await supabase
    .from("exams")
    .select("*")
    .eq("id", id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!exam) notFound();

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
  );
}
