import { ExternalLink, FileText, FolderOpen } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";

export default async function StudentClassMaterialsPage({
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

  const { data: materials } = await supabase
    .from("class_materials")
    .select("id, title, description, material_type, file_name, external_url, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Tài liệu lớp {meta.name}</h1>
        <p className="text-sm text-muted-foreground">
          Tài liệu học tập, bài giảng và liên kết tham khảo do giáo viên chia sẻ trong lớp.
        </p>
      </div>

      {!materials || materials.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="Chưa có tài liệu nào"
          description="Khi giáo viên chia sẻ tài liệu cho lớp này, bạn sẽ xem được tại đây."
        />
      ) : (
        <div className="space-y-3">
          {materials.map((mat) => (
            <Card key={mat.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm">{mat.title}</p>
                      <Badge variant="outline" className="text-[11px]">
                        {mat.material_type === "link" ? "Liên kết" : "Tệp"}
                      </Badge>
                    </div>
                    {mat.description ? (
                      <p className="mt-1 text-xs text-muted-foreground">{mat.description}</p>
                    ) : null}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {mat.file_name || mat.external_url} • Đăng ngày {formatDateTime(mat.created_at)}
                    </p>
                  </div>
                </div>
                {mat.external_url ? (
                  <Button variant="outline" size="sm" asChild>
                    <a href={mat.external_url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Mở tài liệu
                    </a>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
