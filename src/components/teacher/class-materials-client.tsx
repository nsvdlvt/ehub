"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText, FolderOpen, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/shared/search-input";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface ClassMaterialRow {
  id: string;
  title: string;
  description: string | null;
  material_type: string;
  file_name: string | null;
  external_url: string | null;
  download_url?: string | null;
  created_at: string;
}

export function ClassMaterialsClient({
  classId,
  className,
  materials,
  category = "material",
}: {
  classId: string;
  className: string;
  materials: ClassMaterialRow[];
  category?: "lesson" | "material";
}) {
  const isLesson = category === "lesson";
  const nounLower = isLesson ? "bài giảng" : "tài liệu";
  const nounCap = isLesson ? "Bài giảng" : "Tài liệu";
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.description ?? "").toLowerCase().includes(q) ||
        (m.file_name ?? "").toLowerCase().includes(q)
    );
  }, [materials, search]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || (!file && !externalUrl.trim())) {
      toast.error("Vui lòng nhập tiêu đề và chọn tệp hoặc dán đường dẫn tài liệu.");
      return;
    }

    setUploading(true);
    try {
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("title", title.trim());
        fd.append("description", description.trim());
        fd.append("category", category);
        res = await fetch(`/api/teacher/classes/${classId}/materials`, {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch(`/api/teacher/classes/${classId}/materials`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            externalUrl: externalUrl.trim(),
            category,
          }),
        });
      }

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tải tài liệu lên");
        return;
      }

      toast.success("Đã chia sẻ tài liệu cho lớp");
      setTitle("");
      setDescription("");
      setExternalUrl("");
      setFile(null);
      router.refresh();
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (materialId: string) => {
    const res = await fetch(
      `/api/teacher/classes/${classId}/materials?materialId=${encodeURIComponent(materialId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Không thể xóa tài liệu");
      return;
    }
    toast.success("Đã xóa tài liệu");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[18px] font-semibold text-[#1e293b]">
          {nounCap} lớp {className}
        </h1>
        <p className="text-[13px] text-[#858585]">
          Quản lý và chia sẻ {nounLower}, tệp trình chiếu hoặc liên kết học liệu dành riêng cho lớp này.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit rounded-[6px] border-[#e2e4e8] shadow-none">
          <CardHeader>
            <CardTitle className="text-base">Thêm {nounLower} mới</CardTitle>
            <CardDescription>
              Hỗ trợ tải tệp trực tiếp (PDF, Word, ảnh, video) hoặc đính kèm liên kết ngoài.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpload} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="mat-title">Tiêu đề tài liệu</Label>
                <Input
                  id="mat-title"
                  placeholder="Đề cương ôn tập giữa kỳ"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mat-desc">Mô tả ngắn (tùy chọn)</Label>
                <Textarea
                  id="mat-desc"
                  rows={2}
                  placeholder="Hướng dẫn học sinh đọc trước khi làm bài..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mat-file">Tệp đính kèm</Label>
                <Input
                  id="mat-file"
                  type="file"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mat-url">Hoặc đường dẫn liên kết</Label>
                <Input
                  id="mat-url"
                  placeholder="https://drive.google.com/..."
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  disabled={Boolean(file)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={uploading}>
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Đăng tài liệu
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Danh sách tài liệu ({materials.length})</CardTitle>
              <CardDescription>
                Chỉ học sinh trong lớp {className} mới nhìn thấy các tài liệu này.
              </CardDescription>
            </div>
            <div className="w-full sm:w-64">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Tìm theo tên tài liệu..."
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {filtered.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                title="Chưa có tài liệu nào"
                description="Hãy thêm tài liệu học tập đầu tiên cho lớp học ở biểu mẫu bên cạnh."
              />
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-sm">{item.title}</p>
                        <Badge variant="outline" className="text-[11px]">
                          {item.material_type === "link" ? "Liên kết" : "Tệp đính kèm"}
                        </Badge>
                      </div>
                      {item.description ? (
                        <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.file_name || item.external_url} • {formatDateTime(item.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(item.external_url || item.download_url) ? (
                      <Button variant="outline" size="sm" asChild>
                        <a
                          href={item.external_url || item.download_url || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {item.external_url ? "Mở link" : "Tải tệp"}
                        </a>
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Xóa tài liệu"
                      onClick={() => handleDelete(item.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
