import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3, CheckCircle2, Clock, Edit3 } from "lucide-react";
import { canManageExam, requireTeacherUser } from "@/lib/permissions/rbac";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import { QUESTION_TYPE_LABELS } from "@/constants/app";
import type { QuestionType } from "@/types/database";

export default async function TeacherExamPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireTeacherUser();
  if (!(await canManageExam(user, id))) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: exam } = await supabase
    .from("exams")
    .select("*, subject:subjects(name), grade:grades(name)")
    .eq("id", id)
    .eq("school_id", user.schoolId!)
    .maybeSingle();

  if (!exam) notFound();

  const { data: questions } = exam.current_version_id
    ? await supabase
        .from("questions")
        .select("*, question_options(*)")
        .eq("exam_version_id", exam.current_version_id)
        .order("order_index")
    : { data: [] };

  const subj = Array.isArray(exam.subject) ? exam.subject[0] : exam.subject;
  const gr = Array.isArray(exam.grade) ? exam.grade[0] : exam.grade;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/teacher/exams"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách đề thi
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{exam.title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <Clock className="h-3 w-3" />
              {exam.default_duration_minutes} phút
            </Badge>
            <Badge variant="secondary">{exam.total_points} điểm</Badge>
            {subj?.name ? <Badge variant="outline">{subj.name}</Badge> : null}
            {gr?.name ? <Badge variant="outline">{gr.name}</Badge> : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/teacher/exams/${exam.id}/statistics`}>
              <BarChart3 className="h-4 w-4" />
              Thống kê
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href={`/teacher/exams/${exam.id}/edit`}>
              <Edit3 className="h-4 w-4" />
              Chỉnh sửa câu hỏi
            </Link>
          </Button>
        </div>
      </div>

      {exam.instructions ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Hướng dẫn làm bài</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground whitespace-pre-wrap">
            {exam.instructions}
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-4">
        {(questions ?? []).length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Chưa có câu hỏi nào trong đề thi này.
            </CardContent>
          </Card>
        ) : (
          (questions ?? []).map((q, idx) => {
            const opts = Array.isArray(q.question_options)
              ? [...q.question_options].sort((a, b) => a.order_index - b.order_index)
              : [];
            return (
              <Card key={q.id}>
                <CardHeader className="flex flex-row items-center justify-between border-b border-border bg-muted/20 py-3">
                  <div className="flex items-center gap-2">
                    <Badge>Câu {idx + 1}</Badge>
                    <Badge variant="secondary">
                      {QUESTION_TYPE_LABELS[q.question_type as QuestionType]}
                    </Badge>
                  </div>
                  <CardDescription>{q.points} điểm</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <RichTextRenderer
                    doc={q.prompt_json}
                    fallbackText={q.prompt_text}
                    className="text-sm"
                  />
                  {opts.length > 0 ? (
                    <div className="space-y-2">
                      {opts.map((opt) => (
                        <div
                          key={opt.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${
                            opt.is_correct
                              ? "border-emerald-500/40 bg-emerald-500/10 font-medium"
                              : "border-border"
                          }`}
                        >
                          <span>
                            <strong className="mr-2 font-mono text-xs">{opt.label}.</strong>
                            {opt.content_text}
                          </span>
                          {opt.is_correct ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
