"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function AssignmentInfoEditor({ item, classCode }: {
  item: { id: string; title: string; instructions: string | null };
  classCode: string;
}) {
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const base = `/teacher/classes/${classCode}/assignments`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const response = await fetch(`/api/teacher/assignments/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      if (!response.ok) throw new Error();
      toast.success("Đã lưu thông tin bài tập");
      router.replace(base);
      router.refresh();
    } catch {
      toast.error("Không thể lưu thông tin bài tập");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4 rounded-lg border bg-card p-4 text-sm">
      <h1 className="text-lg font-semibold">Chỉnh sửa thông tin bài tập</h1>
      <label className="grid gap-2">Tên bài tập
        <input className="rounded-md border p-2" name="title" required maxLength={250} defaultValue={item.title} />
      </label>
      <label className="grid gap-2">Hướng dẫn làm bài
        <textarea className="rounded-md border p-2" name="instructions" rows={8} maxLength={20000}
          defaultValue={item.instructions ?? ""} />
      </label>
      <div className="flex items-center justify-end gap-4">
        <Link href={base}>Hủy</Link>
        <Button disabled={saving}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</Button>
      </div>
    </form>
  );
}
