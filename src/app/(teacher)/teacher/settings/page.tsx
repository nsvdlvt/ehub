import { requireTeacherUser } from "@/lib/permissions/rbac";
import { SettingsClient } from "@/components/shared/settings-client";
import type { UserPreferences } from "@/types/database";

export default async function TeacherSettingsPage() {
  const user = await requireTeacherUser();

  return (
    <SettingsClient
      role="teacher"
      userId={user.id}
      email={user.email}
      schoolName={user.school?.name ?? "Trường học"}
      initialProfile={{
        fullName: user.profile?.full_name ?? "",
        avatarUrl: user.profile?.avatar_url ?? null,
        phone: user.profile?.phone ?? "",
        bio: user.profile?.bio ?? "",
        teacherCode: user.profile?.teacher_code ?? "",
        studentCode: user.profile?.student_code ?? "",
        preferences: (user.profile?.preferences ?? {}) as UserPreferences,
      }}
    />
  );
}
