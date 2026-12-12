import { ExternalLink, Video } from "lucide-react";
import { requireStudentUser } from "@/lib/permissions/rbac";
import { loadStudentClassMeta } from "@/lib/classes/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils/cn";

export default async function StudentClassLessonsPage({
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

  const { data: lessons } = await supabase
    .from("class_materials")
    .select("id, title, description, material_type, file_name, external_url, storage_bucket, storage_path, created_at")
    .eq("class_id", classId)
    .eq("school_id", user.schoolId!)
    .eq("category", "lesson")
    .order("created_at", { ascending: false });

  const enriched = await Promise.all(
    (lessons ?? []).map(async (m) => {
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
          Bài giảng lớp {meta.name}
        </h1>
        <p className="text-[13px] text-[#858585]">
          Video bài giảng, slide và nội dung hướng dẫn từ giáo viên lớp {meta.code}.
        </p>
      </div>

      {enriched.length === 0 ? (
        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-10 text-center">
          <Video className="mx-auto h-8 w-8 text-[#858585]" />
          <p className="mt-2 text-[14px] font-medium text-[#1e293b]">Chưa có bài giảng nào</p>
          <p className="mt-1 text-[13px] text-[#858585]">
            Khi giáo viên đăng bài giảng mới, danh sách sẽ hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e2e4e8] rounded-[6px] border border-[#e2e4e8] bg-white">
          {enriched.map((item) => {
            const href = item.external_url || item.downloadUrl;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#f0f7fc] text-[#2188db]">
                    <Video className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-medium text-[#1e293b]">{item.title}</p>
                      <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[11px] font-medium text-[#64748b]">
                        {item.material_type === "link" ? "Liên kết" : "Tệp"}
                      </span>
                    </div>
                    {item.description ? (
                      <p className="mt-0.5 text-[12.5px] text-[#64748b]">{item.description}</p>
                    ) : null}
                    <p className="mt-1 text-[12px] text-[#858585]">
                      {item.file_name || item.external_url} • Đăng ngày {formatDateTime(item.created_at)}
                    </p>
                  </div>
                </div>
                {href ? (
                  <Button variant="outline" size="sm" asChild className="rounded-[6px] border-[#e2e4e8]">
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      {item.external_url ? "Mở bài giảng" : "Tải về"}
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
