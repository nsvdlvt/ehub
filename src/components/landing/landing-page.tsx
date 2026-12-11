"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookCheck,
  CheckCircle2,
  Clock,
  FileText,
  FileUp,
  GraduationCap,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/shared/theme-toggle";

const FEATURES = [
  {
    icon: FileText,
    title: "Tạo đề thi dễ dàng",
    description:
      "Soạn câu hỏi định dạng phong phú với công thức toán KaTeX, bảng biểu, tệp âm thanh và 9 loại câu hỏi tương tác.",
  },
  {
    icon: FileUp,
    title: "Nhập đề từ PDF / Word / Ảnh",
    description:
      "Tải trực tiếp tệp PDF, DOCX hoặc ảnh chụp đề thi lên hệ thống lưu trữ an toàn, tự động tách câu hỏi và chỉnh sửa nhanh.",
  },
  {
    icon: Clock,
    title: "Phòng thi trực tuyến tập trung",
    description:
      "Làm bài có đồng hồ đếm ngược thời gian thực, tự động lưu đáp án liên tục, khôi phục khi tải lại trang và đánh dấu câu cần xem lại.",
  },
  {
    icon: CheckCircle2,
    title: "Chấm tự động & Chấm tự luận",
    description:
      "Tự động chấm trắc nghiệm ngay sau khi nộp, đồng thời hỗ trợ giáo viên chấm tự luận và tệp nộp bài kèm nhận xét chi tiết.",
  },
  {
    icon: Users,
    title: "Quản lý lớp học & Học sinh",
    description:
      "Tổ chức lớp theo năm học và khối lớp, quản lý danh sách học sinh, mã tham gia lớp và giao bài chính xác.",
  },
  {
    icon: BarChart3,
    title: "Thống kê & Phân tích điểm",
    description:
      "Theo dõi phổ điểm, tỷ lệ hoàn thành và tỷ lệ trả lời đúng theo từng câu hỏi của mỗi lớp và từng đề thi.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Giáo viên tạo đề thi",
    description:
      "Soạn câu hỏi trực tiếp bằng trình soạn thảo hoặc nhập từ tệp PDF, Word, hình ảnh vào ngân hàng đề có quản lý phiên bản.",
  },
  {
    step: "02",
    title: "Giao bài cho lớp học",
    description:
      "Chọn lớp hoặc từng học sinh, thiết lập thời gian làm bài, số lượt làm, khung giờ mở đề và chế độ công bố đáp án.",
  },
  {
    step: "03",
    title: "Học sinh làm bài trực tuyến",
    description:
      "Học sinh làm bài trong giao diện gọn gàng, tự động lưu tiến trình và kiểm soát hạn nộp ở phía máy chủ.",
  },
  {
    step: "04",
    title: "Giáo viên chấm và xem thống kê",
    description:
      "Phần trắc nghiệm được chấm tự động tức thì, bài tự luận được chấm kèm nhận xét và biểu đồ cập nhật theo thời gian thực.",
  },
];

const TEACHER_BENEFITS = [
  "Lưu trữ phiên bản đề thi bất biến giúp bảo toàn dữ liệu chấm điểm lịch sử",
  "Kiểm soát chặt chẽ thời điểm hiển thị điểm số và đáp án đúng",
  "Giao bài linh hoạt theo nhiều lớp học hoặc từng học sinh riêng lẻ",
  "Nhật ký kiểm tra đầy đủ cho mọi thay đổi điểm số và nhận xét giáo viên",
];

const STUDENT_BENEFITS = [
  "Giao diện làm bài tối ưu cho cả máy tính và điện thoại với bảng điều hướng câu hỏi",
  "Tự động lưu đáp án ngay khi chọn, hạn chế mất dữ liệu khi rớt mạng",
  "Hiển thị rõ lịch thi, hạn nộp, số lượt làm bài và nhắc nhở kịp thời",
  "Xem chi tiết điểm số, đáp án đúng và nhận xét của giáo viên khi được mở",
];

export function LandingPageClient({
  isAuthenticated,
  dashboardHref,
}: {
  isAuthenticated: boolean;
  dashboardHref: string;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight">EHub</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">
              Tính năng
            </a>
            <a href="#how-it-works" className="hover:text-foreground transition-colors">
              Quy trình
            </a>
            <a href="#for-teachers" className="hover:text-foreground transition-colors">
              Dành cho Giáo viên
            </a>
            <a href="#for-students" className="hover:text-foreground transition-colors">
              Dành cho Học sinh
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            {isAuthenticated ? (
              <Button asChild>
                <Link href={dashboardHref}>
                  Vào không gian làm việc
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button variant="ghost" asChild className="hidden sm:inline-flex">
                  <Link href="/login">Đăng nhập</Link>
                </Button>
                <Button asChild>
                  <Link href="/register">Bắt đầu ngay</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-gradient-to-b from-indigo-500/10 via-violet-500/5 to-transparent"
        />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mx-auto max-w-3xl text-center"
          >
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3.5 py-1 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Hạ tầng Kiểm tra &amp; Đánh giá Trực tuyến cho Trường học
            </div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Thi trực tuyến thiết kế cho{" "}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-600 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-teal-400">
                lớp học thực tế
              </span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
              Soạn đề thi STEM và tự luận trực quan, nhập đề từ tài liệu có sẵn, giao bài
              kiểm tra tính giờ cho lớp học và chấm điểm bảo mật phía máy chủ.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href={isAuthenticated ? dashboardHref : "/register"}>
                  Bắt đầu miễn phí
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#features">Khám phá nền tảng</a>
              </Button>
            </div>
          </motion.div>

          {/* Interactive Dashboard Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12 }}
            className="mt-14 rounded-3xl border border-border bg-card p-3 shadow-xl sm:p-5"
          >
            <div className="rounded-2xl border border-border bg-background/80 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <BookCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">
                      Kiểm tra Giữa kỳ Giải tích &amp; Cơ học — Lớp 12A1
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Phiên bản 2 (Đã khóa) • 45 phút • Bật tự động chấm điểm
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Bảo mật RLS &amp; Tách khóa máy chủ
                  </span>
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Tỷ lệ hoàn thành</p>
                  <p className="mt-1 text-2xl font-bold">94,2%</p>
                  <p className="mt-1 text-xs text-accent">32 / 34 học sinh đã nộp</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Điểm trung bình lớp</p>
                  <p className="mt-1 text-2xl font-bold">84,6 / 100</p>
                  <p className="mt-1 text-xs text-muted-foreground">Cao nhất: 98,5</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Bài tự luận chờ chấm</p>
                  <p className="mt-1 text-2xl font-bold">4</p>
                  <p className="mt-1 text-xs text-muted-foreground">Câu trắc nghiệm đã tự chấm</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Bảo vệ đáp án</p>
                  <p className="mt-1 flex items-center gap-1.5 text-lg font-bold">
                    <Lock className="h-4 w-4 text-primary" /> Đã xác minh
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Không lộ đáp án phía trình duyệt</p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="border-t border-border bg-card/40 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Năng lực nền tảng
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Mọi công cụ cần thiết để tổ chức thi trực tuyến quy mô lớp học
            </h2>
            <p className="mt-3 text-muted-foreground">
              Thiết kế tối ưu cho quy trình trường học — từ nhập đề thi giấy có sẵn đến phân
              tích phổ điểm tức thì.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={feature.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.35, delay: index * 0.05 }}
                  className="rounded-2xl border border-border bg-card p-6 shadow-xs transition-shadow hover:shadow-md"
                >
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              Quy trình vận hành
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Quy trình EHub từ lúc soạn đề đến công bố điểm
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="relative rounded-2xl border border-border bg-card p-6"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
                  {item.step}
                </span>
                <h3 className="mt-4 text-base font-semibold">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Teacher & Student Benefits */}
      <section className="border-t border-border bg-card/40 py-20">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div
            id="for-teachers"
            className="rounded-3xl border border-border bg-card p-7 sm:p-9"
          >
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              <Layers className="h-3.5 w-3.5" />
              Dành cho Giáo viên
            </div>
            <h3 className="text-2xl font-bold tracking-tight">
              Soạn đề nhanh hơn, chấm bài thông minh hơn
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Quản lý lớp học, ngân hàng câu hỏi, phiên bản đề thi và danh sách chờ chấm
              trong một không gian thống nhất.
            </p>
            <ul className="mt-6 space-y-3">
              {TEACHER_BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
            <Button asChild className="mt-7">
              <Link href="/register?role=teacher">Bắt đầu với vai trò Giáo viên</Link>
            </Button>
          </div>

          <div
            id="for-students"
            className="rounded-3xl border border-border bg-card p-7 sm:p-9"
          >
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-600 dark:text-teal-400">
              <Award className="h-3.5 w-3.5" />
              Dành cho Học sinh
            </div>
            <h3 className="text-2xl font-bold tracking-tight">
              Tập trung làm bài, không lo mất tiến độ
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Giao diện làm bài trực quan, mượt mà trên mọi thiết bị, tự động lưu mọi thao
              tác trả lời.
            </p>
            <ul className="mt-6 space-y-3">
              {STUDENT_BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
            <Button variant="accent" asChild className="mt-7">
              <Link href="/register?role=student">Tham gia với vai trò Học sinh</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-12">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold">Nền tảng Đánh giá EHub</p>
              <p className="text-xs text-muted-foreground">
                Hệ thống quản lý lớp học, giao bài và thi trực tuyến cho trường học.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-sm text-muted-foreground">
            <a href="#how-it-works" className="hover:text-foreground">
              Giới thiệu
            </a>
            <a href="#features" className="hover:text-foreground">
              Tính năng
            </a>
            <Link href="/help" className="hover:text-foreground">
              Hướng dẫn
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Đăng nhập
            </Link>
            <Link href="/register" className="hover:text-foreground">
              Đăng ký
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
