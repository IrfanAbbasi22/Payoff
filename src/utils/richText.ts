/**
 * Notes are stored as a small Markdown subset, so they stay readable as plain
 * text wherever they go (the sync file, CSV exports, older app versions):
 *
 *   **bold**   _italic_   ~~struck~~   "- " bullet lines   "1. " numbered lines
 *
 * Every line break is kept. Anything else is literal text. A backslash escapes
 * a mark (`\*`, `\_`, `\~`, `\\`) or a list start at the head of a line (`\- `).
 * A lone `~` is plain text, and so is a run of three or more (`~~~~~~`); both
 * are written as they are. Only tildes that would read as `~~` are escaped.
 * Notes written before rich text are plain text, which reads the same.
 */

export interface Span {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
}

export type LineKind = 'p' | 'ul' | 'ol';

/** One line of a note: a plain line or a list item. */
export interface NoteLine {
  kind: LineKind;
  spans: Span[];
  /** The number a numbered item was written with. */
  num?: number;
}

/** Lines grouped the way they are drawn: plain lines, and runs of list items. */
export type NoteBlock =
  | { kind: 'p'; spans: Span[] }
  | { kind: 'ul'; items: Span[][] }
  | { kind: 'ol'; start: number; items: Span[][] };

type Mark = '**' | '_' | '~~';

const BULLET = /^[-*+][ \t]+(.*)$/;
const NUMBERED = /^(\d{1,9})[.)][ \t]+(.*)$/;
const ESCAPABLE = '\\*_~-+.)';
const WORD = /[\p{L}\p{N}]/u;
const SPACE = /\s/;

// ---------- Reading ----------

export function parseNotes(md: string | null | undefined): NoteLine[] {
  if (!md) return [];
  return md.split(/\r\n?|\n/).map((line): NoteLine => {
    const bullet = BULLET.exec(line);
    if (bullet) return { kind: 'ul', spans: parseInline(bullet[1]!) };
    const numbered = NUMBERED.exec(line);
    if (numbered) return { kind: 'ol', num: Number(numbered[1]), spans: parseInline(numbered[2]!) };
    return { kind: 'p', spans: parseInline(line) };
  });
}

type Token = { text: string } | { mark: Mark; open: boolean; close: boolean; role?: 'open' | 'close' };

/** `**` may sit inside a word; `_` only at a word's edge, so snake_case stays text. */
function parseInline(src: string): Span[] {
  const tokens: Token[] = [];
  let text = '';
  const flush = () => {
    if (text) tokens.push({ text });
    text = '';
  };
  for (let i = 0; i < src.length; ) {
    const c = src[i]!;
    if (c === '\\' && i + 1 < src.length && ESCAPABLE.includes(src[i + 1]!)) {
      text += src[i + 1];
      i += 2;
      continue;
    }
    // Three or more tildes in a row are text (a divider, say), as in GitHub Markdown.
    const tildes = c === '~' ? /^~+/.exec(src.slice(i))![0].length : 0;
    if (tildes >= 3) {
      text += '~'.repeat(tildes);
      i += tildes;
      continue;
    }
    const mark: Mark | null = src.startsWith('**', i) ? '**' : tildes === 2 ? '~~' : c === '_' ? '_' : null;
    if (!mark) {
      text += c;
      i += 1;
      continue;
    }
    const before = src[i - 1] ?? ' ';
    const after = src[i + mark.length] ?? ' ';
    let open = !SPACE.test(after);
    let close = !SPACE.test(before);
    if (mark === '_') {
      open &&= !WORD.test(before);
      close &&= !WORD.test(after);
    }
    flush();
    tokens.push({ mark, open, close });
    i += mark.length;
  }
  flush();

  // Pair marks like brackets; an opener left inside a closed pair stays text.
  const stack: number[] = [];
  tokens.forEach((t, i) => {
    if ('text' in t) return;
    let at = -1;
    if (t.close) {
      for (let j = stack.length - 1; j >= 0; j--) {
        if ((tokens[stack[j]!] as { mark: Mark }).mark === t.mark) {
          at = j;
          break;
        }
      }
    }
    if (at >= 0) {
      (tokens[stack[at]!] as { role?: 'open' }).role = 'open';
      t.role = 'close';
      stack.length = at;
    } else if (t.open) stack.push(i);
  });

  const spans: Span[] = [];
  let bold = 0;
  let italic = 0;
  let strike = 0;
  const push = (s: string) => pushSpan(spans, { text: s, bold: bold > 0, italic: italic > 0, strike: strike > 0 });
  for (const t of tokens) {
    if ('text' in t) push(t.text);
    else if (!t.role) push(t.mark);
    else if (t.mark === '**') bold += t.role === 'open' ? 1 : -1;
    else if (t.mark === '~~') strike += t.role === 'open' ? 1 : -1;
    else italic += t.role === 'open' ? 1 : -1;
  }
  return spans;
}

function pushSpan(spans: Span[], s: Span) {
  if (!s.text) return;
  const last = spans.at(-1);
  if (last && last.bold === s.bold && last.italic === s.italic && last.strike === s.strike) last.text += s.text;
  else spans.push({ ...s });
}

export function noteBlocks(lines: readonly NoteLine[]): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const line of lines) {
    const last = blocks.at(-1);
    if (line.kind === 'p') blocks.push({ kind: 'p', spans: line.spans });
    else if (line.kind === 'ul' && last?.kind === 'ul') last.items.push(line.spans);
    else if (line.kind === 'ol' && last?.kind === 'ol') last.items.push(line.spans);
    else if (line.kind === 'ul') blocks.push({ kind: 'ul', items: [line.spans] });
    else blocks.push({ kind: 'ol', start: line.num ?? 1, items: [line.spans] });
  }
  return blocks;
}

/** The note without its marks, for CSV exports and search. */
export function notesToPlainText(md: string | null | undefined): string {
  let n = 0;
  return parseNotes(md)
    .map((line) => {
      const text = line.spans.map((s) => s.text).join('');
      if (line.kind === 'ol') {
        n = n ? n + 1 : (line.num ?? 1);
        return `${n}. ${text}`;
      }
      n = 0;
      return line.kind === 'ul' ? `- ${text}` : text;
    })
    .join('\n');
}

// ---------- Writing ----------

export function serializeNotes(lines: readonly NoteLine[]): string {
  const out: string[] = [];
  let n = 0;
  for (const line of lines) {
    const body = inlineToMarkdown(line.spans);
    if (line.kind === 'p') {
      n = 0;
      out.push(escapeLineStart(body.trimEnd()));
    } else if (body.trim()) {
      // Empty list items are dropped.
      if (line.kind === 'ul') {
        n = 0;
        out.push(`- ${body.trim()}`);
      } else out.push(`${++n}. ${body.trim()}`);
    }
  }
  while (out.length && !out[0]!.trim()) out.shift();
  while (out.length && !out.at(-1)!.trim()) out.pop();
  return out.join('\n');
}

/**
 * Escape what would read as a mark. Tildes are escaped only where they would read
 * as `~~`: a pair, or any run that meets a `~~` mark beside it. So "about ~₹500"
 * and a `~~~~~~` divider stay as typed.
 */
function escapeText(s: string, before = '', after = ''): string {
  return s.replace(/[\\*_]/g, '\\$&').replace(/~+/g, (run: string, i: number, all: string) => {
    // A run that meets a `~~` mark (or an escaped tilde) beside it would merge with it.
    const touches = (i === 0 && before === '~') || (i + run.length === all.length && after === '~');
    if (run.length >= 3 && !touches) return run;
    if (run.length === 1 && !touches) return run;
    return '\\~'.repeat(run.length);
  });
}

/** A plain line that looks like a list item stays a plain line. (`*` is already escaped.) */
const escapeLineStart = (s: string) => s.replace(/^([-+])(?=[ \t])/, '\\$1').replace(/^(\d{1,9})([.)])(?=[ \t])/, '$1\\$2');

/** Written text: a mark, or text still to be escaped. */
interface Part {
  text: string;
  mark: boolean;
}

function inlineToMarkdown(raw: readonly Span[]): string {
  const spans = tidySpans(raw);
  const open: Mark[] = [];
  const parts: Part[] = [];
  // Marks close before trailing spaces, so `**a **b` is written `**a** b`.
  const closeTo = (keep: number) => {
    if (open.length <= keep) return;
    let trail = '';
    for (let j = parts.length - 1; j >= 0 && !parts[j]!.mark; j--) {
      const part = parts[j]!;
      const t = /\s*$/.exec(part.text)![0];
      part.text = part.text.slice(0, part.text.length - t.length);
      trail = t + trail;
      if (part.text) break;
    }
    while (open.length > keep) parts.push({ text: open.pop()!, mark: true });
    if (trail) parts.push({ text: trail, mark: false });
  };
  for (const s of spans) {
    const want: Mark[] = [...(s.bold ? (['**'] as const) : []), ...(s.italic ? (['_'] as const) : []), ...(s.strike ? (['~~'] as const) : [])];
    let keep = 0;
    while (keep < open.length && want.includes(open[keep]!)) keep++;
    closeTo(keep);
    // ...and open after leading ones.
    const lead = /^\s*/.exec(s.text)![0];
    if (lead) parts.push({ text: lead, mark: false });
    for (const m of want) {
      if (!open.includes(m)) {
        parts.push({ text: m, mark: true });
        open.push(m);
      }
    }
    parts.push({ text: s.text.slice(lead.length), mark: false });
  }
  closeTo(0);
  let out = '';
  parts.forEach((part, i) => {
    const after = parts.slice(i + 1).find((q) => q.text)?.text[0];
    out += part.mark ? part.text : escapeText(part.text, out.at(-1), after);
  });
  return out;
}

/**
 * Spans ready to write: no-break spaces made plain, neighbours with the same
 * look merged, and blank spans given the look both sides share. Italic that
 * would start or end inside a word is dropped, since `_` there is read as text.
 */
function tidySpans(raw: readonly Span[]): Span[] {
  const merge = (list: readonly Span[]) => {
    const out: Span[] = [];
    for (const s of list) pushSpan(out, s);
    return out;
  };
  let spans = merge(raw.map((s) => ({ ...s, text: s.text.replace(/\u00A0/g, ' ').replace(/[\u200B\uFEFF]/g, '') })));
  spans = merge(
    spans.map((s, i) => {
      if (s.text.trim()) return s;
      const prev = spans[i - 1];
      const next = spans[i + 1];
      return { text: s.text, bold: !!(prev?.bold && next?.bold), italic: !!(prev?.italic && next?.italic), strike: !!(prev?.strike && next?.strike) };
    }),
  );
  for (let i = 0; i < spans.length; ) {
    if (!spans[i]!.italic) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < spans.length && spans[j + 1]!.italic) j++;
    const run = spans.slice(i, j + 1).map((s) => s.text).join('');
    const before = spans[i - 1]?.text.at(-1) ?? ' ';
    const after = spans[j + 1]?.text[0] ?? ' ';
    const inWord = (WORD.test(before) && !SPACE.test(run[0]!)) || (WORD.test(after) && !SPACE.test(run.at(-1)!));
    if (inWord) for (let k = i; k <= j; k++) spans[k] = { ...spans[k]!, italic: false };
    i = j + 1;
  }
  return merge(spans);
}

// ---------- The editor's DOM ----------

/** The parts of a DOM node the reader uses; a real `Node` fits. */
export interface NodeLike {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly nodeValue: string | null;
  readonly childNodes: ArrayLike<NodeLike>;
}

const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'TR', 'DT', 'DD']);
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE']);
const STRIKE_TAGS = new Set(['S', 'STRIKE', 'DEL']);

const boldWeight = (w: string) => w === 'bold' || w === 'bolder' || Number(w) >= 600;

/**
 * Read the lines out of a contenteditable element. Browsers mark lines with
 * `<div>`, `<p>` or `<br>`, so all three are understood; bold, italic and
 * strikethrough come from tags or inline styles. Nested lists are flattened.
 */
export function readNotesDom(root: NodeLike): NoteLine[] {
  const lines: NoteLine[] = [];
  let cur: NoteLine | null = null;
  const line = (kind: LineKind): NoteLine => (cur ??= { kind, spans: [] });
  const end = () => {
    if (cur) lines.push(cur);
    cur = null;
  };

  const walk = (node: NodeLike, bold: boolean, italic: boolean, strike: boolean, kind: LineKind): void => {
    if (node.nodeType === 3) {
      (node.nodeValue ?? '').split('\n').forEach((text, i) => {
        if (i > 0) {
          line(kind);
          end();
        }
        if (text) pushSpan(line(kind).spans, { text, bold, italic, strike });
      });
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.nodeName.toUpperCase();
    if (SKIP_TAGS.has(tag)) return;
    if (tag === 'BR') {
      line(kind);
      end();
      return;
    }
    const style = (node as { style?: { fontWeight?: string; fontStyle?: string; textDecoration?: string; textDecorationLine?: string } }).style;
    const b = style?.fontWeight ? boldWeight(style.fontWeight) : bold || tag === 'B' || tag === 'STRONG';
    const it = style?.fontStyle ? style.fontStyle !== 'normal' : italic || tag === 'I' || tag === 'EM';
    // A line drawn through a parent can't be taken off by a child, so strike only adds up.
    const st = strike || STRIKE_TAGS.has(tag) || /line-through/.test(`${style?.textDecorationLine ?? ''} ${style?.textDecoration ?? ''}`);
    const children = Array.from(node.childNodes);
    if (tag === 'UL' || tag === 'OL') {
      end();
      for (const child of children) {
        if (child.nodeType === 3 && !child.nodeValue?.trim()) continue;
        walk(child, b, it, st, tag === 'UL' ? 'ul' : 'ol');
        end();
      }
      return;
    }
    if (BLOCK_TAGS.has(tag)) {
      end();
      for (const child of children) walk(child, b, it, st, tag === 'LI' && kind === 'p' ? 'ul' : kind);
      end();
      return;
    }
    for (const child of children) walk(child, b, it, st, kind);
  };

  for (const child of Array.from(root.childNodes)) walk(child, false, false, false, 'p');
  end();
  return lines;
}
