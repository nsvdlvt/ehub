import { ApplicationLayout } from "@/components/shared/application-layout";

export default async function Layout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ attemptId: string }>;
}) {
  return <ApplicationLayout scope="student" attemptId={(await params).attemptId}>{children}</ApplicationLayout>;
}
