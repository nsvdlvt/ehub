import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileText,
  GraduationCap,
  HelpCircle,
  PlayCircle,
  ShieldCheck,
} from "lucide-react";
import { getCurrentUserContext } from "@/lib/auth/session";
import { hasRole } from "@/lib/permissions/rbac";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const FAQS = [
  {
    q: "Làm thế nào để tham gia EHub hoặc ghi danh vào lớp học?",
    a: "Khi đăng ký hoặc thiết lập tài khoản lần đầu, bạn chỉ cần chọn vai trò (Giáo viên hoặc Học sinh) và nhập họ tên. Học sinh có thể tham gia lớp học cụ thể tại trang Lớp học của tôi bằng mã lớp do giáo viên cung cấp.",
  },
  {
    q: "Điều gì xảy ra nếu kết nối mạng bị gián đoạn khi đang làm bài thi trực tuyến?",
    a: "EHub tự động lưu mọi câu trả lời vào cả bộ nhớ trình duyệt và máy chủ. Khi bạn kết nối lại hoặc mở lại bài thi, các câu trả lời đã lưu và thời gian làm bài còn lại vẫn được giữ nguyên.",
  },
  {
    q: "Tại sao tôi chưa thể xem đáp án đúng ngay sau khi nộp bài?",
    a: "Giáo viên kiểm soát quyền hiển thị kết quả cho từng bài tập (chỉ xem điểm ngay, xem sau hạn nộp hoặc công bố thủ công). Đáp án chi tiết sẽ tự động mở khóa khi đáp ứng quy tắc do giáo viên thiết lập.",
  },
  {
    q: "Cơ chế phiên bản của Ngân hàng câu hỏi hoạt động thế nào khi đề thi đã được giao?",
    a: "Khi một phiên bản đề thi đã được giao cho học sinh, nó sẽ được khóa để đảm bảo tính chính xác của dữ liệu chấm điểm lịch sử. Việc chỉnh sửa đề thi đó sẽ tự động tạo ra một phiên bản mới (ví dụ: v2) cho các lần giao bài sau.",
  },
];

export default async function HelpCenterPage() {
  const user = await getCurrentUserContext();
  const dashboardHref = user
    ? hasRole(user, "teacher")
      ? "/teacher"
      : "/student"
    : "/";

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight">Trung tâm Trợ giúp EHub</span>
          </Link>
          <Button variant="outline" size="sm" asChild>
            <Link href={dashboardHref}>
              <ArrowLeft className="h-4 w-4" />
              {user ? "Quay lại không gian làm việc" : "Về trang chủ"}
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
        <div className="max-w-2xl">
          <Badge variant="default" className="mb-3 gap-1.5">
            <HelpCircle className="h-3.5 w-3.5" />
            Tài liệu & Hướng dẫn
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Chúng tôi có thể hỗ trợ gì cho bạn trên EHub?
          </h1>
          <p className="mt-2 text-muted-foreground">
            Hướng dẫn từng bước dành cho giáo viên và học sinh về tạo đề thi, ngân hàng câu hỏi, thi trực tuyến và chấm bài.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Teacher Guide */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-primary" />
                Hướng dẫn cho Giáo viên
              </CardTitle>
              <CardDescription>
                Quản lý lớp học, ngân hàng câu hỏi, đề thi, bài tập và chấm bài
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-xl border border-border p-3.5">
                <p className="font-semibold flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  1. Tạo & Nhập đề thi
                </p>
                <p className="mt-1 text-muted-foreground">
                  Soạn câu hỏi thủ công với công thức toán KaTeX trong Ngân hàng câu hỏi hoặc Đề thi, hoặc tải lên tệp Word (.docx), PDF và hình ảnh tại mục Nhập đề.
                </p>
              </div>
              <div className="rounded-xl border border-border p-3.5">
                <p className="font-semibold flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-accent" />
                  2. Giao bài & Theo dõi
                </p>
                <p className="mt-1 text-muted-foreground">
                  Chọn lớp học hoặc học sinh nhận bài, thiết lập thời gian mở/đóng, số lần làm tối đa và chế độ hiển thị kết quả. Dùng Theo dõi trực tiếp để cập nhật tiến độ và nhắc nhở học sinh chưa hoàn thành.
                </p>
              </div>
              <div className="rounded-xl border border-border p-3.5">
                <p className="font-semibold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  3. Chấm bài & Thống kê
                </p>
                <p className="mt-1 text-muted-foreground">
                  Câu hỏi trắc nghiệm được chấm tự động ngay khi nộp bài. Chấm câu tự luận trong mục Chấm bài và xuất báo cáo CSV/Excel đầy đủ tại Thống kê.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Student Guide */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PlayCircle className="h-5 w-5 text-accent" />
                Hướng dẫn cho Học sinh
              </CardTitle>
              <CardDescription>
                Tham gia lớp học, làm bài thi tính giờ và theo dõi tiến độ học tập
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-xl border border-border p-3.5">
                <p className="font-semibold flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" />
                  1. Tham gia lớp học & Xem lịch
                </p>
                <p className="mt-1 text-muted-foreground">
                  Mở Lớp học của tôi để tham gia bằng mã lớp, xem thông báo từ giáo viên, tài liệu học tập được chia sẻ và danh sách lớp.
                </p>
              </div>
              <div className="rounded-xl border border-border p-3.5">
                <p className="font-semibold flex items-center gap-2">
                  <PlayCircle className="h-4 w-4 text-accent" />
                  2. Làm bài thi trực tuyến
                </p>
                <p className="mt-1 text-muted-foreground">
                  Mở bài tập được giao, đọc kỹ hướng dẫn và nhấn Bắt đầu làm bài. Đánh dấu các câu hỏi khó để xem lại và nộp bài trước khi hết giờ.
                </p>
              </div>
              <div className="rounded-xl border border-border p-3.5">
                <p className="font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  3. Xem điểm & Tiến độ
                </p>
                <p className="mt-1 text-muted-foreground">
                  Kiểm tra mục Kết quả và Tiến độ học tập để theo dõi xu hướng điểm số theo môn, nhận xét của giáo viên và các chủ đề nên ôn tập.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* FAQ */}
        <Card>
          <CardHeader>
            <CardTitle>Câu hỏi thường gặp</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {FAQS.map((faq) => (
              <div key={faq.q} className="py-4 first:pt-0 last:pb-0">
                <p className="font-semibold text-sm">{faq.q}</p>
                <p className="mt-1 text-sm text-muted-foreground">{faq.a}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
