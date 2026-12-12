import { ExternalLink, FileText, FolderOpen } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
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
    .select("id, title, description, material_type, file_name, external_url, storage_bucket, storage_path, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .eq("category", "material")
    .order("created_at", { ascending: false });

  const enriched = await Promise.all(
    (materials ?? []).map(async (m) => {
      let downloadUrl: string | null = null;
      if (m.storage_path) {
        const { data } = await supabase.storage
          .from(m.storage_bucket || "class-materials")
          .createSignedUrl(m.storage_path, 3600);
        downloadUrl = data?.signedUrl ?? null;
      }
      return { ...m, downloadUrl };
    })
  );

  return (
    <div className="space-y-4">
      <div className="border-b border-[#e2e4e8] pb-3">
        <h1 className="text-[18px] font-semibold text-[#1e293b]">
          Tài liệu lớp {meta.name}
        </h1>
        <p className="text-[13px] text-[#858585]">
          Tài liệu học tập và liên kết tham khảo do giáo viên chia sẻ trong lớp.
        </p>
      </div>

      {enriched.length === 0 ? (
        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-10 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-[#858585]" />
          <p className="mt-2 text-[14px] font-medium text-[#1e293b]">Chưa có tài liệu nào</p>
          <p className="mt-1 text-[13px] text-[#858585]">
            Khi giáo viên chia sẻ tài liệu cho lớp này, bạn sẽ xem được tại đây.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e2e4e8] rounded-[6px] border border-[#e2e4e8] bg-white">
          {enriched.map((mat) => {
            const href = mat.external_url || mat.downloadUrl;
            return (
              <div
                key={mat.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#f0f7fc] text-[#2188db]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-medium text-[#1e293b]">{mat.title}</p>
                      <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[11px] font-medium text-[#64748b]">
                        {mat.material_type === "link" ? "Liên kết" : "Tệp"}
                      </span>
                    </div>
                    {mat.description ? (
                      <p className="mt-0.5 text-[12.5px] text-[#64748b]">{mat.description}</p>
                    ) : null}
                    <p className="mt-1 text-[12px] text-[#858585]">
                      {mat.file_name || mat.external_url} • Đăng ngày {formatDateTime(mat.created_at)}
                    </p>
                  </div>
                </div>
                {href ? (
                  <Button variant="outline" size="sm" asChild className="rounded-[6px] border-[#e2e4e8]">
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      {mat.external_url ? "Mở liên kết" : "Tải về"}
                    </a>
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
