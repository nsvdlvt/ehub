import { ApplicationLayout } from "@/components/shared/application-layout";

export default async function Layout({ children }: {
  children: React.ReactNode;
}) {
  return <ApplicationLayout scope="teacher">{children}</ApplicationLayout>;
}
