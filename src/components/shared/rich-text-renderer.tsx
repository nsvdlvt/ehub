"use client";

import katex from "katex";
import type { RichTextDoc } from "@/types/database";

function renderMathText(text: string): string {
  // Replace block $$...$$ then inline $...$ safely
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const withBlock = escaped.replace(/\$\$([^$]+)\$\$/g, (_, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      });
    } catch {
      return expr;
    }
  });

  return withBlock.replace(/\$([^$\n]+)\$/g, (_, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
      });
    } catch {
      return expr;
    }
  });
}

function renderNode(node: Record<string, unknown>, key: string): React.ReactNode {
  const type = node.type as string;
  const content = Array.isArray(node.content)
    ? (node.content as Array<Record<string, unknown>>)
    : [];

  if (type === "text") {
    const raw = String(node.text ?? "");
    const marks = Array.isArray(node.marks)
      ? (node.marks as Array<{ type: string }>)
      : [];
    const hasMath = raw.includes("$");
    let element: React.ReactNode = hasMath ? (
      <span
        key={key}
        dangerouslySetInnerHTML={{ __html: renderMathText(raw) }}
      />
    ) : (
      raw
    );

    for (const mark of marks) {
      if (mark.type === "bold") element = <strong key={`${key}-b`}>{element}</strong>;
      else if (mark.type === "italic") element = <em key={`${key}-i`}>{element}</em>;
      else if (mark.type === "underline") element = <u key={`${key}-u`}>{element}</u>;
      else if (mark.type === "superscript") element = <sup key={`${key}-sup`}>{element}</sup>;
      else if (mark.type === "subscript") element = <sub key={`${key}-sub`}>{element}</sub>;
      else if (mark.type === "code")
        element = (
          <code key={`${key}-c`} className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
            {element}
          </code>
        );
    }
    return <span key={key}>{element}</span>;
  }

  if (type === "hardBreak") return <br key={key} />;

  if (type === "audio" || type === "video") {
    const src=(node.attrs as {src?:string}|undefined)?.src;
    if(!src || !/^https?:\/\//i.test(src)) return null;
    return type==="audio"?<audio key={key} controls preload="none" src={src}/>:<video key={key} className="max-h-80 max-w-full" controls preload="none" src={src}/>;
  }
  if (type === "image") {
    const attrs = (node.attrs ?? {}) as { src?: string; alt?: string };
    if (!attrs.src) return null;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={key}
        src={attrs.src}
        alt={attrs.alt ?? "Hình minh họa câu hỏi"}
        className="my-3 max-h-80 rounded-xl border border-border object-contain"
      />
    );
  }

  if (type === "bulletList") {
    return (
      <ul key={key} className="my-2 list-disc pl-6 space-y-1">
        {content.map((child, idx) => renderNode(child, `${key}-${idx}`))}
      </ul>
    );
  }

  if (type === "orderedList") {
    return (
      <ol key={key} className="my-2 list-decimal pl-6 space-y-1">
        {content.map((child, idx) => renderNode(child, `${key}-${idx}`))}
      </ol>
    );
  }

  if (type === "listItem") {
    return (
      <li key={key}>{content.map((child, idx) => renderNode(child, `${key}-${idx}`))}</li>
    );
  }

  if (type === "table") {
    return (
      <div key={key} className="my-3 overflow-x-auto">
        <table className="w-full border-collapse border border-border text-sm">
          <tbody>{content.map((child, idx) => renderNode(child, `${key}-${idx}`))}</tbody>
        </table>
      </div>
    );
  }

  if (type === "tableRow") {
    return (
      <tr key={key}>{content.map((child, idx) => renderNode(child, `${key}-${idx}`))}</tr>
    );
  }

  if (type === "tableHeader") {
    return (
      <th key={key} className="border border-border bg-muted px-3 py-2 text-left font-semibold">
        {content.map((child, idx) => renderNode(child, `${key}-${idx}`))}
      </th>
    );
  }

  if (type === "tableCell") {
    return (
      <td key={key} className="border border-border px-3 py-2">
        {content.map((child, idx) => renderNode(child, `${key}-${idx}`))}
      </td>
    );
  }

  if (type === "blockquote") {
    return (
      <blockquote key={key} className="my-2 border-l-4 border-primary/40 pl-4 italic text-muted-foreground">
        {content.map((child, idx) => renderNode(child, `${key}-${idx}`))}
      </blockquote>
    );
  }

  if (type === "heading") {
    return (
      <h4 key={key} className="my-2 text-base font-semibold">
        {content.map((child, idx) => renderNode(child, `${key}-${idx}`))}
      </h4>
    );
  }

  return (
    <p key={key} className="leading-relaxed [&:not(:last-child)]:mb-2">
      {content.length > 0
        ? content.map((child, idx) => renderNode(child, `${key}-${idx}`))
        : null}
    </p>
  );
}

export function RichTextRenderer({
  doc,
  fallbackText,
  className,
}: {
  doc?: RichTextDoc | null;
  fallbackText?: string;
  className?: string;
}) {
  if (!doc || !Array.isArray(doc.content) || doc.content.length === 0) {
    if (!fallbackText) return null;
    return (
      <div
        className={className}
        dangerouslySetInnerHTML={{ __html: renderMathText(fallbackText) }}
      />
    );
  }

  return (
    <div className={className}>
      {doc.content.map((node, idx) => renderNode(node, `node-${idx}`))}
    </div>
  );
}
