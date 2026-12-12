# EHub · Điều hướng ứng dụng

## Kiến trúc

Trước đây bốn layout giáo viên, học sinh, lớp giáo viên và lớp học sinh tự chuẩn bị dữ liệu. Hồ sơ và thông báo dựng WorkspaceShell trực tiếp. Chi tiết bài tập bỏ qua shell. Review và kết quả phủ toàn màn hình.

Các layout theo vai trò, lớp và nhóm (workspace) hiện dùng ApplicationLayout → WorkspaceShell → AppSidebar và AppHeader. Trang public, xác thực, trợ giúp và phòng thi nằm ngoài shell. Trang xem trước bỏ qua phần điều hướng. Các đường dẫn công khai giữ nguyên.

AppSidebar dùng chung cho desktop và ngăn kéo di động. Đã bỏ MOBILE_ICON_MAP, thanh điều hướng nhanh dưới màn hình và phần dựng shell riêng ở hai trang tài khoản. Bên trái rộng 240 px hoặc 64 px. Khung cao bằng viewport, vùng menu và nội dung cuộn riêng. Người dùng có thể thu gọn các trang Expanded trong cùng layout.

## Ma trận 72 trang

Phân loại mặc định trước chuyển hướng. Các route kết quả, chấm bài và theo dõi dùng lớp của bài tập sau khi kiểm tra quyền. Bài không gắn lớp dùng menu hệ thống. Trang chi tiết có tab exam và preview=1 ẩn điều hướng. Đường dẫn exams cũ trong lớp dùng mục Bài tập. Các API không dựng giao diện.

| Phạm vi | Chế độ | Đường dẫn |
|---|---|---|
| none | hidden | `/` |
| none | hidden | `/forgot-password` |
| none | hidden | `/auth/confirm` |
| none | hidden | `/help` |
| none | hidden | `/login` |
| none | hidden | `/onboarding` |
| none | hidden | `/register` |
| none | hidden | `/reset-password` |
| none | hidden | `/student/exam/[attemptId]` |
| none | hidden | `/teacher/exams/[id]/preview` |
| global | expanded | `/notifications` |
| global | expanded | `/profile` |
| global | expanded | `/student` |
| global | expanded | `/student/assignments` |
| global | expanded | `/student/assignments/[id]` |
| global | expanded | `/student/calendar` |
| global | expanded | `/student/classes` |
| global | expanded | `/student/history` |
| global | expanded | `/student/notifications` |
| global | expanded | `/student/progress` |
| global | expanded | `/student/results` |
| global | expanded | `/student/settings` |
| global | expanded | `/teacher` |
| global | expanded | `/teacher/assignments` |
| global | expanded | `/teacher/assignments/[id]` |
| global | expanded | `/teacher/assignments/create` |
| global | expanded | `/teacher/calendar` |
| global | expanded | `/teacher/classes` |
| global | expanded | `/teacher/exams` |
| global | expanded | `/teacher/exams/[id]/statistics` |
| global | expanded | `/teacher/exams/import` |
| global | expanded | `/teacher/grading` |
| global | expanded | `/teacher/question-bank` |
| global | expanded | `/teacher/question-bank/[id]` |
| global | expanded | `/teacher/settings` |
| global | expanded | `/teacher/statistics` |
| class | expanded | `/student/classes/[id]` |
| class | expanded | `/student/classes/[id]/announcements` |
| class | expanded | `/student/classes/[id]/assignments` |
| class | expanded | `/student/classes/[id]/assignments/[assignmentId]` |
| class | expanded | `/student/classes/[id]/exams` |
| class | expanded | `/student/classes/[id]/exams/[examId]` |
| class | expanded | `/student/classes/[id]/grades` |
| class | expanded | `/student/classes/[id]/materials` |
| class | expanded | `/student/classes/[id]/members` |
| class | expanded | `/teacher/assignments/[id]/monitor` |
| class | expanded | `/teacher/classes/[id]` |
| class | expanded | `/teacher/classes/[id]/announcements` |
| class | expanded | `/teacher/classes/[id]/assignments` |
| class | expanded | `/teacher/classes/[id]/assignments/[assignmentId]` |
| class | expanded | `/teacher/classes/[id]/assignments/[assignmentId]/monitor` |
| class | expanded | `/teacher/classes/[id]/assignments/create` |
| class | expanded | `/teacher/classes/[id]/assignments/create/document` |
| class | expanded | `/teacher/classes/[id]/assignments/create/import` |
| class | expanded | `/teacher/classes/[id]/exams` |
| class | expanded | `/teacher/classes/[id]/exams/[examId]` |
| class | expanded | `/teacher/classes/[id]/exams/create` |
| class | expanded | `/teacher/classes/[id]/materials` |
| class | expanded | `/teacher/classes/[id]/settings` |
| class | expanded | `/teacher/classes/[id]/statistics` |
| class | expanded | `/teacher/classes/[id]/students` |
| class | expanded | `/teacher/classes/[id]/students/[studentId]` |
| class | expanded | `/teacher/results/[id]` |
| global | compact | `/teacher/exams/[id]/edit` |
| global | compact | `/teacher/exams/create` |
| class | compact | `/student/results/[attemptId]` |
| class | compact | `/teacher/classes/[id]/assignments/[assignmentId]/edit` |
| class | compact | `/teacher/classes/[id]/assignments/create/[draftId]/document-review` |
| class | compact | `/teacher/classes/[id]/assignments/create/[draftId]/extensions` |
| class | compact | `/teacher/classes/[id]/assignments/create/[draftId]/publish` |
| class | compact | `/teacher/classes/[id]/assignments/create/[draftId]/review` |
| class | compact | `/teacher/classes/[id]/assignments/create/manual` |
| class | compact | `/teacher/grading/[id]` |

## Kiểm tra

- Next.js typegen tạo được kiểu route. Vitest đạt 128/128 ở 10 tệp. Ma trận trong src/tests/navigation.test.ts đối chiếu danh sách page.tsx với các mẫu URL và kiểm tra chế độ, mục đang chọn, quyền và trường hợp xem trước.
- Đối chiếu mã nguồn trang chi tiết có năm tab Bảng điểm, Tổng quan, Thông số câu, Đề bài và Lời giải. Panel nhanh dùng trạng thái danh sách. Review nhập đề dùng hai cột bằng nhau. Kết quả có cột phải 20% với chiều rộng tối thiểu 260 px trên desktop, chuyển thành hai hàng trên màn hình nhỏ.
- Mở /teacher/classes/ET-2627/assignments khi chưa đăng nhập đã chuyển tới /login và giữ redirectTo. Chưa có phiên đăng nhập để xác minh hiển thị, cuộn, đổi tab, refresh, tỷ lệ thực tế và 404 với dữ liệu thật cho hai vai trò. Không thay đổi RLS.
