"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

export function StartExamButton({
  assignmentId,
  label = "Bắt đầu làm bài",
  disabled = false,
  passwordEnabled = false,
}: {
  assignmentId: string;
  label?: string;
  disabled?: boolean;
  passwordEnabled?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [pwDialogOpen, setPwDialogOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  const startExam = async (suppliedPassword?: string) => {
    setLoading(true);
    setPwError(null);
    try {
      const res = await fetch(`/api/student/assignments/${assignmentId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          suppliedPassword !== undefined ? { password: suppliedPassword } : {}
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        const message = json.error ?? "Không thể bắt đầu bài thi";
        if (passwordEnabled && pwDialogOpen) {
          setPwError(message);
        } else {
          toast.error(message);
        }
        setLoading(false);
        return;
      }
      setPwDialogOpen(false);
      router.push(`/student/exam/${json.attemptId}`);
    } catch {
      toast.error("Lỗi mạng khi bắt đầu bài thi");
      setLoading(false);
    }
  };

  const handleTrigger = () => {
    if (passwordEnabled) {
      setPwError(null);
      setPassword("");
      setPwDialogOpen(true);
      return;
    }
    void startExam();
  };

  return (
    <>
      <Button
        type="button"
        size="lg"
        disabled={disabled || loading}
        onClick={handleTrigger}
        className="w-full sm:w-auto"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : passwordEnabled ? (
          <KeyRound className="h-4 w-4" />
        ) : (
          <PlayCircle className="h-4 w-4" />
        )}
        {loading ? "Đang chuẩn bị phiên thi..." : label}
      </Button>

      <Dialog open={pwDialogOpen} onOpenChange={setPwDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nhập mật khẩu vào bài</DialogTitle>
            <DialogDescription>
              Giáo viên yêu cầu mật khẩu xác nhận trước khi bắt đầu tính giờ làm bài.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!password.trim()) {
                setPwError("Vui lòng nhập mật khẩu bài tập.");
                return;
              }
              void startExam(password);
            }}
            className="space-y-3"
          >
            <Input
              type="password"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setPwError(null);
              }}
              placeholder="Nhập mật khẩu..."
            />
            {pwError && <p className="text-xs font-medium text-destructive">{pwError}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPwDialogOpen(false)}
                disabled={loading}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Xác nhận &amp; Bắt đầu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
