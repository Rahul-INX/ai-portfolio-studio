import { createElement, type ReactNode } from "react";
import Image from "next/image";

function safeHref(value: string) {
  if (/^https?:\/\//i.test(value) || /^mailto:/i.test(value)) return value;
  return value.startsWith("/") && !value.startsWith("//") ? value : null;
}

function safeImageSrc(value: string) {
  const source = value.trim();
  const media = source.match(/^\/?api\/media\/([a-z0-9_-]+)(\?variant=optimized)?$/i);
  if (media) return `/api/media/${media[1]}${media[2] ?? ""}`;
  try {
    const url = new URL(source);
    if (url.protocol === "https:") return url.href;
  } catch {}
  return null;
}

function inlineMarkdown(source: string): ReactNode[] {
  const token = /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|\*\*.+?\*\*|__.+?__|~~.+?~~|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
  return source.split(token).filter(Boolean).map((part, index) => {
    const link = part.match(/^(!?)\[([^\]]*)\]\(([^)]+)\)$/);
    if (link) {
      const href = link[1] ? safeImageSrc(link[3]) : safeHref(link[3]);
      if (!href) return <span key={index}>{link[2]}</span>;
      if (link[1]) return <details key={index} className="inline-block max-w-full"><summary className="list-none cursor-zoom-in"><Image src={href} alt="Portfolio media" width={960} height={540} unoptimized className="inline-block max-h-72 max-w-full rounded-md object-contain" /></summary><Image src={href} alt="" aria-hidden width={1920} height={1080} unoptimized className="mt-2 max-h-[80vh] max-w-full rounded-md object-contain" /></details>;
      const external = /^https?:\/\//i.test(href);
      return <a key={index} href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined} className="text-[var(--accent)] underline decoration-[var(--accent)] underline-offset-2 hover:decoration-2">{inlineMarkdown(link[2])}</a>;
    }
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) return <strong key={index} className="font-semibold text-[var(--foreground)]">{inlineMarkdown(part.slice(2, -2))}</strong>;
    if (part.startsWith("~~") && part.endsWith("~~")) return <del key={index}>{part.slice(2, -2)}</del>;
    if (part.startsWith("`")) return <code key={index} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.9em] dark:bg-white/10">{part.slice(1, -1)}</code>;
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) return <em key={index}>{part.slice(1, -1)}</em>;
    return part;
  });
}

function listItem(line: string) {
  const match = line.match(/^\s*(?:([-+*])\s+|(\d+)[.)]\s+)(.*)$/);
  return match ? { kind: match[2] ? "ordered" : "unordered", content: match[3] } : null;
}

function startsBlock(line: string) {
  return /^\s*(?:#{1,6}\s|```|~~~|>\s?|(?:[-+*]|\d+[.)])\s|(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(line);
}

export function MarkdownText({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];

  for (let index = 0; index < lines.length;) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }

    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      const Heading = `h${Math.min(6, heading[1].length + 2)}` as "h3" | "h4" | "h5" | "h6";
      blocks.push(createElement(Heading, { key: index, className: "font-semibold leading-snug text-[var(--foreground)]" }, inlineMarkdown(heading[2])));
      index += 1;
      continue;
    }

    if (/^(?:```|~~~)/.test(line)) {
      const fence = line.slice(0, 3);
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith(fence)) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      blocks.push(<pre key={index} className="overflow-x-auto rounded-md bg-black/5 p-3 font-mono text-[0.9em] dark:bg-white/10"><code>{code.join("\n")}</code></pre>);
      continue;
    }

    const firstItem = listItem(lines[index]);
    if (firstItem) {
      const items: string[] = [];
      const kind = firstItem.kind;
      while (index < lines.length) {
        const item = listItem(lines[index]);
        if (!item || item.kind !== kind) break;
        items.push(item.content);
        index += 1;
      }
      const List = kind === "ordered" ? "ol" : "ul";
      blocks.push(createElement(List, { key: index, className: `${kind === "ordered" ? "list-decimal" : "list-disc"} space-y-1 pl-5 marker:text-[var(--accent)]` }, items.map((item, itemIndex) => <li key={itemIndex} className="pl-1">{inlineMarkdown(item)}</li>)));
      continue;
    }

    if (line.startsWith(">")) {
      const quote: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) quote.push(lines[index++].trim().replace(/^>\s?/, ""));
      blocks.push(<blockquote key={index} className="border-l-2 border-[var(--accent)] pl-3 text-[var(--muted)]"><p>{inlineMarkdown(quote.join(" "))}</p></blockquote>);
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(<hr key={index} className="border-[var(--line)]" />);
      index += 1;
      continue;
    }

    const image = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (image) {
      const href = safeImageSrc(image[2]);
      if (href) blocks.push(
        <figure key={index} className="my-2 rounded-md border hairline">
          <details>
            <summary className="list-none cursor-zoom-in"><Image src={href} alt="Portfolio media" width={960} height={540} unoptimized className="max-h-72 w-full object-contain" /></summary>
            <Image src={href} alt="" aria-hidden width={1920} height={1080} unoptimized className="max-h-[80vh] w-full object-contain" />
          </details>
          <figcaption className="px-3 py-2 text-xs leading-5 text-[var(--muted)]">{image[1]}</figcaption>
        </figure>
      );
      index += 1;
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !startsBlock(lines[index])) paragraph.push(lines[index++].trim());
    blocks.push(<p key={index} className="leading-6">{inlineMarkdown(paragraph.join(" "))}</p>);
  }

  return <div className={`space-y-2 break-words [overflow-wrap:anywhere] ${className}`}>{blocks}</div>;
}
