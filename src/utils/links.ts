/**
 * Web addresses in note text. Links are found when a note is drawn, never
 * stored: the text is saved exactly as typed. Only http(s) and www. addresses
 * count; bare names like "savein.money" would catch "Rs.500" and "file.pdf".
 */

export interface FoundLink {
  /** Where the address starts and ends in the text. */
  start: number;
  end: number;
  /** What to open: the address as typed, or https:// added to a www. one. */
  href: string;
}

// Starts at a word's edge, runs to whitespace or a character that can't be in a typed address.
const ADDRESS = /(?<![\w.@/:])(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const TRAILING = `.,;:!?'"`;
const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

const count = (s: string, c: string) => s.split(c).length - 1;

/** Drop punctuation that ends the sentence rather than the address, and a closing bracket that has no opener. */
function trimEnd(url: string): string {
  for (;;) {
    const last = url.at(-1);
    if (!last) return url;
    if (TRAILING.includes(last) || (PAIRS[last] && count(url, PAIRS[last]) < count(url, last))) url = url.slice(0, -1);
    else return url;
  }
}

function hrefFor(text: string): string | null {
  const href = /^www\./i.test(text) ? `https://${text}` : text;
  try {
    const url = new URL(href);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.hostname.includes('.') || url.hostname === 'localhost' ? href : null;
  } catch {
    return null;
  }
}

export function findLinks(text: string): FoundLink[] {
  const links: FoundLink[] = [];
  for (const m of text.matchAll(ADDRESS)) {
    const url = trimEnd(m[0]);
    const href = hrefFor(url);
    if (href) links.push({ start: m.index, end: m.index + url.length, href });
  }
  return links;
}

/** An address to show in a small space: no scheme or trailing slash, cut at 32 characters. */
export function shortUrl(text: string): string {
  const s = text.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return s.length > 32 ? `${s.slice(0, 32)}…` : s;
}
