import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
  className?: string;
  repoBaseUrl?: string;
  repoWebBaseUrl?: string;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function isBlockedScheme(url: string, allowDataImage = false): boolean {
  let cleaned = "";
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code > 32) cleaned += url[i];
  }
  const normalized = cleaned.toLowerCase();
  const schemeMatch = normalized.match(/^([a-z][a-z0-9+.-]*):/);
  if (!schemeMatch) return false;
  const scheme = schemeMatch[1];
  if (allowDataImage && scheme === "data") {
    return !/^data:image\/(png|jpe?g|gif|webp|avif);/i.test(normalized);
  }
  return scheme !== "http" && scheme !== "https" && scheme !== "mailto";
}

function resolveUrl(url: string, base?: string, opts?: { isImage?: boolean }): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("#")) return trimmed;
  if (isBlockedScheme(trimmed, Boolean(opts?.isImage))) {
    return "";
  }
  if (
    /^https?:\/\//i.test(trimmed) ||
    /^mailto:/i.test(trimmed) ||
    (opts?.isImage && /^data:image\//i.test(trimmed))
  ) {
    return trimmed;
  }
  if (!base) return trimmed;
  const clean = trimmed.replace(/^\.\//, "").replace(/^\/+/, "");
  return `${base.replace(/\/+$/, "")}/${clean}`;
}

function isBadgeUrl(src: string): boolean {
  const lower = src.toLowerCase();
  return (
    lower.includes("shields.io") ||
    lower.includes("badge") ||
    lower.includes("codecov.io") ||
    lower.includes("travis-ci") ||
    lower.includes("github.com") && lower.includes("/workflows/")
  );
}

function extractAttr(tag: string, attr: string): string | undefined {
  const match = tag.match(new RegExp(`(?:^|\\s)${attr}\\s*=\\s*["']([^"']*)["']`, "i"));
  return match?.[1];
}

function renderHtmlImg(
  tag: string,
  repoBaseUrl?: string,
  key?: React.Key
): React.ReactNode {
  const rawSrc = extractAttr(tag, "src");
  if (!rawSrc) return null;
  const alt = extractAttr(tag, "alt") || "";
  const width = extractAttr(tag, "width");
  const height = extractAttr(tag, "height");
  const imgUrl = resolveUrl(rawSrc, repoBaseUrl, { isImage: true });
  if (!imgUrl) return null;
  const badge = isBadgeUrl(imgUrl);
  return (
    <img
      key={key}
      src={imgUrl}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      className={
        badge
          ? "h-5 w-auto inline-block align-middle mr-1.5 my-0.5"
          : "max-w-full rounded-xl my-1.5 inline-block"
      }
    />
  );
}

function renderInline(
  text: string,
  repoBaseUrl?: string,
  repoWebBaseUrl?: string
): React.ReactNode[] {
  // Match: [![alt](img)](href), ![alt](src), [label](href), `code`, **bold**, *italic*, ~~strike~~, <picture>...</picture>, <img ...>, <a ...>...</a>, <br/?>
  const tokenRegex =
    /(\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|<picture(?:\s+[^>]*)?>.*?<\/picture>|<img\s+[^>]*\/?>|<a\s+[^>]*>.*?<\/a>|<br\s*\/?>)/gi;

  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;

    // <br>
    if (/^<br\s*\/?>$/i.test(part)) {
      return <br key={idx} />;
    }

    // Linked image/badge: [![alt](img)](href)
    const linkedImg = part.match(/^\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)$/);
    if (linkedImg) {
      const [, alt, rawImg, rawHref] = linkedImg;
      const imgUrl = resolveUrl(rawImg.split(/\s+/)[0], repoBaseUrl, { isImage: true });
      const hrefUrl = resolveUrl(rawHref.split(/\s+/)[0], repoWebBaseUrl);
      if (!imgUrl) return null;
      const badge = isBadgeUrl(imgUrl);
      if (!hrefUrl) {
        return (
          <img
            key={idx}
            src={imgUrl}
            alt={alt}
            loading="lazy"
            className={badge ? "h-5 w-auto inline-block" : "max-w-full rounded-lg inline-block"}
          />
        );
      }
      return (
        <a
          key={idx}
          href={hrefUrl}
          target={hrefUrl.startsWith("#") ? undefined : "_blank"}
          rel={hrefUrl.startsWith("#") ? undefined : "noopener noreferrer"}
          className="inline-block align-middle mr-1.5 my-0.5 hover:opacity-85 transition-opacity"
        >
          <img
            src={imgUrl}
            alt={alt}
            loading="lazy"
            className={badge ? "h-5 w-auto inline-block" : "max-w-full rounded-lg inline-block"}
          />
        </a>
      );
    }

    // Image: ![alt](src)
    const imgMatch = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const [, alt, rawSrc] = imgMatch;
      const imgUrl = resolveUrl(rawSrc.split(/\s+/)[0], repoBaseUrl, { isImage: true });
      if (!imgUrl) return null;
      const badge = isBadgeUrl(imgUrl);
      return (
        <img
          key={idx}
          src={imgUrl}
          alt={alt}
          loading="lazy"
          className={
            badge
              ? "h-5 w-auto inline-block align-middle mr-1.5 my-0.5"
              : "max-w-full rounded-xl my-2 border border-zinc-900/[0.06] dark:border-white/[0.06] inline-block"
          }
        />
      );
    }

    // HTML <picture> tag -> render its <img>
    const pictureMatch = part.match(/^<picture(?:\s+[^>]*)?>(.*?)<\/picture>$/i);
    if (pictureMatch) {
      const imgTag = pictureMatch[1].match(/<img\s+[^>]*\/?>/i)?.[0];
      return imgTag ? renderHtmlImg(imgTag, repoBaseUrl, idx) : null;
    }

    // HTML <img> tag
    if (/^<img\s+/i.test(part)) {
      return renderHtmlImg(part, repoBaseUrl, idx);
    }

    // Markdown link: [label](href)
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, rawHref] = linkMatch;
      const hrefUrl = resolveUrl(rawHref.split(/\s+/)[0], repoWebBaseUrl);
      if (!hrefUrl) {
        return (
          <span key={idx} className="text-zinc-500 dark:text-zinc-400">
            {renderInline(label, repoBaseUrl, repoWebBaseUrl)}
          </span>
        );
      }
      const isAnchor = hrefUrl.startsWith("#");
      return (
        <a
          key={idx}
          href={hrefUrl}
          target={isAnchor ? undefined : "_blank"}
          rel={isAnchor ? undefined : "noopener noreferrer"}
          className="text-blue-600 dark:text-blue-400 hover:underline underline-offset-2 font-medium"
        >
          {renderInline(label, repoBaseUrl, repoWebBaseUrl)}
        </a>
      );
    }

    // HTML <a> tag
    const htmlLink = part.match(/^<a\s+([^>]+)>(.*?)<\/a>$/i);
    if (htmlLink) {
      const [, attrs, inner] = htmlLink;
      const rawHref = extractAttr(attrs, "href") || "#";
      const hrefUrl = resolveUrl(rawHref, repoWebBaseUrl);
      const cleanedInner = inner
        .replace(/<picture(?:\s+[^>]*)?>(.*?)<\/picture>/gi, (_, picInner) => {
          return picInner.match(/<img\s+[^>]*\/?>/i)?.[0] ?? "";
        })
        .replace(/<(?!img\b)[^>]+>/gi, "");
      if (!hrefUrl) {
        return (
          <span key={idx} className="text-zinc-500 dark:text-zinc-400">
            {renderInline(cleanedInner, repoBaseUrl, repoWebBaseUrl)}
          </span>
        );
      }
      const isAnchor = hrefUrl.startsWith("#");
      const hasImg = /<img\s+/i.test(cleanedInner);
      return (
        <a
          key={idx}
          href={hrefUrl}
          target={isAnchor ? undefined : "_blank"}
          rel={isAnchor ? undefined : "noopener noreferrer"}
          className={
            hasImg
              ? "inline-block align-middle mr-1.5 my-0.5 hover:opacity-85 transition-opacity"
              : "text-blue-600 dark:text-blue-400 hover:underline underline-offset-2 font-medium"
          }
        >
          {renderInline(cleanedInner, repoBaseUrl, repoWebBaseUrl)}
        </a>
      );
    }

    // Inline code
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[#ededf0] dark:bg-[#2a2a2e] text-blue-600 dark:text-blue-400 font-mono text-[0.84em] border border-zinc-900/[0.07] dark:border-white/[0.08]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    // Bold
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-zinc-900 dark:text-[#ececf1]">
          {part.slice(2, -2)}
        </strong>
      );
    }

    // Italic
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={idx} className="italic text-zinc-700 dark:text-zinc-300">
          {part.slice(1, -1)}
        </em>
      );
    }

    // Strikethrough
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <del key={idx} className="line-through text-zinc-400 dark:text-zinc-500">
          {part.slice(2, -2)}
        </del>
      );
    }

    return part;
  });
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3.5 rounded-xl overflow-hidden border border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#141416] text-[#ececf1] shadow-sm">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#1c1c1f] border-b border-white/[0.07] text-[11px] font-mono text-zinc-400">
        <span className="uppercase tracking-wider">{lang || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-white/[0.08] text-zinc-300 hover:text-white transition-colors"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function parseTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

const ALERT_STYLES: Record<string, { label: string; border: string; bg: string; title: string }> = {
  NOTE: {
    label: "Note",
    border: "border-blue-500",
    bg: "bg-blue-500/[0.06]",
    title: "text-blue-600 dark:text-blue-400",
  },
  TIP: {
    label: "Tip",
    border: "border-emerald-500",
    bg: "bg-emerald-500/[0.06]",
    title: "text-emerald-600 dark:text-emerald-400",
  },
  IMPORTANT: {
    label: "Important",
    border: "border-indigo-500",
    bg: "bg-indigo-500/[0.06]",
    title: "text-indigo-600 dark:text-indigo-400",
  },
  WARNING: {
    label: "Warning",
    border: "border-amber-500",
    bg: "bg-amber-500/[0.06]",
    title: "text-amber-600 dark:text-amber-400",
  },
  CAUTION: {
    label: "Caution",
    border: "border-rose-500",
    bg: "bg-rose-500/[0.06]",
    title: "text-rose-600 dark:text-rose-400",
  },
};

export const MarkdownRenderer = ({
  content,
  className = "",
  repoBaseUrl,
  repoWebBaseUrl,
}: MarkdownRendererProps) => {
  // Strip HTML comments before block parsing
  const cleanedContent = content.replace(/<!--[\s\S]*?-->/g, "");
  const blocks: React.ReactNode[] = [];
  const lines = cleanedContent.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(<CodeBlock key={`code-${i}`} lang={lang} code={codeLines.join("\n")} />);
      i++;
      continue;
    }

    // Collapsible <details> block
    if (/^<details/i.test(trimmed)) {
      const detailLines: string[] = [];
      let summaryText = "Details";
      i++;
      while (i < lines.length && !/^<\/details>/i.test(lines[i].trim())) {
        const innerLine = lines[i];
        const sumMatch = innerLine.match(/<summary[^>]*>(.*?)<\/summary>/i);
        if (sumMatch) {
          summaryText = sumMatch[1].replace(/<[^>]+>/g, "").trim();
        } else if (!/<\/?summary/i.test(innerLine)) {
          detailLines.push(innerLine);
        }
        i++;
      }
      blocks.push(
        <details
          key={`details-${i}`}
          className="my-3 rounded-xl border border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#fcfcfd] dark:bg-[#1c1c1f] px-4 py-2.5"
        >
          <summary className="cursor-pointer text-sm font-medium text-zinc-900 dark:text-[#ececf1] select-none">
            {summaryText}
          </summary>
          <div className="pt-2.5 mt-2 border-t border-zinc-900/[0.06] dark:border-white/[0.06]">
            <MarkdownRenderer
              content={detailLines.join("\n")}
              repoBaseUrl={repoBaseUrl}
              repoWebBaseUrl={repoWebBaseUrl}
            />
          </div>
        </details>
      );
      i++;
      continue;
    }

    // Skip standalone wrapper HTML tags like <div align="center">, </div>, <p align="center">, </p>
    if (/^<\/?(div|p|center|section|header|footer)(\s+[^>]*)?>$/i.test(trimmed)) {
      i++;
      continue;
    }

    // Single-line HTML headings <h1 ...>...</h1>
    const htmlHeading = trimmed.match(/^<(h[1-4])(?:\s+[^>]*)?>(.*?)<\/\1>$/i);
    if (htmlHeading) {
      const [, tag, inner] = htmlHeading;
      const cleanInner = inner.replace(/<[^>]+>/g, "");
      const id = slugify(cleanInner);
      const isCentered = /align\s*=\s*["']center["']/i.test(trimmed);
      const cls = isCentered ? "text-center " : "";
      if (tag.toLowerCase() === "h1") {
        blocks.push(
          <h1
            id={id}
            key={`h1-${i}`}
            className={`${cls}text-2xl font-bold text-zinc-900 dark:text-[#ececf1] mt-2 mb-4 pb-2.5 border-b border-zinc-900/[0.08] dark:border-white/[0.08]`}
          >
            {renderInline(cleanInner, repoBaseUrl, repoWebBaseUrl)}
          </h1>
        );
      } else {
        blocks.push(
          <h2
            id={id}
            key={`h2-${i}`}
            className={`${cls}text-lg font-semibold text-zinc-900 dark:text-[#ececf1] mt-7 mb-3 pb-2 border-b border-zinc-900/[0.08] dark:border-white/[0.08]`}
          >
            {renderInline(cleanInner, repoBaseUrl, repoWebBaseUrl)}
          </h2>
        );
      }
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr key={`hr-${i}`} className="my-5 border-zinc-900/[0.08] dark:border-white/[0.08]" />
      );
      i++;
      continue;
    }

    // GFM Table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const headers = parseTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`table-${i}`}
          className="my-4 overflow-x-auto rounded-xl border border-zinc-900/[0.08] dark:border-white/[0.08]"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#ededf0]/80 dark:bg-[#1c1c1f] border-b border-zinc-900/[0.08] dark:border-white/[0.08]">
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="px-3.5 py-2.5 font-semibold text-zinc-900 dark:text-[#ececf1]"
                  >
                    {renderInline(h, repoBaseUrl, repoWebBaseUrl)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-zinc-900/[0.02] dark:hover:bg-white/[0.02]">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2.5 text-zinc-700 dark:text-zinc-300">
                      {renderInline(row[cIdx] || "", repoBaseUrl, repoWebBaseUrl)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    if (line.startsWith("#### ")) {
      const text = line.slice(5);
      blocks.push(
        <h4
          id={slugify(text)}
          key={`h4-${i}`}
          className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1] mt-4 mb-1.5"
        >
          {renderInline(text, repoBaseUrl, repoWebBaseUrl)}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith("### ")) {
      const text = line.slice(4);
      blocks.push(
        <h3
          id={slugify(text)}
          key={`h3-${i}`}
          className="text-[15px] font-semibold text-zinc-900 dark:text-[#ececf1] mt-5 mb-2"
        >
          {renderInline(text, repoBaseUrl, repoWebBaseUrl)}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      const text = line.slice(3);
      blocks.push(
        <h2
          id={slugify(text)}
          key={`h2-${i}`}
          className="text-lg font-semibold text-zinc-900 dark:text-[#ececf1] mt-7 mb-3 pb-2 border-b border-zinc-900/[0.08] dark:border-white/[0.08]"
        >
          {renderInline(text, repoBaseUrl, repoWebBaseUrl)}
        </h2>
      );
      i++;
      continue;
    }
    if (line.startsWith("# ")) {
      const text = line.slice(2);
      blocks.push(
        <h1
          id={slugify(text)}
          key={`h1-${i}`}
          className="text-2xl font-bold text-zinc-900 dark:text-[#ececf1] mt-2 mb-4 pb-2.5 border-b border-zinc-900/[0.08] dark:border-white/[0.08]"
        >
          {renderInline(text, repoBaseUrl, repoWebBaseUrl)}
        </h1>
      );
      i++;
      continue;
    }

    // Multi-line Blockquote & GitHub Alerts
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const alertMatch = quoteLines[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);
      if (alertMatch) {
        const alertStyle = ALERT_STYLES[alertMatch[1].toUpperCase()];
        const body = quoteLines.slice(1).join(" ").trim();
        blocks.push(
          <div
            key={`alert-${i}`}
            className={`my-3.5 pl-3.5 pr-3 py-2.5 rounded-r-xl border-l-2 ${alertStyle.border} ${alertStyle.bg}`}
          >
            <div className={`text-xs font-semibold uppercase tracking-wider mb-1 ${alertStyle.title}`}>
              {alertStyle.label}
            </div>
            {body && (
              <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {renderInline(body, repoBaseUrl, repoWebBaseUrl)}
              </p>
            )}
          </div>
        );
      } else {
        blocks.push(
          <blockquote
            key={`bq-${i}`}
            className="my-3 pl-3.5 border-l-2 border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-400 text-sm leading-relaxed"
          >
            {renderInline(quoteLines.join(" "), repoBaseUrl, repoWebBaseUrl)}
          </blockquote>
        );
      }
      continue;
    }

    // Task list (- [ ] or - [x])
    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const tasks: { checked: boolean; text: string }[] = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (m) {
          tasks.push({ checked: m[1].toLowerCase() === "x", text: m[2] });
        }
        i++;
      }
      blocks.push(
        <ul key={`tasks-${i}`} className="my-2.5 space-y-1.5 pl-1">
          {tasks.map((task, idx) => (
            <li key={idx} className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              <span
                aria-hidden="true"
                className={`mt-1 w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${task.checked
                  ? "bg-blue-600 border-blue-600 text-white"
                  : "border-zinc-400 dark:border-zinc-600"
                  }`}
              >
                {task.checked && <Check size={10} strokeWidth={3} />}
              </span>
              <span className={task.checked ? "line-through text-zinc-400 dark:text-zinc-500" : ""}>
                {renderInline(task.text, repoBaseUrl, repoWebBaseUrl)}
              </span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2.5 space-y-1.5 pl-5 list-disc marker:text-zinc-400 dark:marker:text-zinc-500">
          {listItems.map((item, idx) => (
            <li key={idx} className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {renderInline(item, repoBaseUrl, repoWebBaseUrl)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2.5 space-y-1.5 pl-5 list-decimal marker:text-zinc-500 marker:font-medium">
          {listItems.map((item, idx) => (
            <li key={idx} className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {renderInline(item, repoBaseUrl, repoWebBaseUrl)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    if (trimmed === "") {
      i++;
      continue;
    }

    // Multi-line Paragraph (stop at blank line or any block marker)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !/^<\/?(details|div|p|center|h[1-4]|section)\b/i.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length === 0 && i < lines.length) {
      paraLines.push(lines[i].trim());
      i++;
    }

    const joined = paraLines.join(" ");
    // Strip any stray inline wrapper tags like <p align="center">...</p>
    const cleanPara = joined.replace(/<\/?(p|div|center|span)(\s+[^>]*)?>/gi, "").trim();
    if (cleanPara) {
      blocks.push(
        <p key={`p-${i}`} className="my-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-[1.7]">
          {renderInline(cleanPara, repoBaseUrl, repoWebBaseUrl)}
        </p>
      );
    }
  }

  return <div className={`space-y-0.5 ${className}`}>{blocks}</div>;
};
