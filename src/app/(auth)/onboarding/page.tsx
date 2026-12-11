"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { GraduationCap, Loader2, LogOut, Users } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { onboardingSchema } from "@/lib/validations/schemas";
import type { z } from "zod";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";

type OnboardingFormValues = z.infer<typeof onboardingSchema>;

export default function OnboardingPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      fullName: "",
      role: "student",
    },
  });

  const selectedRole = watch("role");

  useEffect(() => {
    const loadUser = async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.push("/login");
          return;
        }
        setUserEmail(user.email ?? "");
        const metaName =
          (user.user_metadata?.full_name as string | undefined) ||
          (user.user_metadata?.name as string | undefined) ||
          "";
        if (metaName) {
          setValue("fullName", metaName);
        }
      } catch {
        // Ignore
      }
    };
    loadUser();
  }, [router, setValue]);

  const onSubmit = async (values: OnboardingFormValues) => {
    setServerError(null);
    try {
      const res = await fetch("/api/auth/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: values.fullName,
          role: values.role,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setServerError(json.error ?? "Thiết lập tài khoản thất bại.");
        return;
      }

      toast.success("Hoàn tất thiết lập tài khoản!");
      router.push(json.redirectTo);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Thiết lập tài khoản thất bại.");
    }
  };

  const handleSignOut = async () => {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <AuthShell
      title="Hoàn tất hồ sơ"
      subtitle={
        userEmail
          ? `Đang đăng nhập với ${userEmail}. Chọn vai trò để vào không gian làm việc.`
          : "Chọn vai trò và nhập họ tên của bạn để tiếp tục."
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
            {serverError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label>Tôi tham gia với vai trò</Label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setValue("role", "student")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-medium transition-colors cursor-pointer",
                selectedRole === "student"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border hover:bg-secondary"
              )}
            >
              <GraduationCap className="h-4 w-4" />
              Học sinh
            </button>
            <button
              type="button"
              onClick={() => setValue("role", "teacher")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-medium transition-colors cursor-pointer",
                selectedRole === "teacher"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border hover:bg-secondary"
              )}
            >
              <Users className="h-4 w-4" />
              Giáo viên
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="fullName">Họ và tên</Label>
          <Input id="fullName" placeholder="Họ và tên của bạn" {...register("fullName")} />
          {errors.fullName ? (
            <p className="text-xs text-destructive">{errors.fullName.message}</p>
          ) : null}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Vào không gian làm việc
        </Button>

        <Button
          type="button"
          variant="ghost"
          className="w-full text-muted-foreground"
          onClick={handleSignOut}
        >
          <LogOut className="h-4 w-4" />
          Đăng xuất và đổi tài khoản
        </Button>
      </form>
    </AuthShell>
  );
}
