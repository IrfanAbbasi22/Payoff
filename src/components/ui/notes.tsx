import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';

import { findLinks, shortUrl } from '@/utils/links';
import { noteBlocks, parseNotes, readNotesDom, serializeNotes, type Span } from '@/utils/richText';
import { Icon, type IconName } from './icons';
import { Text } from './primitives';

/*
 * Notes with a little formatting: bold, italic, strikethrough and lists. They
 * are stored as a small Markdown subset (see utils/richText), drawn by
 * `NotesText`, and written in `NotesField` (or bare, in `RichEditor`). The editor and the read view share the `.rich`
 * styles, so a note looks the same while it is written and when it is read.
 */

type Command = 'bold' | 'italic' | 'strikeThrough' | 'insertUnorderedList' | 'insertOrderedList';

const TOOLS: { cmd: Command; icon: IconName; label: string; keys?: string }[] = [
  { cmd: 'bold', icon: 'bold', label: 'Bold', keys: 'B' },
  { cmd: 'italic', icon: 'italic', label: 'Italic', keys: 'I' },
  { cmd: 'strikeThrough', icon: 'strikethrough', label: 'Strikethrough' },
  { cmd: 'insertUnorderedList', icon: 'list', label: 'Bulleted list' },
  { cmd: 'insertOrderedList', icon: 'list-numbered', label: 'Numbered list' },
];

type Active = Record<Command, boolean>;
const NONE: Active = { bold: false, italic: false, strikeThrough: false, insertUnorderedList: false, insertOrderedList: false };

// execCommand and queryCommandState are deprecated, but they remain the only
// way to format a contenteditable that keeps the browser's own undo history,
// and every browser supports them.
function readActive(): Active {
  const state = (cmd: Command) => {
    try {
      return document.queryCommandState(cmd);
    } catch {
      return false;
    }
  };
  return {
    bold: state('bold'),
    italic: state('italic'),
    strikeThrough: state('strikeThrough'),
    insertUnorderedList: state('insertUnorderedList'),
    insertOrderedList: state('insertOrderedList'),
  };
}

const sameActive = (a: Active, b: Active) => TOOLS.every((t) => a[t.cmd] === b[t.cmd]);

function append(parent: HTMLElement, spans: readonly Span[]) {
  const doc = parent.ownerDocument;
  if (!spans.some((s) => s.text)) {
    parent.append(doc.createElement('br'));
    return;
  }
  for (const s of spans) {
    let node: Node = doc.createTextNode(s.text);
    if (s.strike) node = wrap(doc.createElement('s'), node);
    if (s.italic) node = wrap(doc.createElement('i'), node);
    if (s.bold) node = wrap(doc.createElement('b'), node);
    parent.append(node);
  }
}

const wrap = (outer: HTMLElement, inner: Node) => {
  outer.append(inner);
  return outer;
};

/** Draw a stored note into the editor, built node by node (no HTML parsing). */
function fill(el: HTMLElement, md: string) {
  const doc = el.ownerDocument;
  el.replaceChildren(
    ...noteBlocks(parseNotes(md)).map((block) => {
      if (block.kind === 'p') {
        const line = doc.createElement('div');
        append(line, block.spans);
        return line;
      }
      const list = doc.createElement(block.kind);
      for (const spans of block.items) {
        const item = doc.createElement('li');
        append(item, spans);
        list.append(item);
      }
      return list;
    }),
  );
}

const LINE_TAGS = new Set(['DIV', 'P', 'LI']);

/** Whether a text node starts its line, so "- " typed there can start a list. */
function startsLine(node: Node, root: HTMLElement): boolean {
  for (let n: Node | null = node; n && n !== root; n = n.parentNode) {
    if (n.nodeName === 'LI') return false; // already in a list
    if (n !== node && LINE_TAGS.has(n.nodeName)) return true;
    for (let s = n.previousSibling; s; s = s.previousSibling) {
      if (s.nodeName === 'BR' || LINE_TAGS.has(s.nodeName) || s.nodeName === 'UL' || s.nodeName === 'OL') return true;
      if (s.textContent) return false;
    }
  }
  return true;
}

/** "- " or "* " at the start of a line starts a bulleted list, "1. " a numbered one. */
function autoList(root: HTMLElement): boolean {
  const sel = document.getSelection();
  const node = sel?.anchorNode;
  if (!sel || !sel.isCollapsed || !node || node.nodeType !== Node.TEXT_NODE) return false;
  const typed = (node.nodeValue ?? '').slice(0, sel.anchorOffset).replace(/ /g, ' ');
  const cmd: Command | null = /^[-*] $/.test(typed) ? 'insertUnorderedList' : /^1[.)] $/.test(typed) ? 'insertOrderedList' : null;
  if (!cmd || !startsLine(node, root)) return false;
  const range = document.createRange();
  range.setStart(node, 0);
  range.setEnd(node, sel.anchorOffset);
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand('delete');
  document.execCommand(cmd);
  return true;
}

/**
 * The note editor without a field around it: the formatting toolbar and the
 * editable area. `NotesField` puts a label and a box around it; a sticky note
 * uses it bare.
 */
export function RichEditor({ value, onChangeText, onBlur, label, labelledBy, describedBy, invalid, placeholder, strike, autoFocus, className, id }: {
  /** The note as stored (see utils/richText). */
  value: string;
  onChangeText: (value: string) => void;
  onBlur?: () => void;
  /** Names the toolbar, and the editor when there is no visible label. */
  label: string;
  labelledBy?: string;
  describedBy?: string;
  invalid?: boolean;
  placeholder?: string;
  /** Offer strikethrough as well. */
  strike?: boolean;
  /** Put the caret at the end of the note on mount. */
  autoFocus?: boolean;
  className?: string;
  /** The editable area's id, so a label outside can focus it. */
  id?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /** The note the editor holds now, so a value we sent up is not drawn again. */
  const held = useRef<string | null>(null);
  /** Where the caret was, to put it back when a toolbar button took focus. */
  const caret = useRef<Range | null>(null);
  const [active, setActive] = useState<Active>(NONE);
  const tools = strike ? TOOLS : TOOLS.filter((t) => t.cmd !== 'strikeThrough');

  const markEmpty = (el: HTMLElement, md: string) => {
    el.dataset.empty = String(!md && !el.querySelector('li'));
  };

  // Draw the note on mount, and again only if it changes from outside (a form reset).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value === held.current) return;
    held.current = value;
    fill(el, value);
    markEmpty(el, value);
  }, [value]);

  // A frame later, so it lands after the page moves focus to its title on navigation.
  useEffect(() => {
    if (!autoFocus) return;
    const frame = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      const sel = document.getSelection();
      if (sel) {
        sel.selectAllChildren(el);
        sel.collapseToEnd();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocus]);

  useEffect(() => {
    const onSelection = () => {
      const el = ref.current;
      const sel = document.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
      caret.current = sel.getRangeAt(0).cloneRange();
      const next = readActive();
      setActive((prev) => (sameActive(prev, next) ? prev : next));
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const sync = () => {
    const el = ref.current;
    if (!el) return;
    const md = serializeNotes(readNotesDom(el));
    markEmpty(el, md);
    if (md === held.current) return;
    held.current = md;
    onChangeText(md);
  };

  const run = (cmd: Command) => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.focus();
      const sel = document.getSelection();
      const saved = caret.current;
      if (sel && saved && el.contains(saved.startContainer)) {
        sel.removeAllRanges();
        sel.addRange(saved);
      } else if (sel) {
        sel.selectAllChildren(el);
        sel.collapseToEnd();
      }
    }
    document.execCommand(cmd);
    sync();
    setActive(readActive());
  };

  const onInput = (e: FormEvent<HTMLDivElement>) => {
    const ev = e.nativeEvent as InputEvent;
    if (ev.inputType === 'insertText' && ev.data === ' ') autoList(e.currentTarget);
    sync();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Notes keep bold, italic, strikethrough and lists only: no underline.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'u') e.preventDefault();
  };

  // Pasted text comes in plain, so a note never picks up another site's fonts and colours.
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (text) document.execCommand('insertText', false, text);
  };

  return (
    <>
      <div className="notes-toolbar" role="group" aria-label={`Formatting for ${label.toLowerCase()}`}>
        {tools.map((t) => (
          <Fragment key={t.cmd}>
            {t.cmd === 'insertUnorderedList' ? <span className="notes-sep" aria-hidden="true" /> : null}
            <button
              type="button"
              className="notes-tool"
              aria-label={t.label}
              aria-pressed={active[t.cmd]}
              aria-keyshortcuts={t.keys ? `Control+${t.keys} Meta+${t.keys}` : undefined}
              title={t.keys ? `${t.label} (Ctrl+${t.keys})` : t.label}
              // Keep focus, and the selection, in the editor.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(t.cmd)}
            >
              <Icon name={t.icon} size={18} strokeWidth={2.2} />
            </button>
          </Fragment>
        ))}
      </div>
      <div
        ref={ref}
        id={id}
        className={`notes-editor rich${className ? ` ${className}` : ''}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-placeholder={placeholder}
        data-placeholder={placeholder}
        spellCheck
        autoCapitalize="sentences"
        tabIndex={0}
        onInput={onInput}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={(e) => e.preventDefault()}
        onBlur={onBlur}
      />
    </>
  );
}

export function NotesField({ label, value, onChangeText, onBlur, placeholder, error, hint }: {
  label: string;
  /** The note as stored (see utils/richText). */
  value: string;
  onChangeText: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  const describedBy = error || hint ? `${id}-help` : undefined;
  return (
    <div className="field">
      {/* A label can't name a contenteditable, so this one focuses it by hand. */}
      <span id={`${id}-label`} className="t t-label" style={{ color: 'var(--text)', fontWeight: 560 }} onClick={() => document.getElementById(id)?.focus()}>
        {label}
      </span>
      <div className={`input-box notes-box${error ? ' has-error' : ''}`}>
        <RichEditor
          id={id}
          value={value}
          onChangeText={onChangeText}
          onBlur={onBlur}
          label={label}
          labelledBy={`${id}-label`}
          describedBy={describedBy}
          invalid={!!error}
          placeholder={placeholder}
        />
      </div>
      {error ? (
        <Text variant="caption" color="danger" id={describedBy}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textFaint" id={describedBy}>
          {hint}
        </Text>
      ) : null}
    </div>
  );
}

/**
 * How addresses in a read view are drawn: links that open in a new tab, or (inside
 * something that is itself a link, like a tile) the link look only, shortened.
 */
export type LinkMode = 'open' | 'look';

function withLinks(text: string, links: LinkMode): ReactNode {
  const found = findLinks(text);
  if (found.length === 0) return text;
  const out: ReactNode[] = [];
  let at = 0;
  found.forEach((l, i) => {
    if (l.start > at) out.push(text.slice(at, l.start));
    const shown = text.slice(l.start, l.end);
    out.push(
      links === 'open' ? (
        <a key={i} className="note-link" href={l.href} target="_blank" rel="noopener noreferrer">
          {shown}
        </a>
      ) : (
        <span key={i} className="note-link">
          {shortUrl(shown)}
        </span>
      ),
    );
    at = l.end;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}

function spansOf(spans: readonly Span[], links: LinkMode): ReactNode {
  if (!spans.some((s) => s.text)) return <br />;
  return spans.map((s, i) => {
    let node: ReactNode = withLinks(s.text, links);
    if (s.strike) node = <s>{node}</s>;
    if (s.italic) node = <em>{node}</em>;
    if (s.bold) node = <strong>{node}</strong>;
    return <Fragment key={i}>{node}</Fragment>;
  });
}

/** A stored note, drawn with its formatting; web addresses become links. */
export function NotesText({ value, links = 'open' }: { value: string; links?: LinkMode }) {
  return (
    <div className="rich">
      {noteBlocks(parseNotes(value)).map((block, i) =>
        block.kind === 'p' ? (
          <div key={i}>{spansOf(block.spans, links)}</div>
        ) : block.kind === 'ul' ? (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{spansOf(item, links)}</li>
            ))}
          </ul>
        ) : (
          <ol key={i} start={block.start}>
            {block.items.map((item, j) => (
              <li key={j}>{spansOf(item, links)}</li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

/** A note at the foot of a details card: a small label over the full-width text. */
export function NotesBlock({ value, label = 'Notes' }: { value: string; label?: string }) {
  return (
    <div className="notes-block">
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <NotesText value={value} />
    </div>
  );
}
