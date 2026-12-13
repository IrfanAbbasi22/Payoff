import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { NotesText } from '@/components/ui/notes';

const draw = (value: string, links?: 'open' | 'look') => renderToStaticMarkup(createElement(NotesText, { value, links }));

describe('NotesText links', () => {
  it('opens addresses in a new tab in read views (dues, payments, prepayments)', () => {
    const html = draw('Pay at **https://customer.savein.money/** today');
    expect(html).toContain('<strong><a class="note-link" href="https://customer.savein.money/" target="_blank" rel="noopener noreferrer">https://customer.savein.money/</a></strong>');
    expect(html).toContain(' today');
  });

  it('draws only the look, shortened, inside a tile', () => {
    const html = draw('See www.hdfc.com/netbanking/login/really/long/path', 'look');
    expect(html).not.toContain('<a ');
    expect(html).toContain('<span class="note-link">www.hdfc.com/netbanking/login/re…</span>');
  });

  it('never links other schemes', () => {
    expect(draw('javascript:alert(1) and ftp://x.com')).not.toContain('<a ');
  });
});
