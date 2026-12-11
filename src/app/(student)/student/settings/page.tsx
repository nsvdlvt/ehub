import { requireStudentUser } from "@/lib/permissions/rbac";
import { SettingsClient } from "@/components/shared/settings-client";
import type { UserPreferences } from "@/types/database";

export default async function StudentSettingsPage() {
  const user = await requireStudentUser();

  return (
    <SettingsClient
      role="student"
      userId={user.id}
      email={user.email}
      schoolName={user.school?.name ?? "Trường được phân công"}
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
