import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RECORDS, SETTINGS, SIDEBAR, TABS, TOOLS, tabFor } from '@/components/layout/nav';
import { to } from '@/config/routes';

const strip = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

describe('tab bar', () => {
  it('has the four main pages and More', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Dashboard', 'Loans', 'Calendar', 'Payments', 'More']);
  });

  it('marks each tab on its own page', () => {
    for (const t of TABS) expect(tabFor(strip(t.href))).toBe(t.href);
  });

  it('marks More for Settings and every section and tool, including their record pages', () => {
    for (const item of [SETTINGS, ...RECORDS, ...TOOLS]) expect(tabFor(strip(item.href)), item.label).toBe(to.more);
    expect(tabFor('/savings/person')).toBe(to.more);
    expect(tabFor('/dues/item')).toBe(to.more);
    expect(tabFor('/cashbook/cycle')).toBe(to.more);
  });

  it('lists Sticky notes under More', () => {
    expect(RECORDS.map((r) => r.label)).toContain('Sticky notes');
    expect(tabFor('/notes')).toBe(to.more);
  });

  it('marks the loan and payment tabs for their record pages', () => {
    expect(tabFor('/loan')).toBe(to.loans);
    expect(tabFor('/loan/schedule')).toBe(to.loans);
    expect(tabFor('/payment')).toBe(to.payments);
    expect(tabFor('/prepayment')).toBe(to.payments);
  });

  it('is hidden on forms and unknown pages', () => {
    for (const path of ['/add', '/loan/new', '/loan/edit', '/loan/close', '/savings/entry/new', '/cards/edit', '/dues/payment/new', '/notes/note', '/nope']) {
      expect(tabFor(path), path).toBeUndefined();
    }
  });

  it('gives every top-level page folder a tab, so phones can reach it', () => {
    const app = fileURLToPath(new URL('../../src/app', import.meta.url));
    const folders = readdirSync(app, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('('))
      .map((d) => d.name)
      .filter((name) => name !== 'add'); // the Add form, opened from the Dashboard button
    for (const name of folders) expect(tabFor(`/${name}`), `/${name}: add it to RECORDS or TOOLS in nav.ts`).toBeDefined();
  });
});

describe('sidebar', () => {
  it('lists Settings, every section and every tool', () => {
    const hrefs = [...SIDEBAR.main, ...SIDEBAR.tools].map((i) => i.href);
    for (const item of [SETTINGS, ...RECORDS, ...TOOLS]) expect(hrefs).toContain(item.href);
  });
});
