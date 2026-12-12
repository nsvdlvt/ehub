"use client";

export interface QuestionAnalyticRow {
  questionId: string;
  displayOrder: number;
  promptPreview: string;
  questionType: string;
  correctLabelSummary: string;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracyPct: number;
  maxPointsDisplay: string;
  optionBreakdown: Array<{
    optionId: string;
    label: string;
    isCorrect: boolean;
    count: number;
  }>;
}

export function QuestionAnalyticsPanel({
  rows,
  totalSubmittedAttempts,
}: {
  rows: QuestionAnalyticRow[];
  totalSubmittedAttempts: number;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-[6px] border border-[#e2e4e8] bg-white p-10 text-center text-[13px] text-[#858585]">
        Bài tập này không có danh sách câu hỏi có cấu trúc để thống kê.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[13px] text-[#64748b]">
        <span>
          Thống kê theo từng câu hỏi ({rows.length} câu) dựa trên{" "}
          <strong className="text-[#1e293b]">{totalSubmittedAttempts}</strong> lượt bài đã nộp.
        </span>
        <span className="text-[12px] text-[#858585]">
          Phân bố lựa chọn luôn map chính xác theo ID phương án gốc bất kể đảo đáp án.
        </span>
      </div>

      <div className="overflow-x-auto rounded-[6px] border border-[#e2e4e8] bg-white">
        <table className="w-full border-collapse text-left text-[12.5px]">
          <thead>
            <tr className="border-b border-[#e2e4e8] bg-[#f8fafc] text-[12px] font-semibold text-[#64748b]">
              <th className="w-16 px-3 py-2.5">Câu</th>
              <th className="min-w-[220px] px-3 py-2.5">Nội dung câu hỏi</th>
              <th className="px-3 py-2.5">Đáp án đúng</th>
              <th className="px-3 py-2.5 text-center">Đúng</th>
              <th className="px-3 py-2.5 text-center">Sai</th>
              <th className="px-3 py-2.5 text-center">Bỏ qua</th>
              <th className="w-36 px-3 py-2.5">Tỷ lệ đúng</th>
              <th className="min-w-[200px] px-3 py-2.5">Phân bố lựa chọn</th>
              <th className="px-3 py-2.5 text-right">Điểm tối đa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e2e4e8]">
            {rows.map((r) => (
              <tr key={r.questionId} className="hover:bg-[#f8fafc]">
                <td className="px-3 py-2.5 font-semibold text-[#1e293b]">
                  Câu {r.displayOrder}
                </td>
                <td className="px-3 py-2.5 text-[#334155]">
                  <p className="line-clamp-2">{r.promptPreview || `Câu ${r.displayOrder}`}</p>
                </td>
                <td className="px-3 py-2.5">
                  <span className="inline-block rounded bg-[#dcfce7] px-2 py-0.5 font-semibold text-[#169447]">
                    {r.correctLabelSummary || "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-center font-medium text-[#169447]">
                  {r.correctCount}
                </td>
                <td className="px-3 py-2.5 text-center font-medium text-[#f44336]">
                  {r.incorrectCount}
                </td>
                <td className="px-3 py-2.5 text-center text-[#858585]">
                  {r.unansweredCount}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e2e4e8]">
                      <div
                        className="h-full rounded-full bg-[#2188db]"
                        style={{ width: `${r.accuracyPct}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-medium text-[#1e293b]">
                      {r.accuracyPct}%
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.optionBreakdown.map((opt) => (
                      <span
                        key={opt.optionId}
                        className={
                          opt.isCorrect
                            ? "rounded border border-[#169447]/40 bg-[#dcfce7]/60 px-1.5 py-0.5 text-[11px] font-semibold text-[#169447]"
                            : "rounded border border-[#e2e4e8] bg-[#f8fafc] px-1.5 py-0.5 text-[11px] text-[#475569]"
                        }
                      >
                        {opt.label}: {opt.count}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right font-mono font-medium text-[#1e293b]">
                  {r.maxPointsDisplay}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
