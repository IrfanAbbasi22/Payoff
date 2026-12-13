import { noteBlocks, notesToPlainText, parseNotes, readNotesDom, serializeNotes, type NodeLike, type NoteLine, type Span } from '@/utils/richText';

// Minimal stand-ins for DOM nodes, shaped like what browsers build in a contenteditable.
type FakeNode = NodeLike & { style?: { fontWeight?: string; fontStyle?: string; textDecoration?: string } };
const t = (text: string): FakeNode => ({ nodeType: 3, nodeName: '#text', nodeValue: text, childNodes: [] });
const el = (tag: string, ...children: (FakeNode | string)[]): FakeNode => ({
  nodeType: 1,
  nodeName: tag.toUpperCase(),
  nodeValue: null,
  childNodes: children.map((c) => (typeof c === 'string' ? t(c) : c)),
});
const styled = (style: FakeNode['style'], ...children: (FakeNode | string)[]): FakeNode => ({ ...el('span', ...children), style });
const root = (...children: (FakeNode | string)[]) => el('div', ...children);
const br = () => el('br');

const plain = (text: string): Span => ({ text, bold: false, italic: false, strike: false });
const bold = (text: string): Span => ({ text, bold: true, italic: false, strike: false });
const italic = (text: string): Span => ({ text, bold: false, italic: true, strike: false });
const struck = (text: string): Span => ({ text, bold: false, italic: false, strike: true });
const p = (...spans: Span[]): NoteLine => ({ kind: 'p', spans });
const li = (...spans: Span[]): NoteLine => ({ kind: 'ul', spans });
const oli = (...spans: Span[]): NoteLine => ({ kind: 'ol', spans });

/** What the editor would save for this DOM. */
const save = (dom: FakeNode) => serializeNotes(readNotesDom(dom));
/** Lines as read back, without list numbers, to compare with what was written. */
const reread = (md: string) => parseNotes(md).map(({ kind, spans }) => ({ kind, spans }));

describe('parseNotes', () => {
  it('reads old plain notes as they were written, line by line', () => {
    const md = "Imran EMI - 2000\nIrfan EMI - 7000\n\nI've repaid the 3k.";
    expect(parseNotes(md)).toEqual([p(plain('Imran EMI - 2000')), p(plain('Irfan EMI - 7000')), p(), p(plain("I've repaid the 3k."))]);
  });

  it('reads bold, italic and both', () => {
    expect(parseNotes('Pay **₹7,355** by _Friday_ or **_today_**')[0]!.spans).toEqual([
      plain('Pay '),
      bold('₹7,355'),
      plain(' by '),
      italic('Friday'),
      plain(' or '),
      { text: 'today', bold: true, italic: true, strike: false },
    ]);
  });

  it('keeps underscores inside words and lone marks as text', () => {
    expect(parseNotes('file_name_v2 and 2 * 3 and ** alone')[0]!.spans).toEqual([plain('file_name_v2 and 2 * 3 and ** alone')]);
  });

  it('reads bullets and numbered items, keeping the first number', () => {
    expect(parseNotes('- one\n* two\n3. three\n4) four')).toEqual([
      li(plain('one')),
      li(plain('two')),
      { kind: 'ol', num: 3, spans: [plain('three')] },
      { kind: 'ol', num: 4, spans: [plain('four')] },
    ]);
  });

  it('unescapes marks and list starts', () => {
    expect(parseNotes('\\- not a list\n1\\. nor this\n\\*\\*plain\\*\\* a\\_b C:\\path')).toEqual([
      p(plain('- not a list')),
      p(plain('1. nor this')),
      p(plain('**plain** a_b C:\\path')),
    ]);
  });

  it('keeps bold that wraps bold', () => {
    expect(parseNotes('**a **b** c**')[0]!.spans).toEqual([bold('a b c')]);
  });

  it('is empty for no note', () => {
    expect(parseNotes(null)).toEqual([]);
    expect(parseNotes('')).toEqual([]);
  });
});

describe('noteBlocks', () => {
  it('groups list items and starts numbered lists at their first number', () => {
    expect(noteBlocks(parseNotes('Owed:\n- Imran\n- Irfan\n2. later\n3. after'))).toEqual([
      { kind: 'p', spans: [plain('Owed:')] },
      { kind: 'ul', items: [[plain('Imran')], [plain('Irfan')]] },
      { kind: 'ol', start: 2, items: [[plain('later')], [plain('after')]] },
    ]);
  });
});

describe('serializeNotes', () => {
  it('writes marks and numbers lists from one', () => {
    expect(serializeNotes([p(plain('EMIs:')), oli(bold('Imran'), plain(' 2000')), oli(plain('Irfan 7000')), li(italic('later'))])).toBe('EMIs:\n1. **Imran** 2000\n2. Irfan 7000\n- _later_');
  });

  it('keeps spaces outside marks', () => {
    expect(serializeNotes([p(plain('a'), bold(' b '), plain('c'))])).toBe('a **b** c');
  });

  it('nests italic inside bold', () => {
    expect(serializeNotes([p(bold('a '), { text: 'b', bold: true, italic: true, strike: false }, bold(' c'))])).toBe('**a _b_ c**');
    expect(parseNotes('**a _b_ c**')[0]!.spans).toEqual([bold('a '), { text: 'b', bold: true, italic: true, strike: false }, bold(' c')]);
  });

  it('escapes text that would read as marks or a list', () => {
    const md = serializeNotes([p(plain('- not a list')), p(plain('2. nor this')), p(plain('a*b_c\\d'))]);
    expect(md).toBe('\\- not a list\n2\\. nor this\na\\*b\\_c\\\\d');
    expect(notesToPlainText(md)).toBe('- not a list\n2. nor this\na*b_c\\d');
  });

  it('drops italic that would start inside a word, since it could not be read back', () => {
    expect(serializeNotes([p(plain('un'), italic('do'))])).toBe('undo');
    expect(serializeNotes([p(bold('a'), { text: 'b', bold: true, italic: true, strike: false }, bold('c'))])).toBe('**abc**');
  });

  it('drops empty list items and blank lines at either end', () => {
    expect(serializeNotes([p(), li(plain('a')), li(), li(plain(' ')), p(plain('b')), p()])).toBe('- a\nb');
  });

  it('round-trips through parseNotes', () => {
    const lines = [
      p(bold('Owed'), plain(' to Dady: '), { text: '₹15,000', bold: true, italic: true, strike: false }),
      p(),
      li(plain('Imran EMI '), bold('2000')),
      li(italic('Irfan'), plain(' EMI 7000')),
      oli(plain('Repaid '), bold('3k')),
      oli(plain('file_name_v2 * and ** marks')),
      p(plain('- plain dash line')),
    ];
    expect(reread(serializeNotes(lines))).toEqual(lines);
  });
});

describe('readNotesDom', () => {
  it('reads lines from a leading text node and divs (Chrome, Safari)', () => {
    expect(save(root('First', el('div', 'Second'), el('div', br()), el('div', 'Fourth', br())))).toBe('First\nSecond\n\nFourth');
  });

  it('reads lines split by br and by newline characters (Firefox, pasted text)', () => {
    expect(save(root('a', br(), 'b', br(), br(), 'c\nd'))).toBe('a\nb\n\nc\nd');
  });

  it('reads bold and italic from tags and inline styles', () => {
    expect(save(root(el('b', 'Pay'), ' ', el('i', 'now'), ' ', styled({ fontWeight: '700' }, 'big'), ' ', styled({ fontStyle: 'italic' }, 'slanted'), ' ', el('strong', styled({ fontWeight: 'normal' }, 'unbold'))))).toBe(
      '**Pay** _now_ **big** _slanted_ unbold',
    );
  });

  it('reads lists, flattening nested ones and skipping empty items', () => {
    const dom = root('EMIs', el('ul', el('li', 'Imran ', el('b', '2000')), el('li', br()), el('li', 'Irfan', el('ul', el('li', 'inner')))), el('ol', el('li', 'one'), el('li', 'two')));
    expect(save(dom)).toBe('EMIs\n- Imran **2000**\n- Irfan\n- inner\n1. one\n2. two');
  });

  it('turns no-break spaces into spaces and ignores whitespace between list items', () => {
    expect(save(root('a\u00A0\u00A0b', el('ul', t('\n  '), el('li', 'x'), t('\n'))))).toBe('a  b\n- x');
  });

  it('saves an empty editor as an empty note', () => {
    expect(save(root())).toBe('');
    expect(save(root(el('div', br())))).toBe('');
    expect(save(root(el('ul', el('li', br()))))).toBe('');
  });
});

describe('strikethrough', () => {
  it('reads ~~ as strikethrough, inside words too', () => {
    expect(parseNotes('Pay ~~HDFC~~ ICICI')[0]!.spans).toEqual([plain('Pay '), struck('HDFC'), plain(' ICICI')]);
    expect(parseNotes('a~~b~~c')[0]!.spans).toEqual([plain('a'), struck('b'), plain('c')]);
  });

  it('combines with bold', () => {
    expect(parseNotes('**~~done~~**')[0]!.spans).toEqual([{ text: 'done', bold: true, italic: false, strike: true }]);
  });

  it('keeps a lone tilde as text, and writes it back unescaped', () => {
    expect(parseNotes('about ~₹500')[0]!.spans).toEqual([plain('about ~₹500')]);
    expect(serializeNotes([p(plain('about ~₹500'))])).toBe('about ~₹500');
  });

  it('round-trips tildes next to struck text', () => {
    for (const spans of [[plain('a~'), struck('b')], [struck('x'), plain('~y')], [plain('~~ literal ~~')], [struck('a~b')], [plain('~~~'), struck('x')], [struck('x'), plain('~~~~')], [struck('~~~')]]) {
      expect(reread(serializeNotes([p(...spans)]))).toEqual([p(...spans)]);
    }
  });

  it('keeps runs of three or more tildes as text, and writes them back as they were', () => {
    for (const md of ['~~~~~~', '~~~~', '~~~ heading ~~~', 'a ~~~b~~~ c', 'Owed:\n~~~~~~~~\n- Imran']) {
      expect(parseNotes(md).flatMap((l) => l.spans).every((s) => !s.strike), md).toBe(true);
      expect(notesToPlainText(md), md).toBe(md);
      expect(serializeNotes(parseNotes(md)), md).toBe(md);
    }
  });

  it('reads <s>, <strike>, <del> and line-through from the editor', () => {
    for (const node of [el('s', 'x'), el('strike', 'x'), el('del', 'x'), styled({ textDecoration: 'line-through' }, 'x')]) {
      expect(save(root(el('div', node)))).toBe('~~x~~');
    }
  });

  it('drops the marks in plain text', () => {
    expect(notesToPlainText('- ~~milk~~\n- eggs')).toBe('- milk\n- eggs');
  });
});
