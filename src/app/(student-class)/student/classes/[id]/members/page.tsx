import { Users } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getInitials } from "@/lib/utils/cn";

export default async function StudentClassMembersPage({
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

  const { data: directory } = await supabase.rpc("get_class_members_directory", {
    p_class_id: classId,
  });

  const dir = (directory ?? { teachers: [], students: [] }) as {
    teachers: Array<{
      id: string;
      full_name: string;
      is_homeroom: boolean;
      subject_name: string | null;
    }>;
    students: Array<{
      id: string;
      full_name: string;
      roll_number: string | null;
    }>;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Thành viên lớp {meta.name}</h1>
        <p className="text-sm text-muted-foreground">
          Giáo viên giảng dạy và danh sách học sinh đang tham gia lớp.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Giáo viên phụ trách ({dir.teachers.length})</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dir.teachers.map((t) => (
            <div
              key={t.id}
              className="flex items-center gap-3 rounded-xl border border-border p-3"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-xs font-bold text-primary-foreground">
                {getInitials(t.full_name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{t.full_name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {t.subject_name ?? "Giáo viên"}
                  {t.is_homeroom ? " • Chủ nhiệm" : ""}
                </p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            Danh sách học sinh ({dir.students.length})
          </CardTitle>
          <CardDescription>Các bạn học đang tham gia cùng lớp {meta.name}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {dir.students.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-xl border border-border p-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-semibold">
                  {getInitials(s.full_name)}
                </div>
                <span className="truncate text-sm font-medium">
                  {s.full_name}
                  {s.id === user.id ? " (Bạn)" : ""}
                </span>
              </div>
              {s.roll_number ? (
                <Badge variant="outline" className="text-[10px]">
                  #{s.roll_number}
                </Badge>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
