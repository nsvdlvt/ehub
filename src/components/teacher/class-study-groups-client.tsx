"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Edit2, Plus, Trash2, Users, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createStudyGroupAction,
  deleteStudyGroupAction,
  renameStudyGroupAction,
  setStudyGroupMembersAction,
} from "@/app/(teacher-class)/teacher/classes/[id]/study-groups/actions";
import { cn, getInitials } from "@/lib/utils/cn";

export interface StudyGroupItem {
  id: string;
  name: string;
  createdAt: string;
  memberIds: string[];
}

export interface ClassStudentOption {
  id: string;
  fullName: string;
  email: string;
}

export function ClassStudyGroupsClient({
  classCode,
  className,
  groups,
  students,
}: {
  classCode: string;
  className: string;
  groups: StudyGroupItem[];
  students: ClassStudentOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    groups[0]?.id ?? null
  );
  const [newName, setNewName] = useState("");
  const [renameTarget, setRenameTarget] = useState<StudyGroupItem | null>(null);
  const [renameText, setRenameText] = useState("");
  const [memberDraft, setMemberDraft] = useState<string[] | null>(null);

  const selectedGroup =
    groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null;

  const activeMemberIds = memberDraft ?? selectedGroup?.memberIds ?? [];

  const handleSelectGroup = (g: StudyGroupItem) => {
    setSelectedGroupId(g.id);
    setMemberDraft(null);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    startTransition(async () => {
      const res = await createStudyGroupAction(classCode, newName);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Đã tạo nhóm học tập");
      setNewName("");
      if ("group" in res && res.group) {
        setSelectedGroupId(res.group.id);
      }
      router.refresh();
    });
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameText.trim()) return;
    startTransition(async () => {
      const res = await renameStudyGroupAction(
        classCode,
        renameTarget.id,
        renameText
      );
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Đã cập nhật tên nhóm");
      setRenameTarget(null);
      router.refresh();
    });
  };

  const handleDelete = (group: StudyGroupItem) => {
    startTransition(async () => {
      const res = await deleteStudyGroupAction(classCode, group.id);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Đã xóa nhóm học tập");
      if (selectedGroupId === group.id) {
        setSelectedGroupId(null);
        setMemberDraft(null);
      }
      router.refresh();
    });
  };

  const toggleStudent = (studentId: string) => {
    const base = new Set(memberDraft ?? selectedGroup?.memberIds ?? []);
    if (base.has(studentId)) {
      base.delete(studentId);
    } else {
      base.add(studentId);
    }
    setMemberDraft(Array.from(base));
  };

  const handleSaveMembers = () => {
    if (!selectedGroup) return;
    const ids = memberDraft ?? selectedGroup.memberIds;
    startTransition(async () => {
      const res = await setStudyGroupMembersAction(
        classCode,
        selectedGroup.id,
        ids
      );
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Đã lưu danh sách thành viên nhóm");
      setMemberDraft(null);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e4e8] pb-3">
        <div>
          <h1 className="text-[18px] font-semibold text-[#1e293b]">
            Nhóm học tập — {className}
          </h1>
          <p className="text-[13px] text-[#858585]">
            Phân chia học sinh thành nhóm để giao bài tập theo đối tượng nhóm học tập.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Tên nhóm mới (VD: Nhóm Ôn HSG)"
            className="h-9 w-56 rounded-[6px] border-[#e2e4e8] text-[13px]"
          />
          <Button
            type="submit"
            disabled={pending || !newName.trim()}
            className="h-9 rounded-[6px] bg-[#2188db] px-3 text-[13px] hover:bg-[#2563eb]"
          >
            <Plus className="h-4 w-4" />
            Tạo nhóm
          </Button>
        </form>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-10 text-center">
          <UsersRound className="mx-auto h-8 w-8 text-[#858585]" />
          <p className="mt-2 text-[14px] font-medium text-[#1e293b]">
            Chưa có nhóm học tập nào
          </p>
          <p className="mt-1 text-[13px] text-[#858585]">
            Tạo nhóm để giao bài tập riêng cho từng nhóm học sinh trong lớp.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          {/* Group List */}
          <div className="rounded-[6px] border border-[#e2e4e8] bg-white">
            <div className="border-b border-[#e2e4e8] px-3.5 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-[#858585]">
              Danh sách nhóm ({groups.length})
            </div>
            <div className="divide-y divide-[#e2e4e8]">
              {groups.map((g) => {
                const active = selectedGroup?.id === g.id;
                return (
                  <div
                    key={g.id}
                    className={cn(
                      "flex items-center justify-between px-3.5 py-2.5 transition-colors",
                      active ? "bg-[#e3f1fc]" : "hover:bg-[#f8fafc]"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectGroup(g)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p
                        className={cn(
                          "truncate text-[13.5px] font-medium",
                          active ? "text-[#2188db]" : "text-[#1e293b]"
                        )}
                      >
                        {g.name}
                      </p>
                      <p className="text-[12px] text-[#858585]">
                        {g.memberIds.length} thành viên
                      </p>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenameTarget(g);
                          setRenameText(g.name);
                        }}
                        title="Đổi tên nhóm"
                        className="rounded p-1 text-[#64748b] hover:bg-white hover:text-[#2188db]"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(g)}
                        title="Xóa nhóm"
                        disabled={pending}
                        className="rounded p-1 text-[#64748b] hover:bg-white hover:text-[#f44336]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Group Members Selector */}
          {selectedGroup ? (
            <div className="rounded-[6px] border border-[#e2e4e8] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e4e8] px-4 py-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#2188db]" />
                  <h2 className="text-[14.5px] font-semibold text-[#1e293b]">
                    Thành viên trong {selectedGroup.name} ({activeMemberIds.length}/
                    {students.length})
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveMembers}
                  disabled={pending || memberDraft === null}
                  className="h-8 rounded-[6px] bg-[#2188db] text-[12.5px] hover:bg-[#2563eb]"
                >
                  Lưu thay đổi
                </Button>
              </div>

              {students.length === 0 ? (
                <p className="p-6 text-center text-[13px] text-[#858585]">
                  Lớp chưa có học sinh nào tham gia.
                </p>
              ) : (
                <div className="grid gap-2 p-4 sm:grid-cols-2">
                  {students.map((stu) => {
                    const checked = activeMemberIds.includes(stu.id);
                    return (
                      <button
                        key={stu.id}
                        type="button"
                        onClick={() => toggleStudent(stu.id)}
                        className={cn(
                          "flex items-center justify-between rounded-[6px] border px-3 py-2 text-left transition-colors",
                          checked
                            ? "border-[#2188db] bg-[#f0f7fc]"
                            : "border-[#e2e4e8] bg-white hover:bg-[#f8fafc]"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e3f1fc] text-[11px] font-semibold text-[#2188db]">
                            {getInitials(stu.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-[#1e293b]">
                              {stu.fullName}
                            </p>
                            <p className="truncate text-[11.5px] text-[#858585]">
                              {stu.email}
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded border",
                            checked
                              ? "border-[#2188db] bg-[#2188db] text-white"
                              : "border-[#d5d7db] bg-white"
                          )}
                        >
                          {checked ? <Check className="h-3.5 w-3.5" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => !open && setRenameTarget(null)}
      >
        <DialogContent className="max-w-sm rounded-[6px] border-[#e2e4e8] bg-white">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">
              Đổi tên nhóm học tập
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRenameSubmit} className="space-y-4">
            <Input
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              className="rounded-[6px] border-[#e2e4e8]"
              autoFocus
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameTarget(null)}
                className="rounded-[6px]"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={pending || !renameText.trim()}
                className="rounded-[6px] bg-[#2188db]"
              >
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
