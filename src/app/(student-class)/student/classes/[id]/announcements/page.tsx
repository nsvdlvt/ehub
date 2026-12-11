import { Megaphone, Pin } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";

export default async function StudentClassAnnouncementsPage({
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

  const { data: announcements } = await supabase
    .from("class_announcements")
    .select("id, title, content, is_pinned, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Thông báo lớp {meta.name}</h1>
        <p className="text-sm text-muted-foreground">
          Cập nhật mới nhất từ giáo viên phụ trách lớp {meta.name}.
        </p>
      </div>

      {!announcements || announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Chưa có thông báo nào"
          description="Khi giáo viên đăng thông báo cho lớp này, nội dung sẽ hiển thị tại đây."
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((ann) => (
            <Card key={ann.id}>
              <CardContent className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {ann.is_pinned ? (
                      <Badge variant="default" className="gap-1">
                        <Pin className="h-3 w-3" />
                        Đã ghim
                      </Badge>
                    ) : null}
                    <h2 className="font-semibold text-base">{ann.title}</h2>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(ann.created_at)}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {ann.content}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
