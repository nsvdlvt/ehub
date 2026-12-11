import type { NormalizedDocumentBlock } from "@/features/imports/document-types";

/**
 * Parses UTF-8 / plain-text exam files into NormalizedDocumentBlock[],
 * preserving line breaks, tabs, and paragraph boundaries for adaptive analysis.
 */
export function parseTxtToBlocks(buffer: Buffer): NormalizedDocumentBlock[] {
  let raw = buffer.toString("utf8");
  // Strip UTF-8 BOM if present
  if (raw.charCodeAt(0) === 0xfeff) {
    raw = raw.slice(1);
  }

  const lines = raw.split(/\r?\n/);
  const blocks: NormalizedDocumentBlock[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Detect leading indentation in spaces/tabs
    const indentMatch = line.match(/^(\s+)/);
    const indentLeftTwips = indentMatch ? indentMatch[1].length * 120 : null;

    blocks.push({
      kind: "paragraph",
      blockIndex: blocks.length,
      pageNumber: 1,
      rawText: trimmed,
      runs: [{ text: trimmed }],
      images: [],
      indentLeftTwips,
    });
  }

  return blocks;
}
