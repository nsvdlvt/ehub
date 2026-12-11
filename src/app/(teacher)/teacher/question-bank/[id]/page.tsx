import { notFound } from "next/navigation";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { QuestionBankDetailClient } from "@/components/teacher/question-bank-detail-client";

export default async function TeacherQuestionBankDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();

  const { data: item } = await supabase
    .from("question_bank_items")
    .select(
      "*, subject:subjects(name), grade:grades(name), folder:question_folders(name)"
    )
    .eq("id", id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!item) notFound();

  const { data: revisions } = await supabase
    .from("question_bank_revisions")
    .select(
      "id, revision_number, change_summary, created_at, editor:profiles(full_name)"
    )
    .eq("question_bank_item_id", id)
    .order("revision_number", { ascending: false });

  const subj = Array.isArray(item.subject) ? item.subject[0] : item.subject;
  const gr = Array.isArray(item.grade) ? item.grade[0] : item.grade;
  const fld = Array.isArray(item.folder) ? item.folder[0] : item.folder;

  return (
    <QuestionBankDetailClient
      item={item}
      subjectName={subj?.name ?? null}
      gradeName={gr?.name ?? null}
      folderName={fld?.name ?? null}
      revisions={(revisions ?? []).map((r) => {
        const ed = Array.isArray(r.editor) ? r.editor[0] : r.editor;
        return {
          id: r.id,
          revision_number: r.revision_number,
          change_summary: r.change_summary,
          created_at: r.created_at,
          editor_name: ed?.full_name ?? null,
        };
      })}
    />
  );
}
