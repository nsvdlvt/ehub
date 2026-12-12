"use client";
import {distributeScores, formatFractionAsDecimal as decimal, questionScore, sumFractions, parseDecimalToFraction as parse, subtractFractions} from "@/features/grading/rational";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { RichTextEditor } from "@/components/question/rich-text-editor";
import { RichTextRenderer } from "@/components/shared/rich-text-renderer";
import type { HydratedAssignmentDraft, HydratedDraftQuestion } from "@/lib/classes/draft-types";
import type { QuestionType, RichTextDoc } from "@/types/database";

const button = "rounded-md border border-border bg-background px-2.5 py-1.5 font-medium hover:bg-muted disabled:opacity-50";
const field = "w-full min-w-0 rounded-md border border-border bg-background px-2 py-1.5";
const empty: RichTextDoc = { type: "doc", content: [{ type: "paragraph" }] };
const types: Record<QuestionType, string> = {
  single_choice: "Trắc nghiệm", multiple_choice: "Nhiều đáp án", true_false: "Đúng / Sai",
  fill_in_blank: "Điền khuyết", short_answer: "Trả lời ngắn", matching: "Ghép nối",
  ordering: "Sắp xếp", essay: "Tự luận", file_upload: "Nộp tệp",
};

function setAnswer(q: HydratedDraftQuestion, ids: string[]): HydratedDraftQuestion {
  return { ...q, detectedAnswerSource: "manual",
    options: q.options.map((option) => ({ ...option, isCorrect: ids.includes(option.id) })) };
}

function unresolved(q: HydratedDraftQuestion) {
  const count = q.options.filter((option) => option.isCorrect).length;
  if (q.questionType === "single_choice") return count !== 1;
  if (q.questionType === "multiple_choice") return !count;
  if (q.questionType === "true_false") return !count && typeof q.answerKey.boolean_value !== "boolean";
  if (q.questionType === "short_answer" || q.questionType === "fill_in_blank") {
    return !Array.isArray(q.answerKey.accepted_answers) || !q.answerKey.accepted_answers.some((text) => String(text).trim());
  }
  return false;
}

function Answer({ q, update }: { q: HydratedDraftQuestion; update: (q: HydratedDraftQuestion) => void }) {
  if (q.questionType === "single_choice" || (q.questionType === "true_false" && q.options.length > 0)) return <select aria-label="Đáp án" className={field} value={q.options.find((option) => option.isCorrect)?.id ?? ""}
    onChange={(event) => update(setAnswer(q, [event.target.value]))}>
    <option value="">Chưa chọn</option>
    {q.options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
  </select>;
  if (q.questionType === "multiple_choice") return <div className="flex flex-wrap gap-2">{q.options.map((option) =>
    <label key={option.id} className="flex items-center gap-1"><input type="checkbox" checked={option.isCorrect}
      onChange={(event) => {
        const ids = q.options.filter((item) => item.isCorrect && item.id !== option.id).map((item) => item.id);
        update(setAnswer(q, event.target.checked ? [...ids, option.id] : ids));
      }} />{option.label}</label>)}</div>;
  if (q.questionType === "true_false") return <select aria-label="Đáp án" className={field}
    value={typeof q.answerKey.boolean_value === "boolean" ? String(q.answerKey.boolean_value) : ""}
    onChange={(event) => {
      const value = event.target.value;
      const option = value ? q.options.find((item) => item.label.toLowerCase() === value)
        ?? q.options[value === "true" ? 0 : 1] : undefined;
      update({ ...setAnswer(q, option ? [option.id] : []), answerKey: { boolean_value: value ? value === "true" : null } });
    }}>
    <option value="">Chưa chọn</option><option value="true">Đúng</option><option value="false">Sai</option>
  </select>;
  if (q.questionType === "short_answer" || q.questionType === "fill_in_blank") return <input aria-label="Đáp án" className={field}
    placeholder="Cách nhau bằng |" value={Array.isArray(q.answerKey.accepted_answers) ? q.answerKey.accepted_answers.join("|") : ""}
    onChange={(event) => update({ ...q, answerKey: { ...q.answerKey, accepted_answers: event.target.value.split("|") } })} />;
  return <span>{q.questionType === "ordering" || q.questionType === "matching" ? "Theo phương án" : "Chấm thủ công"}</span>;
}

function TypeField({ q, update }: { q: HydratedDraftQuestion; update: (q: HydratedDraftQuestion) => void }) {
  return <select aria-label="Loại câu hỏi" className={field} value={q.questionType} onChange={(event) => {
    const questionType = event.target.value as QuestionType;
    const next = { ...q, questionType, answerKey: {} };
    update(questionType === "single_choice" ? setAnswer(next, q.options.filter((option) => option.isCorrect).slice(0, 1).map((option) => option.id)) : next);
  }}>{Object.entries(types).map(([type, label]) => <option value={type} key={type}>{label}</option>)}</select>;
}

function InlineEditor({ doc, onSave, onCancel }: {
  doc: RichTextDoc | null;
  onSave: (doc: RichTextDoc, text: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState<{ doc: RichTextDoc; text: string }>();
  return <div className="space-y-2">
    <RichTextEditor compact value={value?.doc ?? doc ?? empty} onChange={(doc, text) => setValue({ doc, text })} />
    <div className="flex gap-2"><button className={button} onClick={() => value ? onSave(value.doc, value.text) : onCancel()}>Lưu</button>
      <button className={button} onClick={onCancel}>Hủy</button></div>
  </div>;
}

function QuestionEditor({ question, draft, onSave, onCancel }: {
  question: HydratedDraftQuestion;
  draft: HydratedAssignmentDraft;
  onSave: (q: HydratedDraftQuestion) => void;
  onCancel: () => void;
}) {
  const [q, setQ] = useState(question);
  return <div className="space-y-2 rounded-md border border-primary/40 p-2">
    <RichTextEditor compact value={q.promptJson} onChange={(promptJson, promptText) => setQ((current) => ({ ...current, promptJson, promptText }))} />
    <div className="grid grid-cols-2 gap-2">
      <TypeField q={q} update={setQ} />
      <select aria-label="Đề bài chung" className={field} value={q.readingGroupId ?? ""} onChange={(event) => setQ({ ...q, readingGroupId: event.target.value || null })}>
        <option value="">Câu độc lập</option>
        {draft.readingGroups.map((group) => <option key={group.id} value={group.id}>{group.title}</option>)}
      </select>
    </div>
    {q.options.map((option, index) => <div key={option.id} className="space-y-1 border-t border-border pt-2">
      <div className="flex items-center justify-between"><strong>{option.label}</strong>
        <div className="flex gap-1">
          {q.questionType === "ordering" && <button className={button} disabled={!index} onClick={() => {
            const options = [...q.options];
            [options[index - 1], options[index]] = [options[index], options[index - 1]];
            setQ({ ...q, options });
          }}>Lên</button>}
          <button className={button} onClick={() => setQ({ ...q, options: q.options.filter((item) => item.id !== option.id) })}>Xóa</button>
        </div>
      </div>
      <RichTextEditor compact value={option.contentJson} onChange={(contentJson, contentText) =>
        setQ((current) => ({ ...current, options: current.options.map((item) => item.id === option.id ? { ...item, contentJson, contentText } : item) }))} />
      {q.questionType === "matching" && <input aria-label="Nội dung ghép" className={field} value={option.matchTarget ?? ""}
        onChange={(event) => setQ({ ...q, options: q.options.map((item) => item.id === option.id ? { ...item, matchTarget: event.target.value } : item) })} />}
    </div>)}
    <button className={button} onClick={() => {
      const label = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((letter) => !q.options.some((item) => item.label === letter));
      if (label) setQ({ ...q, options: [...q.options, { id: crypto.randomUUID(), label, contentJson: empty, contentText: "", isCorrect: false }] });
    }}>Thêm phương án</button>
    <Answer q={q} update={setQ} />
    <div className="flex gap-2"><button className={button} onClick={() => onSave(q)}>Lưu câu hỏi</button>
      <button className={button} onClick={onCancel}>Hủy</button></div>
  </div>;
}

export function ImportReviewWorkspace({ initialDraft, classCode, studyGroups, students }: {
  initialDraft: HydratedAssignmentDraft;
  classCode: string;
  studyGroups: Array<{ id: string; name: string }>;
  students: Array<{ id: string; full_name: string }>;
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState(initialDraft.questions);
  const [readingGroups, setGroups] = useState(initialDraft.readingGroups);
  const [config, setConfig] = useState(initialDraft.configJson);
  const [extensions, setExtensions] = useState(() => ({
    ...initialDraft.extensionsJson,
    solutionFiles: initialDraft.extensionsJson.solutionFiles.length
      ? initialDraft.extensionsJson.solutionFiles : initialDraft.solutionFile ? [initialDraft.solutionFile] : [],
  }));
  const [password, setPassword] = useState("");
  const [audience, setAudience] = useState(config.audienceType === "selected_groups" ? "groups" : config.targetStudentIds.length ? "students" : "class");
  const [title, setTitle] = useState(initialDraft.title);
  const [step, setStep] = useState(() => [1, 2].includes(Number(initialDraft.extractionMeta.reviewStep)) ? Number(initialDraft.extractionMeta.reviewStep) : 0);
  const [rating, setRating] = useState(initialDraft.extractionMeta.reviewRating);
  const [active, setActive] = useState(initialDraft.questions[0]?.id);
  const [editing, setEditing] = useState("");
  const [mobile, setMobile] = useState(false);
  const [notes, setNotes] = useState(false);
  const [quick, setQuick] = useState<string | null>(null);
  const [total, setTotal] = useState(initialDraft.questions.find(q=>q.scoreTarget)?.scoreTarget ?? "");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("Đã lưu");
  const [busy, setBusy] = useState(false);
  const base = `/teacher/classes/${classCode}/assignments`;
  const api = `/api/teacher/classes/${classCode}/drafts/${initialDraft.id}`;
  const payload = useMemo(() => ({
    title, questions: questions.map((q, orderIndex) => ({ ...q, orderIndex })), readingGroups,
    configJson: { ...config, ...(config.passwordEnabled && password.trim() ? { passwordPlain: password.trim() } : {}) }, extensionsJson: extensions, solutionFile: null,
    extractionMeta: { reviewStep: step, reviewRating: rating },
  }), [title, questions, readingGroups, config, extensions, password, step, rating]);
  const saved = useRef(payload);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const save = useMemo(() => () => {
    setStatus("Đang lưu…");
    const task = queue.current.catch(() => {}).then(async () => {
      if (saved.current !== payload) {
        const res = await fetch(api, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error((await res.json()).error || "Không thể lưu nháp.");
        saved.current = payload;
      }
    });
    queue.current = task;
    void task.then(() => {
      if (queue.current === task) setStatus("Đã lưu");
    }, (error: Error) => {
      if (queue.current === task) { setStatus("Lỗi lưu"); setMessage(error.message); }
    });
    return task;
  }, [api, payload]);
  useEffect(() => {
    if (saved.current === payload) return;
    const timer = window.setTimeout(() => { void save().catch(() => {}); }, 700);
    return () => window.clearTimeout(timer);
  }, [save, payload]);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (!editing && saved.current === payload) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [editing, payload]);

  const leave = (href: string) => {
    if (editing) {
      setMessage("Lưu hoặc hủy nội dung đang sửa trước khi rời trang.");
      return;
    }
    void save().then(() => router.push(href)).catch(() => {});
  };

  const update = (q: HydratedDraftQuestion) => setQuestions((items) => items.map((item) => item.id === q.id ? q : item));
  const choose = (id: string, settings: boolean) => {
    setActive(id);
    setMobile(settings);
    if (settings) setStep(0);
    requestAnimationFrame(() => document.getElementById(`review-${settings ? "card" : "question"}-${id}`)?.scrollIntoView({ block: "nearest" }));
  };
  const selectStep = (next: number) => { setStep(next); setMobile(true); };
  const shuffle = (groupId: string, key: "questions" | "options", value: boolean) =>
    setConfig((current) => ({ ...current, groupShuffle: {
      ...current.groupShuffle, [groupId]: { ...current.groupShuffle?.[groupId], [key]: value },
    } }));
  const add = () => {
    if (editing) return;
    const id = crypto.randomUUID();
    setQuestions((items) => [...items, {
      id, readingGroupId: null, questionType: "single_choice", orderIndex: items.length,
      promptJson: empty, promptText: "", points: 1, difficulty: "medium",
      options: [..."ABCD"].map((label) => ({ id: crypto.randomUUID(), label, contentJson: empty, contentText: "", isCorrect: false })),
      answerKey: {}, detectedAnswerSource: null, explanationJson: null, explanationText: "",
      explanationMedia: [], explanationSource: null, explanationConfidence: null, teacherNotes: null,
      sourceFile: null, sourcePage: null, rawOcrText: null, extractionStatus: "confirmed", extractionConfidence: "high", metadata: {},
    }]);
    setActive(id);
    setEditing(id);
  };
  const finish = async () => {
    if (warning) return setMessage(warning);
    if (editing) return setMessage("Lưu hoặc hủy nội dung đang sửa trước khi hoàn tất.");
    if (!title.trim() || !questions.length || questions.some((q) => unresolved(q)
      || !Number.isFinite(q.points) || q.points <= 0
      || (!q.promptText.trim() && !q.promptJson.content?.some((node) => node.type !== "paragraph" || (Array.isArray(node.content) && node.content.length > 0)))
      || (["single_choice", "multiple_choice", "ordering", "matching"].includes(q.questionType) && q.options.length < 2))) {
      return setMessage("Kiểm tra tên bài tập, nội dung, đáp án và điểm trước khi hoàn tất.");
    }
    if (config.passwordEnabled && !config.passwordSet && !password.trim()) return setMessage("Nhập mật khẩu bài tập.");
    if (config.resultReleaseMode === "scheduled" && !config.resultReleaseAt) return setMessage("Chọn thời điểm công bố kết quả.");
    if (audience === "students" && !config.targetStudentIds.length) return setMessage("Chọn học sinh nhận bài.");
    if (config.audienceType === "selected_groups" && !config.targetGroupIds.length) return setMessage("Chọn nhóm học tập.");
    if (extensions.solutionVideoUrl && !/^https?:\/\//i.test(extensions.solutionVideoUrl)) return setMessage("Kiểm tra URL video lời giải.");
    setBusy(true); setMessage("");
    try {
      await save();
      const res = await fetch(`${api}/publish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "publish" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể giao bài.");
      router.replace(base);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không thể giao bài.");
    } finally { setBusy(false); }
  };
  const totalPoints = sumFractions(questions.map(questionScore));
  let warning = "";
  if(total) {
    try {
      const diff = subtractFractions(parse(total),totalPoints);
      if(diff.numerator !== "0") warning = (diff.numerator.startsWith("-")?"Vượt ":"Thiếu ")+decimal(diff,8).replace("-","")+" điểm. Hãy phân phối lại.";
    } catch { warning = "Tổng điểm không hợp lệ"; }
  }
  const tokens = quick?.trim().toUpperCase().split(/[\s,;]+/).filter(Boolean) ?? [];
  const numbered = tokens.every((token) => /^\d+[A-Z]$/.test(token));
  const entries = tokens.map((token, index) => {
    const number = numbered ? Number(token.slice(0, -1)) : index + 1;
    const q = questions[number - 1];
    const label = numbered ? token.slice(-1) : token;
    const option = q?.questionType === "single_choice" ? q.options.find((option) => option.label === label) : undefined;
    return { number, label, option };
  });
  const validQuick = entries.length > 0 && (numbered || entries.length === questions.length)
    && new Set(entries.map(({ number }) => number)).size === entries.length && entries.every(({ option }) => option);
  const warnings = ["warnings", "unclassifiedBlocks", "unmatchedOptionSets"].flatMap((key) => {
    const value = initialDraft.extractionMeta[key];
    return Array.isArray(value) ? value.map((entry) => typeof entry === "string" ? entry : String(entry.rawText ?? entry.reason ?? "")) : [];
  });
  const missing = questions.filter(unresolved).length;

  const renderGroup = (group: HydratedAssignmentDraft["readingGroups"][number]) => {
    const policy = config.groupShuffle?.[group.id];
    return <section key={group.id} className="space-y-2 border-b border-border pb-3">
      <div className="flex items-center justify-between gap-2">
        <strong>{group.title || "Đề bài chung"}</strong>
        <button className={button} disabled={Boolean(editing)} onClick={() => setEditing(group.id)}>Sửa đề bài chung</button>
      </div>
      {group.instructions && <p className="whitespace-pre-line font-medium">{group.instructions}</p>}
      {editing === group.id ? <InlineEditor key={group.id} doc={group.passageContent} onCancel={() => setEditing("")}
        onSave={(passageContent, passageText) => {
          setGroups((items) => items.map((item) => item.id === group.id ? { ...item, passageContent, passageText } : item));
          setEditing("");
        }} /> : <RichTextRenderer doc={group.passageContent} fallbackText={group.passageText} />}
      <div className="flex flex-wrap gap-2 text-xs">
        <Toggle text="Đảo câu trong nhóm" checked={policy?.questions ?? config.shuffleQuestions} change={(value) => shuffle(group.id, "questions", value)} />
        <Toggle text="Đảo phương án trong nhóm" checked={policy?.options ?? config.shuffleOptions} change={(value) => shuffle(group.id, "options", value)} />
      </div>
    </section>;
  };
  return <main data-workspace-panel className="h-full flex flex-col overflow-hidden bg-background text-sm text-foreground">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
      <nav aria-label="Đường dẫn" className="flex items-center gap-2">
        <button onClick={() => leave(base)}>Bài tập</button>
        <span>›</span><span>Tạo bài tập</span><span>›</span><strong>Kiểm tra đề</strong>
      </nav>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="text-xs text-muted-foreground">{status}</span>
        <button className={button} disabled={busy} onClick={() => step ? selectStep(step - 1) : leave(`${base}/create/import?draftId=${initialDraft.id}`)}>Quay lại</button>
        <button className={button} disabled={busy} onClick={() => void save().catch(() => {})}>Lưu nháp</button>
        <button className="rounded-md bg-primary px-4 py-1.5 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy}
          onClick={() => step === 2 ? void finish() : selectStep(step + 1)}>{step === 2 ? "Hoàn tất" : "Tiếp tục"}</button>
      </div>
    </header>
    {message && <div role="alert" className="flex justify-between bg-destructive/10 px-3 py-2 text-destructive">{message}
      <button onClick={() => setMessage("")}>Đóng</button></div>}
    <div className="grid grid-cols-2 border-b border-border md:hidden">
      <button className={button} aria-pressed={!mobile} onClick={() => setMobile(false)}>Xem đề</button>
      <button className={button} aria-pressed={mobile} onClick={() => setMobile(true)}>Cấu hình</button>
    </div>
    <div inert={busy} className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
      <section aria-label="Xem đề" className={`min-h-0 min-w-0 overflow-y-auto overscroll-contain md:block md:border-r md:border-border ${mobile ? "hidden" : ""}`}>
        <details open className="border-b border-amber-300 bg-amber-100 px-3 py-2 text-amber-950">
          <summary className="cursor-pointer font-semibold">Đánh giá kết quả tách câu</summary>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["Không hài lòng", "Chưa hài lòng nhưng tự xử lý được", "Tuyệt vời"].map((label) =>
              <button key={label} aria-pressed={rating === label} onClick={() => setRating(label)}
                className={`rounded-md border border-amber-400 px-2 py-1 text-xs ${rating === label ? "bg-amber-300" : "bg-white"}`}>{label}</button>)}
          </div>
        </details>
        <div className="space-y-3 p-3">
          {questions.map((q, index) => {
            const group = readingGroups.find((item) => item.id === q.readingGroupId);
            const first = group && questions.find((item) => item.readingGroupId === group.id)?.id === q.id;
            const label = typeof q.metadata.originalLabel === "string" ? q.metadata.originalLabel : "";
            return <Fragment key={q.id}>
              {first && renderGroup(group)}
              <article id={`review-question-${q.id}`} className={`space-y-1.5 border-b border-border pb-3 ${active === q.id ? "border-l-2 border-l-primary pl-2" : ""}`}>
                <div className="flex items-center justify-between">
                  <button className="font-semibold text-primary" onClick={() => choose(q.id, true)}>Câu {index + 1}</button>
                  <button className={button} disabled={Boolean(editing)} onClick={() => { setActive(q.id); setEditing(q.id); }}>Sửa</button>
                </div>
                {editing === q.id ? <>
                  <QuestionEditor question={q} draft={{ ...initialDraft, readingGroups }} onCancel={() => setEditing("")}
                    onSave={(value) => {
                      setQuestions((items) => {
                        if (value.readingGroupId === q.readingGroupId) return items.map((item) => item.id === q.id ? value : item);
                        const next = items.filter((item) => item.id !== q.id);
                        const end = value.readingGroupId ? next.map((item) => item.readingGroupId).lastIndexOf(value.readingGroupId) : -1;
                        next.splice(end < 0 ? next.length : end + 1, 0, value);
                        return next;
                      });
                      setEditing("");
                    }} />
                  <div className="flex flex-wrap gap-1.5">
                    {([-1, 1] as const).map((delta) => <button key={delta} className={button}
                      disabled={!questions[index + delta] || questions[index + delta].readingGroupId !== q.readingGroupId}
                      onClick={() => setQuestions((items) => {
                        const next = [...items];
                        [next[index], next[index + delta]] = [next[index + delta], next[index]];
                        return next;
                      })}>{delta < 0 ? "Di chuyển lên" : "Di chuyển xuống"}</button>)}
                    <button className={button} onClick={() => {
                      const id = crypto.randomUUID();
                      setQuestions((items) => [...items.slice(0, index + 1), { ...q, id,
                        options: q.options.map((option) => ({ ...option, id: crypto.randomUUID() })),
                      }, ...items.slice(index + 1)]);
                      setEditing(id); setActive(id);
                    }}>Nhân bản</button>
                    <button className={button} onClick={() => {
                      setQuestions((items) => items.filter((item) => item.id !== q.id)); setEditing("");
                    }}>Xóa câu</button>
                  </div>
                </> : <>
                  {label && (!q.promptText.trim() || q.promptText.trim() === label) ? <p>{label}:</p> :
                    <RichTextRenderer doc={q.promptJson} fallbackText={q.promptText} />}
                  {["single_choice", "multiple_choice", "true_false", "matching", "ordering"].includes(q.questionType) && q.options.map((option) =>
                    <div key={option.id} className={"flex min-h-10 overflow-hidden rounded-md border " + (option.isCorrect ? "border-blue-400 bg-blue-50 dark:bg-blue-950/40" : "border-border")}>
                      <strong className="grid w-9 shrink-0 place-items-center bg-muted">{option.label}</strong>
                      <div className="min-w-0 flex-1 p-2"><RichTextRenderer doc={option.contentJson} fallbackText={option.contentText} /></div>
                      {option.isCorrect && <span aria-label="Đáp án đúng" className="grid place-items-center border-l border-blue-400 bg-blue-100 px-2 text-blue-700 dark:bg-blue-900 dark:text-blue-100"><Check size={17} /></span>}
                    </div>)}
                </>}
                {unresolved(q) && <p className="text-xs text-amber-700 dark:text-amber-300">Cần xác nhận đáp án.</p>}
                {Array.isArray(q.metadata.warnings) && q.metadata.warnings.length > 0 &&
                  <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Cảnh báo tách câu</summary>
                    <ul>{q.metadata.warnings.map((warning, i) => <li key={i}>{String(warning)}</li>)}</ul></details>}
                {editing === `explanation-${q.id}` ? <InlineEditor key={q.id} doc={q.explanationJson} onCancel={() => setEditing("")}
                  onSave={(explanationJson, explanationText) => {
                    update({ ...q, explanationJson, explanationText, explanationSource: "manual" }); setEditing("");
                  }} /> : q.explanationJson || q.explanationText ? <details open className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-950">
                    <summary className="cursor-pointer font-medium">Giải thích</summary>
                    <div className="flex items-start justify-between gap-2 pt-1">
                      <RichTextRenderer doc={q.explanationJson} fallbackText={q.explanationText} />
                      <button className="rounded border border-amber-400 px-2 py-1 disabled:opacity-50" disabled={Boolean(editing)} onClick={() => setEditing(`explanation-${q.id}`)}>Sửa</button>
                    </div>
                  </details> : <button className="text-xs text-primary disabled:opacity-50" disabled={Boolean(editing)} onClick={() => setEditing(`explanation-${q.id}`)}>+ Thêm giải thích</button>}
              </article>
            </Fragment>;
          })}
          {readingGroups.filter((group) => !questions.some((q) => q.readingGroupId === group.id)).map(renderGroup)}
          <div className="flex gap-2">
            <button className={button} disabled={Boolean(editing)} onClick={add}>Thêm câu hỏi</button>
            <button className={button} disabled={Boolean(editing)} onClick={() => {
              const id = crypto.randomUUID();
              setGroups((items) => [...items, { id, title: `Đề bài chung ${items.length + 1}`, instructions: null,
                passageType: "comprehension", passageContent: empty, passageText: "", passageMedia: [], orderIndex: items.length, sourcePage: null }]);
              setEditing(id);
            }}>Thêm nhóm đề chung</button>
          </div>
        </div>
      </section>
      <section aria-label="Cấu hình" className={`min-h-0 min-w-0 flex-col md:flex ${mobile ? "flex" : "hidden"}`}>
        <nav aria-label="Các bước kiểm tra đề" className="grid shrink-0 grid-cols-3 border-b border-border bg-muted">
          {["Đáp án", "Mở rộng", "Thông tin bài tập"].map((name, index) =>
            <button key={name} aria-current={step === index ? "step" : undefined}
              className={`px-1 py-2 text-xs font-semibold ${step === index ? "bg-primary text-primary-foreground" : ""}`}
              onClick={() => selectStep(index)}>{index + 1}. {name}</button>)}
        </nav>
        {step === 0 && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-primary/10 p-2 text-xs">
          <strong>{questions.length} câu</strong>
          <label className="flex items-center gap-1">Tổng điểm
            <input className={`${field} max-w-20`} inputMode="decimal" placeholder={decimal(totalPoints)}
              value={total} onChange={(event) => { const value=event.target.value; setTotal(value); setQuestions(items=>items.map(q=>({...q,scoreTarget:value}))); }} />
          </label>
          <button className={button} disabled={Boolean(editing) || !questions.length || !(Number(total.replace(",", ".")) >= questions.length / 10 ** 10) || Number(total.replace(",", ".")) > 100000}
            onClick={() => {
              try {
                const scores=distributeScores(parse(total),questions);
                setQuestions(questions.map((q,i)=>({...q,exactScore:scores[i],scoreTarget:total,points:Number(decimal(scores[i],10))})));
                setMessage("");
              } catch { setMessage("Kiểm tra tổng điểm, trọng số và các câu đã khóa."); }
            }}>{questions.some(q=>q.weight && q.weight!=="1")?"Chia theo trọng số":"Chia đều"}</button>
          {warning && <span role="alert" className="text-red-600">{warning}</span>}
          <div className="ml-auto flex flex-wrap gap-1">
            <button className={button} aria-expanded={quick !== null} onClick={() => setQuick(quick === null ? "" : null)}>Nhập nhanh</button>
            <button className={button} onClick={() => selectStep(2)}>Ngẫu nhiên</button>
            <button className={button} aria-expanded={notes} onClick={() => setNotes(!notes)}>Lưu ý{missing ? ` (${missing})` : ""}</button>
          </div>
        </div>}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          <div hidden={step !== 0}>
            {(notes || warnings.length > 0) && <details open={notes || undefined} className="mb-2 rounded-md border border-amber-300 p-2 text-xs">
              <summary className="cursor-pointer">{missing} câu cần xác nhận đáp án · {readingGroups.length} nhóm đề chung</summary>
              <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
            </details>}
            {quick !== null && <div className="mb-2 space-y-2 rounded-md border border-border p-2">
              <label className="block">Nhập đáp án nhanh
                <textarea className={field} placeholder="A B C D hoặc 1A 2B 3C" value={quick} onChange={(event) => setQuick(event.target.value)} />
              </label>
              <p className="text-xs">{entries.map(({ number, label, option }) => `Câu ${number}: ${label}${option ? "" : " (không hợp lệ)"}`).join(" · ")}</p>
              {entries.length > 0 && !validQuick && <p className="text-xs text-destructive">Kiểm tra số lượng, số câu và phương án.</p>}
              <button className={button} disabled={!validQuick || Boolean(editing)} onClick={() => {
                const ids = new Map(entries.map(({ number, option }) => [number, option!.id]));
                setQuestions((items) => items.map((q, index) => ids.has(index + 1) ? setAnswer(q, [ids.get(index + 1)!]) : q));
                setQuick(null);
              }}>Áp dụng đáp án</button>
            </div>}
            <div className="@container">
              <div className="grid gap-2 @min-[360px]:grid-cols-2 @min-[630px]:grid-cols-3">
                {questions.map((q, index) => <article key={q.id} id={`review-card-${q.id}`}
                  className={`space-y-1.5 rounded-md border p-2 text-xs ${active === q.id ? "border-primary bg-primary/10" : "border-border bg-muted/50"}`}>
                  <button className="font-semibold text-primary" onClick={() => choose(q.id, false)}>Câu {index + 1}</button>
                  <fieldset disabled={editing === q.id} className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-1.5">
                    <span>Loại</span><TypeField q={q} update={update} />
                    <span>Đáp án</span><Answer q={q} update={update} />
                    <label htmlFor={`points-${q.id}`}>Điểm</label>
                    <input key={q.points} id={`points-${q.id}`} className={field} inputMode="decimal"
                      defaultValue={decimal(questionScore(q),4)} title={questionScore(q).numerator+"/"+questionScore(q).denominator} onBlur={(event)=>{
                        const raw=event.target.value;
                        if(raw===decimal(questionScore(q),4)) return;
                        try {
                          const exactScore=parse(raw);
                          if(BigInt(exactScore.numerator)>0) return update({...q,points:Number(decimal(exactScore,10)),exactScore});
                        } catch { setMessage("Điểm không hợp lệ"); }
                        event.target.value=decimal(questionScore(q),4);
                      }} />
                    <label>Khóa <input type="checkbox" checked={!!q.locked} onChange={e=>update({...q,locked:e.target.checked})}/></label>
                    <input aria-label="Trọng số" placeholder="Trọng số" className={field} inputMode="decimal" value={q.weight??""} onChange={e=>update({...q,weight:e.target.value})}/>
                    <label htmlFor={`video-${q.id}`}>Video lời giải</label>
                    <input id={`video-${q.id}`} type="url" className={field} value={String(q.metadata.solutionVideoUrl ?? "")}
                      onChange={(event) => update({ ...q, metadata: { ...q.metadata, solutionVideoUrl: event.target.value } })} />
                    <span>Gợi ý</span>
                    <details><summary className="cursor-pointer text-primary">Chỉnh sửa</summary>
                      {(["text", "image", "audio", "video"] as const).map((kind, i) => {
                        const hints = (q.metadata.reviewHints ?? {}) as Record<string, string>;
                        return <label key={kind} className="my-1 block">{["Văn bản", "URL ảnh", "URL audio", "URL video"][i]}
                          <input className={field} value={hints[kind] ?? ""} onChange={(event) => update({
                            ...q, metadata: { ...q.metadata, reviewHints: { ...hints, [kind]: event.target.value } },
                          })} /></label>;
                      })}
                    </details>
                  </fieldset>
                </article>)}
              </div>
            </div>
          </div>
          <div hidden={step !== 1}>
            <Extensions classCode={classCode} value={extensions} groups={readingGroups} change={setExtensions} onError={setMessage} />
          </div>
          <div hidden={step !== 2} className="space-y-3 p-2">
            <label className="block">Tên bài tập<input className={field} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <Toggle text="Mật khẩu bài tập" checked={config.passwordEnabled}
              change={(passwordEnabled) => {
                setConfig({ ...config, passwordEnabled, passwordSet: passwordEnabled && config.passwordSet });
                if (!passwordEnabled) setPassword("");
              }} />
            {config.passwordEnabled && <input aria-label="Mật khẩu bài tập" type="password" autoComplete="new-password"
              className={field} placeholder={config.passwordSet ? "Nhập để đổi mật khẩu" : "Nhập mật khẩu"}
              value={password} onChange={(event) => setPassword(event.target.value)} />}
            <div className="grid gap-2 sm:grid-cols-2">
              <DateField text="Thời gian bắt đầu" value={config.startsAt} change={(startsAt) => setConfig({ ...config, startsAt })} />
              <DateField text="Hạn chót nộp bài" value={config.dueAt} change={(dueAt) => setConfig({ ...config, dueAt })} />
              <label>Phân loại<select className={field} value={config.assignmentKind}
                onChange={(event) => setConfig({ ...config, assignmentKind: event.target.value as "assignment" | "exam" })}>
                <option value="assignment">Bài tập</option><option value="exam">Bài kiểm tra</option>
              </select></label>
              <label>Số lần làm bài<input type="number" min="1" className={field} value={config.maxAttempts}
                onChange={(event) => setConfig({ ...config, maxAttempts: Math.max(1, Number(event.target.value)) })} /></label>
            </div>
            <Toggle text="Giới hạn thời lượng" checked={config.isTimed} change={(isTimed) => setConfig({ ...config, isTimed })} />
            {config.isTimed && <label className="block">Thời lượng (phút)<input type="number" min="1" className={field} value={config.durationMinutes}
              onChange={(event) => setConfig({ ...config, durationMinutes: Math.max(1, Number(event.target.value)) })} /></label>}
            <label className="block">Quyền xem kết quả<select className={field} value={config.studentResultPermission}
              onChange={(event) => setConfig({ ...config, studentResultPermission: event.target.value as typeof config.studentResultPermission })}>
              <option value="none">Ẩn kết quả</option><option value="score_only">Chỉ điểm</option>
              <option value="score_and_answers">Điểm và đáp án</option><option value="score_answers_and_explanations">Điểm, đáp án và giải thích</option>
            </select></label>
            {!config.preventAnswerReview && ["score_and_answers","score_answers_and_explanations"].includes(config.studentResultPermission) ? <fieldset className="space-y-1">
              {Object.entries({chosen:"Phương án đã chọn",keys:"Đáp án đúng",status:"Trạng thái đúng/sai",...(config.studentResultPermission==="score_answers_and_explanations"?{explanation:"Giải thích từng câu",solution:"Lời giải toàn bài"}:{})}).map(([key,text])=><label className="block" key={key}>
              <input type="checkbox" checked={config.reviewPermissions?.[key]!==false} onChange={e=>setConfig({...config,reviewPermissions:{...config.reviewPermissions,[key]:e.target.checked}})}/> {text}</label>)}
            </fieldset>:null}
            <label className="block">Công bố kết quả<select className={field} value={config.resultReleaseMode}
              onChange={(event) => setConfig({ ...config, resultReleaseMode: event.target.value as typeof config.resultReleaseMode })}>
              <option value="immediate">Ngay sau khi nộp</option><option value="after_deadline">Sau hạn nộp</option><option value="scheduled">Theo lịch</option>
            </select></label>
            {config.resultReleaseMode === "scheduled" && <DateField text="Thời điểm công bố" value={config.resultReleaseAt}
              change={(resultReleaseAt) => setConfig({ ...config, resultReleaseAt })} />}
            <label className="block">Tính điểm bảng điểm<select className={field} value={config.scoringMethod}
              onChange={(event) => setConfig({ ...config, scoringMethod: event.target.value as typeof config.scoringMethod })}>
              <option value="highest">Điểm cao nhất</option><option value="first">Lần đầu</option><option value="latest">Lần cuối</option><option value="average">Điểm trung bình</option>
            </select></label>
            <label className="block">Đối tượng nhận bài<select className={field}
              value={audience}
              onChange={(event) => {
                const mode = event.target.value;
                setAudience(mode);
                setConfig({ ...config, audienceType: mode === "groups" ? "selected_groups" : "all_class",
                  targetGroupIds: [], targetStudentIds: [],
                });
              }}>
              <option value="class">Tất cả thành viên</option>
              <option value="groups" disabled={!studyGroups.length}>Nhóm học tập</option>
              <option value="students" disabled={!students.length}>Học sinh được chọn</option>
            </select></label>
            {config.audienceType === "selected_groups" && <select multiple aria-label="Nhóm học tập" className={field} value={config.targetGroupIds}
              onChange={(event) => setConfig({ ...config, targetGroupIds: Array.from(event.target.selectedOptions, (option) => option.value) })}>
              {studyGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>}
            {audience === "students" && <select multiple aria-label="Học sinh được chọn"
              className={field} value={config.targetStudentIds}
              onChange={(event) => setConfig({ ...config, targetStudentIds: Array.from(event.target.selectedOptions, (option) => option.value) })}>
              {students.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}
            </select>}
            <div className="flex flex-wrap gap-2">
              {([["shuffleQuestions", "Đảo câu toàn bài"], ["shuffleOptions", "Đảo phương án toàn bài"],
                ["preventAnswerReview", "Chặn xem lại đề"], ["fullscreenMonitoring", "Giám sát rời màn hình"]] as const).map(([key, text]) =>
                <Toggle key={key} text={text} checked={config[key]} change={(checked) => setConfig({ ...config, [key]: checked })} />)}
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>;
}

function Toggle({ text, checked, change }: { text: string; checked: boolean; change: (value: boolean) => void }) {
  return <label className="inline-flex items-center gap-2 rounded-md border border-border bg-muted px-2 py-1">
    <input type="checkbox" role="switch" checked={checked} onChange={(event) => change(event.target.checked)} />{text}
  </label>;
}

function DateField({ text, value, change }: { text: string; value: string | null; change: (value: string | null) => void }) {
  const date = value ? new Date(value) : null;
  const local = date && Number.isFinite(date.getTime())
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return <label className="block">{text}<input type="datetime-local" className={field} value={local}
    onChange={(event) => change(event.target.value ? new Date(event.target.value).toISOString() : null)} /></label>;
}

function Extensions({ classCode, value, groups, change, onError }: {
  classCode: string;
  value: HydratedAssignmentDraft["extensionsJson"];
  groups: HydratedAssignmentDraft["readingGroups"];
  change: React.Dispatch<React.SetStateAction<HydratedAssignmentDraft["extensionsJson"]>>;
  onError: (message: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const upload = async (files: File[], key: "solutionFiles" | "audioFiles", replaceId?: string) => {
    setUploading(true);
    onError("");
    try {
      for (const file of files) {
        const body = new FormData();
        body.set("file", file);
        body.set("parseQuestions", "false");
        const res = await fetch(`/api/teacher/classes/${classCode}/assignments/upload`, { method: "POST", body });
        const data = await res.json();
        if (!res.ok || !data.file) throw new Error(data.error || "Không thể tải tệp.");
        const entry = { ...data.file, id: crypto.randomUUID(), fileRole: key === "solutionFiles" ? "solution_file" : "listening_audio" };
        change((current) => ({ ...current, [key]: replaceId
          ? current[key].map((item) => item.id === replaceId ? { ...entry, readingGroupId: item.readingGroupId } : item) : [...current[key], entry] }));
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "Không thể tải tệp.");
    } finally { setUploading(false); }
  };
  return <div className="divide-y divide-border">
    {(["solutionFiles", "audioFiles"] as const).map((key) => {
      const audio = key === "audioFiles";
      const accept = audio ? ".mp3,.wav,.m4a,.ogg,.webm" : ".pdf,.doc,.docx,.png,.jpg,.jpeg";
      return <section key={key} className="space-y-2 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{audio ? "File nghe" : "Lời giải toàn bài"}</strong>
          <label className={button}>Thêm tệp<input className="sr-only" disabled={uploading} type="file" multiple accept={accept}
            onChange={(event) => { void upload(Array.from(event.target.files ?? []), key); event.target.value = ""; }} /></label>
        </div>
        {value[key].map((item, index) => <div key={item.id} className="space-y-1.5 rounded border border-border p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.signedUrl && !audio ? <a className="text-primary underline" href={item.signedUrl} target="_blank" rel="noreferrer">{item.fileName}</a> : <span>{item.fileName}</span>}
            <label className={button}>Thay tệp<input className="sr-only" disabled={uploading} type="file" accept={accept}
              onChange={(event) => { void upload(Array.from(event.target.files ?? []), key, item.id); event.target.value = ""; }} /></label>
            <button className={button} onClick={() => change((current) => ({ ...current, [key]: current[key].filter((file) => file.id !== item.id) }))}>Xóa</button>
            {audio && <button className={button} disabled={!index} onClick={() => change((current) => {
              const audioFiles = [...current.audioFiles];
              [audioFiles[index - 1], audioFiles[index]] = [audioFiles[index], audioFiles[index - 1]];
              return { ...current, audioFiles };
            })}>Đưa lên</button>}
          </div>
          {audio && <select aria-label="Phạm vi file nghe" className={field} value={item.readingGroupId ?? ""}
            onChange={(event) => change((current) => ({ ...current, audioFiles: current.audioFiles.map((file) =>
              file.id === item.id ? { ...file, readingGroupId: event.target.value || null } : file) }))}>
            <option value="">Toàn bài</option>
            {groups.map((group) => <option key={group.id} value={group.id}>{group.title}</option>)}
          </select>}
          {audio && item.signedUrl && <audio className="w-full" controls src={item.signedUrl} />}
        </div>)}
      </section>;
    })}
    <label className="block py-3 font-medium">Video lời giải toàn bài
      <input type="url" className={field} placeholder="https://" value={value.solutionVideoUrl ?? ""}
        onChange={(event) => change({ ...value, solutionVideoUrl: event.target.value || null })} />
    </label>
  </div>;
}
