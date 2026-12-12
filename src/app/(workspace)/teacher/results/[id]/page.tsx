import { AssignmentAnalytics } from "@/components/teacher/assignment-analytics";

export default function TeacherAssignmentResultsPage(props: { params: Promise<{ id: string }> }) {
  return <AssignmentAnalytics {...props} />;
}
