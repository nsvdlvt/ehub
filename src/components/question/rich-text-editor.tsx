"use client";

import { useEffect, useState } from "react";
import { Mark, useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import katex from "katex";
import {
  Bold,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Sigma,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";

const SuperscriptMark = Mark.create({
  name: "superscript",
  parseHTML() {
    return [{ tag: "sup" }];
  },
  renderHTML() {
    return ["sup", 0];
  },
});

const SubscriptMark = Mark.create({
  name: "subscript",
  parseHTML() {
    return [{ tag: "sub" }];
  },
  renderHTML() {
    return ["sub", 0];
  },
});
import { Button } from "@/components/ui/button";
import type { RichTextDoc } from "@/types/database";
import { cn } from "@/lib/utils/cn";

interface RichTextEditorProps {
  value: RichTextDoc;
  onChange: (doc: RichTextDoc, plainText: string) => void;
  placeholder?: string;
  compact?: boolean;
  className?: string;
}

const MATH_SNIPPETS: Array<{ label: string; tex: string }> = [
  { label: "Phân số", tex: "\\frac{a}{b}" },
  { label: "Căn bậc 2", tex: "\\sqrt{x}" },
  { label: "Mũ xⁿ", tex: "x^{n}" },
  { label: "Chỉ số xᵢ", tex: "x_{i}" },
  { label: "Tổng Σ", tex: "\\sum_{i=1}^{n}" },
  { label: "Tích phân ∫", tex: "\\int_{a}^{b}" },
  { label: "π", tex: "\\pi" },
  { label: "≤", tex: "\\le" },
  { label: "≥", tex: "\\ge" },
  { label: "≠", tex: "\\neq" },
  { label: "∞", tex: "\\infty" },
  { label: "°", tex: "^{\\circ}" },
];

export function RichTextEditor({
  value,
  onChange,
  placeholder = "Nhập nội dung câu hỏi... Dán trực tiếp từ Word, dùng $x^2 + y^2 = r^2$ cho công thức cùng dòng hoặc $$...$$ cho công thức khối.",
  compact = false,
  className,
}: RichTextEditorProps) {
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [formulaInput, setFormulaInput] = useState("");
  const [showImageBar, setShowImageBar] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState("");

  const editor = useEditor({
    extensions: [
      StarterKit,
      SuperscriptMark,
      SubscriptMark,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Image,
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    immediatelyRender: false,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getJSON() as RichTextDoc, ed.getText());
    },
  });

  useEffect(() => {
    if (!editor) return;
    const currentText = JSON.stringify(editor.getJSON());
    const nextText = JSON.stringify(value);
    if (currentText !== nextText && !editor.isFocused) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) {
    return (
      <div className="min-h-[110px] rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
        Đang tải trình soạn thảo...
      </div>
    );
  }

  const insertFormula = () => {
    if (!formulaInput.trim()) return;
    editor.chain().focus().insertContent(` $${formulaInput.trim()}$ `).run();
    setFormulaInput("");
    setShowFormulaModal(false);
  };

  const insertImageByUrl = () => {
    if (!imageUrlInput.trim()) return;
    editor.chain().focus().setImage({ src: imageUrlInput.trim() }).run();
    setImageUrlInput("");
    setShowImageBar(false);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run();
        setShowImageBar(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  let formulaPreviewHtml = "";
  if (showFormulaModal && formulaInput.trim()) {
    try {
      formulaPreviewHtml = katex.renderToString(formulaInput.trim(), {
        displayMode: false,
        throwOnError: false,
      });
    } catch {
      formulaPreviewHtml = "";
    }
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-input bg-card focus-within:ring-2 focus-within:ring-ring",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/40 px-2 py-1.5">
        <Button
          type="button"
          variant={editor.isActive("bold") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="In đậm"
        >
          <Bold className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("italic") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="In nghiêng"
        >
          <Italic className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("underline") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Gạch chân"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("superscript") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleMark("superscript").run()}
          title="Chỉ số trên (x²)"
        >
          <SuperscriptIcon className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("subscript") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleMark("subscript").run()}
          title="Chỉ số dưới (x₂)"
        >
          <SubscriptIcon className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("bulletList") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Danh sách gạch đầu dòng"
        >
          <List className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("orderedList") ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Danh sách đánh số"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={showImageBar ? "secondary" : "ghost"}
          size="icon"
          className="h-7 w-7"
          onClick={() => setShowImageBar((prev) => !prev)}
          title="Chèn hình ảnh"
        >
          <ImagePlus className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
              .run()
          }
          title="Chèn bảng 2x2"
        >
          <TableIcon className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant={showFormulaModal ? "secondary" : "ghost"}
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setShowFormulaModal((prev) => !prev)}
          title="Chèn công thức toán KaTeX"
        >
          <Sigma className="h-3.5 w-3.5" />
          Công thức
        </Button>
        <div className="ml-auto flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
            title="Hoàn tác (Undo)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
            title="Làm lại (Redo)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {showImageBar ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-3 py-2">
          <input
            type="url"
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="Dán URL hình ảnh (https://...) hoặc tải ảnh từ máy"
            className="flex-1 min-w-[200px] rounded-lg border border-input bg-card px-2.5 py-1 text-xs focus:outline-none"
          />
          <Button type="button" size="sm" variant="secondary" onClick={insertImageByUrl}>
            Chèn URL
          </Button>
          <label className="cursor-pointer rounded-lg border border-input bg-card px-2.5 py-1 text-xs font-medium hover:bg-secondary">
            Chọn ảnh từ máy
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={handleImageUpload}
            />
          </label>
        </div>
      ) : null}

      {showFormulaModal ? (
        <div className="space-y-2 border-b border-border bg-muted/20 px-3 py-2">
          <div className="flex flex-wrap gap-1">
            {MATH_SNIPPETS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setFormulaInput((prev) => `${prev}${prev ? " " : ""}${s.tex}`)}
                className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium hover:bg-secondary"
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={formulaInput}
              onChange={(e) => setFormulaInput(e.target.value)}
              placeholder="vd: \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
              className="flex-1 min-w-[200px] rounded-lg border border-input bg-card px-2.5 py-1 text-xs font-mono focus:outline-none"
            />
            <Button type="button" size="sm" onClick={insertFormula}>
              Chèn KaTeX
            </Button>
          </div>
          {formulaPreviewHtml ? (
            <div className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm">
              <span className="mr-2 text-[11px] text-muted-foreground">Xem trước:</span>
              <span dangerouslySetInnerHTML={{ __html: formulaPreviewHtml }} />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={cn("px-3.5 py-2.5 text-sm", compact && "[&_.ProseMirror]:min-h-[64px]")}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
