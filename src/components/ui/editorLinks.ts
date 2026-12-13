import { findLinks } from '@/utils/links';

/*
 * Links inside the note editor. The stored note is plain text (readNotesDom reads
 * an <a> as its text), so links are only a way of drawing addresses: they are
 * added and taken away here as the text changes, and the caret is kept in place.
 */

/** The editor link holding `node`, if there is one. */
export function linkAround(node: Node | null, root: HTMLElement): HTMLAnchorElement | null {
  for (let n = node; n && n !== root; n = n.parentNode) if (n.nodeName === 'A') return n as HTMLAnchorElement;
  return null;
}

function newLink(doc: Document, href: string): HTMLAnchorElement {
  const a = doc.createElement('a');
  a.setAttribute('href', href);
  a.className = 'note-link';
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

/**
 * Run a change that moves nodes (never splits them) and put a collapsed caret
 * back on the same text node and offset: moving a node drops the selection out of it.
 */
function keepingCaret(doc: Document, change: () => void): void {
  const sel = doc.getSelection();
  const saved = sel && sel.rangeCount > 0 && sel.isCollapsed ? { node: sel.focusNode, offset: sel.focusOffset } : null;
  change();
  if (sel && saved?.node && saved.node.isConnected) sel.collapse(saved.node, saved.offset);
}

/** Wrap the addresses in one text node, from the last back, so earlier offsets stay true. */
function wrapAddresses(doc: Document, node: Text, caret: { node: Node; offset: number } | null): void {
  const found = findLinks(node.data);
  for (let i = found.length - 1; i >= 0; i--) {
    const l = found[i]!;
    // An address the caret is in, or right at the end of, is still being typed. Its run goes
    // on to the next space, so a full stop typed mid-address doesn't end it early.
    const runEnd = l.end + /^\S*/.exec(node.data.slice(l.end))![0].length;
    if (caret?.node === node && caret.offset >= l.start && caret.offset <= runEnd) continue;
    // splitText keeps a caret in the right place by itself.
    if (l.end < node.data.length) node.splitText(l.end);
    const run = l.start > 0 ? node.splitText(l.start) : node;
    const a = newLink(doc, l.href);
    keepingCaret(doc, () => {
      run.replaceWith(a);
      a.append(run);
    });
  }
}

/**
 * Bring the editor's links in line with its text: a link whose text is no
 * longer exactly one address goes back to plain text, every link's href
 * follows its text, and addresses in plain text become links. With
 * `keepCaretRun`, an address the caret is in or at the end of waits.
 */
export function linkify(root: HTMLElement, { keepCaretRun }: { keepCaretRun: boolean }): void {
  const doc = root.ownerDocument;
  for (const a of Array.from(root.querySelectorAll('a'))) {
    const text = a.textContent ?? '';
    // Read the link with the characters touching it, so text typed right against it joins it.
    const before = a.previousSibling?.nodeType === Node.TEXT_NODE ? /\S*$/.exec(a.previousSibling.textContent ?? '')![0] : '';
    const after = a.nextSibling?.nodeType === Node.TEXT_NODE ? /^\S*/.exec(a.nextSibling.textContent ?? '')![0] : '';
    const exact = findLinks(before + text + after).find((l) => l.start === before.length && l.end === before.length + text.length);
    if (exact && findLinks(text).length === 1) {
      if (a.getAttribute('href') !== exact.href) a.setAttribute('href', exact.href);
      continue;
    }
    const parent = a.parentNode;
    if (!parent) continue;
    keepingCaret(doc, () => {
      while (a.firstChild) parent.insertBefore(a.firstChild, a);
      a.remove();
    });
    parent.normalize();
  }

  const sel = doc.getSelection();
  const focus = sel && sel.rangeCount > 0 ? sel.focusNode : null;
  const caret = keepCaretRun && focus && root.contains(focus) ? { node: focus, offset: sel!.focusOffset } : null;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!linkAround(n, root)) texts.push(n as Text);
  for (const t of texts) wrapAddresses(doc, t, caret);
}
