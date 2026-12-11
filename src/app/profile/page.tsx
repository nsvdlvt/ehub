import { redirect } from "next/navigation";
import Link from "next/link";
import { requireAuthenticatedUser, hasRole } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/shared/workspace-shell";
import { STUDENT_NAV_ITEMS, TEACHER_NAV_ITEMS } from "@/lib/navigation/nav-items";
import { ProfileFormClient } from "@/components/auth/profile-form-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BookOpen, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getInitials } from "@/lib/utils/cn";

export default async function ProfilePage() {
  const user = await requireAuthenticatedUser();
  if (!user.profile) redirect("/onboarding");

  const isTeacher = hasRole(user, "teacher");
  const supabase = await createSupabaseServerClient();

  let relatedClasses: Array<{ id: string; name: string; code: string }> = [];
  if (isTeacher) {
    const { data } = await supabase
      .from("teacher_classes")
      .select("class:classes(id, name, code)")
      .eq("teacher_id", user.id)
      .eq("school_id", user.schoolId!);
    relatedClasses = (data ?? [])
      .map((r) => (Array.isArray(r.class) ? r.class[0] : r.class))
      .filter((c): c is { id: string; name: string; code: string } => Boolean(c));
  } else {
    const { data } = await supabase
      .from("class_members")
      .select("class:classes(id, name, code)")
      .eq("student_id", user.id)
      .eq("school_id", user.schoolId!)
      .eq("status", "active");
    relatedClasses = (data ?? [])
      .map((r) => (Array.isArray(r.class) ? r.class[0] : r.class))
      .filter((c): c is { id: string; name: string; code: string } => Boolean(c));
  }

  return (
    <WorkspaceShell
      userId={user.id}
      fullName={user.profile.full_name}
      email={user.email}
      avatarUrl={user.profile.avatar_url}
      schoolName={user.school?.name}
      roleLabel={isTeacher ? "Không gian Giáo viên" : "Không gian Học sinh"}
      navItems={isTeacher ? TEACHER_NAV_ITEMS : STUDENT_NAV_ITEMS}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {user.profile.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.profile.avatar_url}
                alt={user.profile.full_name}
                className="h-14 w-14 rounded-2xl border border-border object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-lg font-bold text-primary-foreground">
                {getInitials(user.profile.full_name || user.email)}
              </div>
            )}
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Hồ sơ & Tài khoản</h1>
              <p className="text-sm text-muted-foreground">
                Quản lý thông tin hồ sơ cá nhân của bạn tại {user.school?.name}.
              </p>
            </div>
          </div>

          <Button variant="outline" size="sm" asChild>
            <Link href={isTeacher ? "/teacher/settings" : "/student/settings"}>
              <Settings className="h-4 w-4" />
              Cài đặt nâng cao
            </Link>
          </Button>
        </div>

        <ProfileFormClient
          userId={user.id}
          email={user.email}
          schoolName={user.school?.name ?? "Trường học"}
          roles={user.roles}
          initialProfile={{
            full_name: user.profile.full_name,
            phone: user.profile.phone ?? "",
            bio: user.profile.bio ?? "",
            student_code: user.profile.student_code ?? "",
            teacher_code: user.profile.teacher_code ?? "",
          }}
        />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="h-4 w-4" />
              Lớp học liên quan ({relatedClasses.length})
            </CardTitle>
            <CardDescription>
              Các lớp học gắn với tài khoản của bạn tại {user.school?.name}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {relatedClasses.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Chưa có lớp học nào đang hoạt động.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {relatedClasses.map((cls) => (
                  <Link
                    key={cls.id}
                    href={isTeacher ? `/teacher/classes/${cls.id}` : `/student/classes/${cls.id}`}
                    className="flex items-center justify-between rounded-xl border border-border p-3 text-sm hover:bg-muted/40"
                  >
                    <span className="font-medium truncate">{cls.name}</span>
                    <Badge variant="outline" className="font-mono text-xs shrink-0">
                      {cls.code}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </WorkspaceShell>
  );
}
