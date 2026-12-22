// The light markup paid breakdowns are written in (api/_lib/chat/pick.ts), shared by the chat and
// the email: "# " title, "## " section, "### " subtitle, "• " bullets, **bold**, [text](https://...).
// Breakdowns saved before the markup existed are plain text and still read correctly.

export type Inline = { text: string; bold?: boolean; href?: string };
export type Block =
  | { kind: "title" | "section" | "subtitle"; content: Inline[] }
  | { kind: "bullets" | "paragraph"; lines: Inline[][] };

const HEADINGS = { "#": "title", "##": "section", "###": "subtitle" } as const;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push(m[1] ? { text: m[1], bold: true } : { text: m[2], href: m[3] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function parseBreakdown(text: string): Block[] {
  const blocks: Block[] = [];
  let startNew = true;
  for (const line of text.split("\n")) {
    const heading = line.match(/^(#{1,3}) (.+)$/);
    if (heading) blocks.push({ kind: HEADINGS[heading[1] as keyof typeof HEADINGS], content: parseInline(heading[2]) });
    if (heading || !line.trim()) {
      startNew = true;
      continue;
    }
    const bullet = line.startsWith("• ");
    const kind = bullet ? "bullets" : "paragraph";
    const content = parseInline(bullet ? line.slice(2) : line);
    const last = blocks.at(-1);
    if (!startNew && last && "lines" in last && last.kind === kind) last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
    startNew = false;
  }
  return blocks;
}

/** The same text without markup, for the plain-text half of an email. */
export function plainBreakdown(text: string): string {
  return text
    .replace(/^#{1,3} /gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, "$1: $2");
}
