import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Users } from "lucide-react";
import { requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";

export default async function CreateAssignmentClassPickerPage({
  searchParams,
}: {
  searchParams: Promise<{ examId?: string; classId?: string }>;
}) {
  const { examId, classId } = await searchParams;
  if (classId) {
    const query = examId ? `?examId=${encodeURIComponent(examId)}` : "";
    redirect(`/teacher/classes/${classId}/assignments/create${query}`);
  }

  const user = await requireTeacherUser();
  const supabase = await createSupabaseServerClient();

  const { data: classes } = await supabase
    .from("classes")
    .select("id, name, code, room, school_year:school_years(name)")
    .eq("school_id", user.schoolId!)
    .eq("is_archived", false)
    .order("name");

  const query = examId ? `?examId=${encodeURIComponent(examId)}` : "";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Chọn lớp học để tạo bài tập</h1>
        <p className="text-sm text-muted-foreground">
          Theo mô hình Class-Centric, mọi bài tập và bài kiểm tra phải được tạo trực tiếp trong một lớp học cụ thể.
        </p>
      </div>

      {!classes || classes.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Bạn chưa có lớp học nào"
          description="Hãy tạo lớp học trước khi giao bài tập cho học sinh."
          action={
            <Button asChild>
              <Link href="/teacher/classes">Đi tới Lớp học</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {classes.map((cls) => {
            const sy = Array.isArray(cls.school_year) ? cls.school_year[0] : cls.school_year;
            return (
              <Card key={cls.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{cls.name}</CardTitle>
                      <CardDescription className="mt-1">
                        Mã lớp: <span className="font-mono">{cls.code}</span>
                        {cls.room ? ` • ${cls.room}` : ""}
                      </CardDescription>
                    </div>
                    {sy?.name ? <Badge variant="secondary">{sy.name}</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent>
                  <Button asChild className="w-full">
                    <Link href={`/teacher/classes/${cls.code}/assignments/create${query}`}>
                      Tạo bài tập trong lớp này
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
