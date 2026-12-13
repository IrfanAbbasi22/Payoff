import { findLinks, shortUrl } from '@/utils/links';

const texts = (s: string) => findLinks(s).map((l) => s.slice(l.start, l.end));

describe('findLinks', () => {
  it('finds the address as typed', () => {
    expect(findLinks('https://customer.savein.money/')).toEqual([{ start: 0, end: 30, href: 'https://customer.savein.money/' }]);
  });

  it('gives www. addresses https, and leaves a closing full stop out', () => {
    expect(findLinks('see www.hdfc.com.')).toEqual([{ start: 4, end: 16, href: 'https://www.hdfc.com' }]);
  });

  it('keeps balanced brackets and drops the unbalanced closing one', () => {
    expect(texts('(https://x.com/a_(b))')).toEqual(['https://x.com/a_(b)']);
    expect(texts('[see https://x.com/a]')).toEqual(['https://x.com/a']);
  });

  it('finds several on a line, without trailing punctuation', () => {
    expect(texts('Pay at https://a.in, or https://b.in!')).toEqual(['https://a.in', 'https://b.in']);
    expect(texts('"https://a.in/x?y=1&z=2";')).toEqual(['https://a.in/x?y=1&z=2']);
  });

  it('ignores case in the scheme', () => {
    expect(texts('HTTPS://X.COM/Path')).toEqual(['HTTPS://X.COM/Path']);
  });

  it('accepts localhost', () => {
    expect(texts('http://localhost:3000/notes')).toEqual(['http://localhost:3000/notes']);
  });

  it('turns nothing else into a link', () => {
    for (const none of ['https://', 'www.', 'javascript:alert(1)', 'ftp://x.com', 'Rs.500 file.pdf', 'https://nodot', 'savein.money', 'mailto:a@b.com']) {
      expect(findLinks(none), none).toEqual([]);
    }
  });

  it('only starts a link at the start of a word', () => {
    expect(texts('xhttps://a.in')).toEqual([]);
    expect(texts('abcwww.a.in')).toEqual([]);
  });
});

describe('shortUrl', () => {
  it('drops the scheme and a trailing slash, and cuts long ones', () => {
    expect(shortUrl('https://customer.savein.money/')).toBe('customer.savein.money');
    expect(shortUrl('www.hdfc.com')).toBe('www.hdfc.com');
    expect(shortUrl('https://netbanking.hdfcbank.com/netbanking/login?x=1')).toBe('netbanking.hdfcbank.com/netbanki…');
  });
});
