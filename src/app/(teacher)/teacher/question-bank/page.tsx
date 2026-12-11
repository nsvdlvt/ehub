import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  QuestionBankClient,
  type QuestionBankRow,
} from "@/components/teacher/question-bank-client";

export default async function TeacherQuestionBankPage() {
  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();
  const schoolId = user.schoolId!;

  const [
    { data: itemsRows },
    { data: folders },
    { data: subjects },
    { data: grades },
    { data: exams },
  ] = await Promise.all([
    supabase
      .from("question_bank_items")
      .select(
        "*, subject:subjects(name), grade:grades(name), folder:question_folders(name)"
      )
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("question_folders")
      .select("*")
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .order("name"),
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("grades")
      .select("id, name")
      .eq("school_id", schoolId)
      .order("level_order"),
    supabase
      .from("exams")
      .select("id, title, status")
      .eq("school_id", schoolId)
      .eq("owner_id", user.id)
      .eq("is_archived", false)
      .order("updated_at", { ascending: false }),
  ]);

  const items: QuestionBankRow[] = (itemsRows ?? []).map((row) => {
    const subj = Array.isArray(row.subject) ? row.subject[0] : row.subject;
    const gr = Array.isArray(row.grade) ? row.grade[0] : row.grade;
    const fld = Array.isArray(row.folder) ? row.folder[0] : row.folder;
    return {
      ...row,
      subject_name: subj?.name ?? null,
      grade_name: gr?.name ?? null,
      folder_name: fld?.name ?? null,
    };
  });

  return (
    <QuestionBankClient
      initialItems={items}
      initialFolders={folders ?? []}
      subjects={subjects ?? []}
      grades={grades ?? []}
      exams={exams ?? []}
    />
  );
}
