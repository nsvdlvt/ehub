import JSZip from "jszip";
import type {
  DocumentImageAsset,
  DocumentRunStyle,
  NormalizedDocumentBlock,
  TableCellData,
} from "@/features/imports/document-types";

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function getTagText(xmlFragment: string, tagPattern: string): string {
  const re = new RegExp(`<${tagPattern}[^>]*>([\\s\\S]*?)<\\/${tagPattern}>`, "g");
  const out: string[] = [];
  for (const m of xmlFragment.matchAll(re)) {
    out.push(decodeXmlEntities(m[1]));
  }
  return out.join("");
}

function convertOmmlToLatex(ommlXml: string): string {
  // Recursively approximate common OMML math constructs cleanly into KaTeX
  let s = ommlXml;

  // Fractions: <m:f><m:num>...</m:num><m:den>...</m:den></m:f>
  s = s.replace(
    /<m:f\b[\s\S]*?<m:num>([\s\S]*?)<\/m:num>[\s\S]*?<m:den>([\s\S]*?)<\/m:den>[\s\S]*?<\/m:f>/g,
    (_, num: string, den: string) => {
      const n = getTagText(num, "m:t").trim() || "...";
      const d = getTagText(den, "m:t").trim() || "...";
      return `\\frac{${n}}{${d}}`;
    }
  );

  // Radicals: <m:rad>...<m:e>...</m:e></m:rad>
  s = s.replace(
    /<m:rad\b[\s\S]*?<m:e>([\s\S]*?)<\/m:e>[\s\S]*?<\/m:rad>/g,
    (_, inner: string) => `\\sqrt{${getTagText(inner, "m:t").trim()}}`
  );

  // Superscripts: <m:sSup><m:e>...</m:e><m:sup>...</m:sup></m:sSup>
  s = s.replace(
    /<m:sSup\b[\s\S]*?<m:e>([\s\S]*?)<\/m:e>[\s\S]*?<m:sup>([\s\S]*?)<\/m:sup>[\s\S]*?<\/m:sSup>/g,
    (_, base: string, sup: string) =>
      `${getTagText(base, "m:t").trim()}^{${getTagText(sup, "m:t").trim()}}`
  );

  // Subscripts: <m:sSub><m:e>...</m:e><m:sub>...</m:sub></m:sSub>
  s = s.replace(
    /<m:sSub\b[\s\S]*?<m:e>([\s\S]*?)<\/m:e>[\s\S]*?<m:sub>([\s\S]*?)<\/m:sub>[\s\S]*?<\/m:sSub>/g,
    (_, base: string, sub: string) =>
      `${getTagText(base, "m:t").trim()}_{${getTagText(sub, "m:t").trim()}}`
  );

  // Collect remaining <m:t> text alongside already converted LaTeX tokens
  const stripped = s
    .replace(/<m:t[^>]*>([\s\S]*?)<\/m:t>/g, (_, t: string) => decodeXmlEntities(t))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return stripped ? `$${stripped}$` : "";
}

function guessMimeFromExt(path: string): string {
  const ext = (path.split(".").pop() ?? "").toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "gif") return "image/gif";
  if (ext === "webp") return "image/webp";
  return "application/octet-stream";
}

function isNonDefaultColor(hex: string | null | undefined): boolean {
  if (!hex) return false;
  const clean = hex.replace("#", "").toUpperCase();
  if (!clean || clean === "AUTO" || clean === "000000" || clean === "FFFFFF" || clean === "0D0D0D" || clean === "111111" || clean === "222222" || clean === "333333") {
    return false;
  }
  return /^[0-9A-F]{6}$/.test(clean);
}

function xmlProperties(xml: string, tag: string): string {
  return xml.match(new RegExp(`<w:${tag}\\b[^>]*>([\\s\\S]*?)<\\/w:${tag}>`))?.[1] ?? "";
}

function xmlProperty(xml: string, tag: string, attribute = "val"): string | undefined {
  return xml.match(new RegExp(`<w:${tag}\\b[^>]*\\bw:${attribute}="([^"]+)"`))?.[1];
}

function readDocumentStyles(xml: string) {
  const styles = new Map<string, string>();
  let defaultParagraph = "";
  for (const match of xml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = match[1].match(/\bw:styleId="([^"]+)"/)?.[1];
    if (!id) continue;
    styles.set(id, match[2]);
    if (/\bw:type="paragraph"/.test(match[1]) && /\bw:default="(?:1|true)"/.test(match[1])) {
      defaultParagraph = id;
    }
  }
  const defaults = xmlProperties(xml, "docDefaults");
  return {
    defaultParagraph,
    defaultRunProperties: xmlProperties(xmlProperties(defaults, "rPrDefault"), "rPr"),
    defaultParagraphProperties: xmlProperties(xmlProperties(defaults, "pPrDefault"), "pPr"),
    resolve(id: string, propertyTag: string) {
      const properties: string[] = [];
      const visited = new Set<string>();
      while (id && !visited.has(id)) {
        visited.add(id);
        const style = styles.get(id) ?? "";
        properties.push(xmlProperties(style, propertyTag));
        id = xmlProperty(style, "basedOn") ?? "";
      }
      return properties.join("");
    },
  };
}

function readListTypes(xml: string) {
  const formats = new Map<string, "orderedList" | "bulletList">();
  for (const definition of xml.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) {
    const format = xmlProperty(definition[2], "numFmt");
    if (format && format !== "none") {
      formats.set(definition[1], format === "bullet" ? "bulletList" : "orderedList");
    }
  }
  const lists = new Map<string, "orderedList" | "bulletList">();
  for (const instance of xml.matchAll(/<w:num\b[^>]*w:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/g)) {
    const type = formats.get(xmlProperty(instance[2], "abstractNumId") ?? "");
    if (type) lists.set(instance[1], type);
  }
  return lists;
}

function parseParagraphXml(
  pXml: string,
  relsMap: Map<string, string>,
  mediaDataMap: Map<string, DocumentImageAsset>,
  extractImages: boolean,
  detectMath: boolean,
  pageNumber: number,
  styles: ReturnType<typeof readDocumentStyles>,
  lists: ReturnType<typeof readListTypes>,
  cellShading?: string
): NormalizedDocumentBlock | null {
  const runs: DocumentRunStyle[] = [];
  const images: DocumentImageAsset[] = [];

  const pPr = xmlProperties(pXml, "pPr");
  const styleName = xmlProperty(pPr, "pStyle") ?? null;
  const styleId = styleName ?? styles.defaultParagraph;
  const paragraphProperties = pPr + styles.resolve(styleId, "pPr") + styles.defaultParagraphProperties;
  const inheritedRunProperties = styles.resolve(styleId, "rPr") + styles.defaultRunProperties;
  const paragraphShading = xmlProperty(paragraphProperties, "shd", "fill") ?? cellShading;
  const normalizedShading = (fill: string | undefined) => fill && isNonDefaultColor(fill) ? `#${fill.toUpperCase()}` : null;
  const paragraphBackground = { shading: normalizedShading(paragraphShading) };
  const jcMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/);
  const rawJc = jcMatch?.[1]?.toLowerCase() ?? null;
  const alignment: NormalizedDocumentBlock["alignment"] =
    rawJc === "center" || rawJc === "right" || rawJc === "left"
      ? rawJc
      : rawJc === "both" || rawJc === "distribute"
        ? "justify"
        : null;
  const indMatch = pPr.match(/<w:ind\b[^>]*w:left="(\d+)"/);
  const indentLeftTwips = indMatch ? Number(indMatch[1]) : null;
  const listId = xmlProperty(xmlProperties(paragraphProperties, "numPr"), "numId");
  const isListItem = Boolean(listId && listId !== "0");
  const ilvlMatch = pPr.match(/<w:ilvl\b[^>]*w:val="(\d+)"/);
  const listLevel = ilvlMatch ? Number(ilvlMatch[1]) : null;

  // Tokenize runs (<w:r>...</w:r>) and math (<m:oMath>...</m:oMath>) in order
  const tokenRe = /(<w:r\b[\s\S]*?<\/w:r>|<m:oMath\b[\s\S]*?<\/m:oMath>)/g;
  for (const m of pXml.matchAll(tokenRe)) {
    const token = m[1];
    if (token.startsWith("<m:oMath")) {
      if (detectMath) {
        const latex = convertOmmlToLatex(token);
        if (latex) {
          runs.push({ text: latex, isMath: true, ...paragraphBackground });
        }
      } else {
        const plain = getTagText(token, "m:t");
        if (plain) runs.push({ text: plain, ...paragraphBackground });
      }
      continue;
    }

    const imageCount = images.length;
    // Extract images inside <w:drawing> / <a:blip r:embed="rId..."/>
    if (extractImages) {
      for (const imgMatch of token.matchAll(/r:embed="([^"]+)"/g)) {
        const relTarget = relsMap.get(imgMatch[1]);
        if (relTarget) {
          const asset = mediaDataMap.get(relTarget);
          if (asset) {
            images.push(asset);
          }
        }
      }
    }

    const rPr = xmlProperties(token, "rPr");
    const runStyle = xmlProperty(rPr, "rStyle") ?? "";
    const effectiveRunProperties = rPr + styles.resolve(runStyle, "rPr") + inheritedRunProperties;

    const bold = /<w:b(?:\s+w:val="(?:true|1)")?\s*\/>|<w:b\b(?![^>]*w:val="(?:false|0)")/.test(rPr);
    const italic = /<w:i(?:\s+w:val="(?:true|1)")?\s*\/>|<w:i\b(?![^>]*w:val="(?:false|0)")/.test(rPr);
    const underline = /<w:u\b(?![^>]*w:val="none")/.test(rPr);
    const fontColor = xmlProperty(effectiveRunProperties, "color");
    const colorHex = fontColor && isNonDefaultColor(fontColor) ? fontColor.toUpperCase() : null;
    const highlightValue = xmlProperty(effectiveRunProperties, "highlight")?.toLowerCase();
    const highlight = highlightValue === "none" ? null : highlightValue ?? null;
    const shdVal = normalizedShading(xmlProperty(effectiveRunProperties, "shd", "fill") ?? paragraphShading);
    const vertMatch = rPr.match(/<w:vertAlign\b[^>]*w:val="([^"]+)"/);
    const superscript = vertMatch?.[1] === "superscript";
    const subscript = vertMatch?.[1] === "subscript";
    const szMatch = rPr.match(/<w:sz\b[^>]*w:val="(\d+)"/);
    const fontSizePt = szMatch ? Number(szMatch[1]) / 2 : null;

    // Extract text pieces (<w:t>, <w:tab/>, <w:br/>)
    let textBuf = "";
    const textPieceRe = /(<w:t\b[^>]*>[\s\S]*?<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>)/g;
    for (const tp of token.matchAll(textPieceRe)) {
      const piece = tp[1];
      if (piece.startsWith("<w:tab")) {
        textBuf += "\t";
      } else if (piece.startsWith("<w:br")) {
        if (!/w:type="page"/.test(piece)) {
          textBuf += "\n";
        }
      } else {
        const inner = piece.replace(/^<w:t\b[^>]*>/, "").replace(/<\/w:t>$/, "");
        textBuf += decodeXmlEntities(inner);
      }
    }

    if (textBuf || images.length > imageCount) {
      let normalizedText = textBuf;
      if (detectMath && superscript && textBuf.trim()) {
        normalizedText = `$^{${textBuf.trim()}}$`;
      } else if (detectMath && subscript && textBuf.trim()) {
        normalizedText = `$_{${textBuf.trim()}}$`;
      }
      runs.push({
        text: normalizedText,
        bold,
        italic,
        underline,
        superscript,
        subscript,
        colorHex,
        highlight,
        shading: shdVal,
        fontSizePt,
      });
    }
  }

  const rawText = runs.map((r) => r.text).join("");
  if (!rawText.trim() && images.length === 0) return null;

  const fontSizes = runs
    .map((r) => r.fontSizePt)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const blockFontSize = fontSizes.length > 0 ? Math.max(...fontSizes) : null;

  return {
    kind: "paragraph",
    pageNumber,
    rawText,
    runs,
    images,
    styleName,
    alignment,
    indentLeftTwips,
    isListItem,
    listLevel,
    listId,
    listType: listId ? lists.get(listId) : undefined,
    fontSizePt: blockFontSize,
  };
}

export async function parseDocxToBlocks(
  buffer: Buffer,
  options: { extractImagesAndTables?: boolean; detectMath?: boolean } = {}
): Promise<NormalizedDocumentBlock[]> {
  const extractImagesAndTables = options.extractImagesAndTables ?? true;
  const detectMath = options.detectMath ?? true;

  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Tệp DOCX không hợp lệ (thiếu word/document.xml)");
  }

  const docXml = await docFile.async("string");
  const styles = readDocumentStyles(await zip.file("word/styles.xml")?.async("string") ?? "");
  const lists = readListTypes(await zip.file("word/numbering.xml")?.async("string") ?? "");
  const relsFile = zip.file("word/_rels/document.xml.rels");
  const relsMap = new Map<string, string>();
  const mediaDataMap = new Map<string, DocumentImageAsset>();

  if (relsFile && extractImagesAndTables) {
    const relsXml = await relsFile.async("string");
    for (const m of relsXml.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
      const id = m[1];
      const target = m[2].replace(/^\/?/, "");
      const zipPath = target.startsWith("word/") ? target : `word/${target}`;
      relsMap.set(id, zipPath);
    }

    for (const zipPath of relsMap.values()) {
      if (mediaDataMap.has(zipPath)) continue;
      const mediaFile = zip.file(zipPath);
      if (mediaFile) {
        const mimeType = guessMimeFromExt(zipPath);
        if (mimeType.startsWith("image/")) {
          const b64 = await mediaFile.async("base64");
          mediaDataMap.set(zipPath, {
            fileName: zipPath.split("/").pop() ?? "image.png",
            mimeType,
            dataUrl: `data:${mimeType};base64,${b64}`,
          });
        }
      }
    }
  }

  const bodyMatch = docXml.match(/<w:body>([\s\S]*)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  const blocks: NormalizedDocumentBlock[] = [];
  let currentPage = 1;
  // Top-level paragraphs and tables in document order
  const bodyTokenRe = /(<w:p\b[\s\S]*?<\/w:p>|<w:tbl\b[\s\S]*?<\/w:tbl>)/g;

  for (const m of bodyXml.matchAll(bodyTokenRe)) {
    const chunk = m[1];
    if (/<w:br\b[^>]*w:type="page"|<w:lastRenderedPageBreak\b/.test(chunk)) {
      // Page break inside chunk advances page counter for subsequent blocks
      if (blocks.length > 0) currentPage += 1;
    }
    if (chunk.startsWith("<w:tbl")) {
      const tableImages: DocumentImageAsset[] = [];
      const tableRows: string[][] = [];
      const tableStyledRows: TableCellData[][] = [];
      for (const tr of chunk.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
        const rowCells: string[] = [];
        const styledCells: TableCellData[] = [];
        for (const tc of tr[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)) {
          const cellShading = xmlProperty(xmlProperties(tc[0], "tcPr"), "shd", "fill");
          const cellPars: string[] = [];
          const cellRuns: DocumentRunStyle[] = [];
          for (const cp of tc[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)) {
            const pBlock = parseParagraphXml(
              cp[0],
              relsMap,
              mediaDataMap,
              extractImagesAndTables,
              detectMath,
              currentPage,
              styles,
              lists,
              cellShading
            );
            if (pBlock) tableImages.push(...pBlock.images);
            if (pBlock?.rawText) {
              if (cellRuns.length > 0) cellRuns.push({ text: "\n" });
              cellPars.push(pBlock.rawText);
              cellRuns.push(...pBlock.runs);
            }
          }
          const joined = cellPars.join("\n");
          rowCells.push(joined);
          styledCells.push({ text: joined, runs: cellRuns });
        }
        if (rowCells.some((cell) => cell.trim())) {
          tableRows.push(rowCells);
          tableStyledRows.push(styledCells);
        }
      }
      if (tableRows.length > 0 || tableImages.length > 0) {
        const rawText = tableRows.map((r) => r.join(" | ")).join("\n");
        if (extractImagesAndTables) {
          blocks.push({
            kind: "table",
            blockIndex: blocks.length,
            pageNumber: currentPage,
            rawText,
            runs: [{ text: rawText }],
            images: tableImages,
            tableRows,
            tableStyledRows,
          });
        } else {
          blocks.push({
            kind: "paragraph",
            blockIndex: blocks.length,
            pageNumber: currentPage,
            rawText,
            runs: [{ text: rawText }],
            images: [],
            tableRows,
            tableStyledRows,
          });
        }
      }
    } else {
      const parsedP = parseParagraphXml(
        chunk,
        relsMap,
        mediaDataMap,
        extractImagesAndTables,
        detectMath,
        currentPage,
        styles,
        lists
      );
      if (parsedP) {
        parsedP.blockIndex = blocks.length;
        blocks.push(parsedP);
      }
    }
  }

  return blocks;
}
