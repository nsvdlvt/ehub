import { redirect } from "next/navigation";
import { loadClassAssignmentCreateContext } from "@/lib/classes/assignment-create-context";
import {
  createEmptyDraft,
  loadDraftForClass,
  replaceDraftQuestionsAndReadingGroups,
} from "@/lib/classes/draft-persistence";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CreateManualClient } from "@/components/teacher/create-manual-client";
import type { DifficultyLevel, QuestionType, RichTextDoc } from "@/types/database";

export default async function TeacherClassManualAssignmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ draftId?: string; examId?: string }>;
}) {
  const { id: classParam } = await params;
  const { draftId, examId } = await searchParams;
  const { user, meta, exams } = await loadClassAssignmentCreateContext(classParam);

  // If entering with an examId and no draftId yet, materialize a persisted draft cleanly
  if (examId && !draftId) {
    const supabase = await createSupabaseServerClient();
    const { data: exam } = await supabase
      .from("exams")
      .select("id, title, description, instructions, current_version_id")
      .eq("id", examId)
      .eq("school_id", user.schoolId!)
      .maybeSingle();

    if (exam) {
      const created = await createEmptyDraft({
        user,
        classId: meta.id,
        creationMode: "interactive_manual",
        title: exam.title,
        description: exam.description ?? null,
        instructions: exam.instructions ?? null,
      });

      if ("id" in created) {
        if (exam.current_version_id) {
          const [{ data: rgRows }, { data: qRows }] = await Promise.all([
            supabase
              .from("reading_groups")
              .select("*")
              .eq("exam_version_id", exam.current_version_id)
              .order("order_index", { ascending: true }),
            supabase
              .from("questions")
              .select("*, question_options(*)")
              .eq("exam_version_id", exam.current_version_id)
              .order("order_index", { ascending: true }),
          ]);

          if (qRows && qRows.length > 0) {
            await replaceDraftQuestionsAndReadingGroups({
              schoolId: user.schoolId!,
              draftId: created.id,
              readingGroups: (rgRows ?? []).map((rg, idx) => ({
                id: rg.id,
                title: rg.title,
                instructions: rg.instructions,
                passageType: rg.passage_type,
                passageContent: rg.passage_content,
                passageText: rg.passage_text,
                passageMedia: rg.passage_media,
                orderIndex: idx,
                sourcePage: rg.source_page,
              })),
              questions: qRows.map((q, idx) => {
                const opts = Array.isArray(q.question_options)
                  ? (q.question_options as Array<{
                      label: string;
                      content_json: RichTextDoc;
                      content_text: string;
                      match_target: string | null;
                      is_correct: boolean;
                      order_index: number;
                    }>).sort((a, b) => a.order_index - b.order_index)
                  : [];
                return {
                  readingGroupId: q.reading_group_id ?? null,
                  questionType: q.question_type as QuestionType,
                  orderIndex: idx,
                  promptJson: (q.prompt_json as RichTextDoc) ?? { type: "doc", content: [] },
                  promptText: q.prompt_text ?? "",
                  points: Number(q.points ?? 1),
                  difficulty: (q.difficulty as DifficultyLevel) ?? "medium",
                  options: opts.map((o) => ({
                    label: o.label,
                    contentJson: o.content_json,
                    contentText: o.content_text,
                    matchTarget: o.match_target,
                    isCorrect: Boolean(o.is_correct),
                  })),
                  answerKey: (q.answer_key as Record<string, unknown>) ?? {},
                  explanationJson: (q.explanation_json as RichTextDoc | null) ?? null,
                };
              }),
            });
          }
        }
        redirect(
          `/teacher/classes/${meta.code}/assignments/create/manual?draftId=${created.id}`
        );
      }
    }
  }

  const initialDraft = draftId
    ? await loadDraftForClass(user, meta.id, draftId)
    : null;

  return (
    <CreateManualClient
      classCode={meta.code}
      className={meta.name}
      initialDraft={initialDraft}
      availableExams={exams}
    />
  );
}
