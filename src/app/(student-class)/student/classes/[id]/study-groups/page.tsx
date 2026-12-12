import { UsersRound, CheckCircle2 } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StudentClassStudyGroupsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: classParam } = await params;
  const user = await requireStudentUser();
  const [{ meta }, supabase] = await Promise.all([
    loadStudentClassMeta(user, classParam),
    createSupabaseServerClient(),
  ]);
  const classId = meta.id;
  const schoolId = user.schoolId!;

  const [{ data: groups }, { data: myMemberships }] = await Promise.all([
    supabase
      .from("class_study_groups")
      .select("id, name, created_at")
      .eq("class_id", classId)
      .eq("school_id", schoolId)
      .order("name"),
    supabase
      .from("class_study_group_members")
      .select("group_id")
      .eq("student_id", user.id),
  ]);

  const myGroupIds = new Set((myMemberships ?? []).map((m) => m.group_id));

  return (
    <div className="space-y-4">
      <div className="border-b border-[#e2e4e8] pb-3">
        <h1 className="text-[18px] font-semibold text-[#1e293b]">
          Nhóm học tập — {meta.name}
        </h1>
        <p className="text-[13px] text-[#858585]">
          Các nhóm học tập trong lớp {meta.code} và trạng thái tham gia của bạn.
        </p>
      </div>

      {!groups || groups.length === 0 ? (
        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-10 text-center">
          <UsersRound className="mx-auto h-8 w-8 text-[#858585]" />
          <p className="mt-2 text-[14px] font-medium text-[#1e293b]">
            Lớp chưa có nhóm học tập
          </p>
          <p className="mt-1 text-[13px] text-[#858585]">
            Giáo viên chưa phân nhóm học tập trong lớp này.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => {
            const joined = myGroupIds.has(g.id);
            return (
              <div
                key={g.id}
                className="flex items-center justify-between rounded-[6px] border border-[#e2e4e8] bg-white p-4"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#f0f7fc] text-[#2188db]">
                    <UsersRound className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-[#1e293b]">
                      {g.name}
                    </p>
                    <p className="text-[12px] text-[#858585]">
                      {joined ? "Bạn thuộc nhóm này" : "Nhóm khác trong lớp"}
                    </p>
                  </div>
                </div>
                {joined ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#e3f1fc] px-2 py-0.5 text-[11.5px] font-medium text-[#2188db]">
                    <CheckCircle2 className="h-3 w-3" />
                    Thành viên
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
