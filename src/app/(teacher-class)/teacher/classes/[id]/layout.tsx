import { ApplicationLayout } from "@/components/shared/application-layout";

export default async function Layout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  return <ApplicationLayout scope="teacher" classId={(await params).id}>{children}</ApplicationLayout>;
}
