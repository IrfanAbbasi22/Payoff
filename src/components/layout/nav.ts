import type { IconName } from '@/components/ui';
import { to } from '@/config/routes';

/*
 * Where every page sits in the navigation. Phones show four main pages and a
 * More tab in the bottom bar; the More page lists everything else. Desktop
 * lists it all in the sidebar. A new section goes in RECORDS or TOOLS so it
 * shows up in both places.
 */

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}

/** A page listed on the More page, with a line on what it's for. */
export interface MoreItem extends NavItem {
  about: string;
}

const MAIN: NavItem[] = [
  { href: to.dashboard, label: 'Dashboard', icon: 'pie-chart' },
  { href: to.loans, label: 'Loans', icon: 'wallet' },
  { href: to.calendar, label: 'Calendar', icon: 'calendar' },
  { href: to.payments, label: 'Payments', icon: 'receipt' },
];

export const SETTINGS: MoreItem = { href: to.settings, label: 'Settings', icon: 'settings', about: 'Google Drive, appearance, formats and backup' };

/** Sections that keep their own records, beside the loans. */
export const RECORDS: MoreItem[] = [
  { href: to.cashbook, label: 'Cash book', icon: 'receipt', about: 'Income and expenses for a business, cycle by cycle' },
  { href: to.savings, label: 'Savings', icon: 'wallet', about: 'Money kept in places, for you or someone else' },
  { href: to.targets, label: 'Savings targets', icon: 'flag', about: 'Deposit plans that step up, tracked deposit by deposit' },
  { href: to.dues, label: 'Dues', icon: 'swap-vertical', about: 'Money others owe you, and money you owe' },
  { href: to.cards, label: 'Credit cards', icon: 'card', about: 'Limits and what you owe on each card' },
  { href: to.notes, label: 'Sticky notes', icon: 'note', about: 'Quick notes in colour, pinned to your Dashboard' },
];

export const TOOLS: MoreItem[] = [
  { href: to.reports, label: 'Reports', icon: 'bar-chart', about: 'Monthly outflow, PDF report, CSV files' },
  { href: to.simulator, label: 'Prepayment simulator', icon: 'calculator', about: 'Compare reducing EMI vs tenure' },
];

/** The bottom tab bar on phones. */
export const TABS: NavItem[] = [...MAIN, { href: to.more, label: 'More', icon: 'grid' }];

/** The desktop sidebar: the main pages and Settings, then a Tools group. */
export const SIDEBAR = { main: [...MAIN, SETTINGS], tools: [...TOOLS, ...RECORDS] };

export const strip = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/** Pages that aren't tabs but keep the tab bar, with the tab they belong to marked. */
const SECTIONS: { path: string; tab: string }[] = [
  { path: '/loan', tab: to.loans },
  { path: '/payment', tab: to.payments },
  { path: '/prepayment', tab: to.payments },
  ...[SETTINGS, ...RECORDS, ...TOOLS].map((item) => ({ path: strip(item.href), tab: to.more })),
];
const inside = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/**
 * Forms take the whole screen, so there's no tab to tap away from unsaved input.
 * So does a sticky note, which leaves the phone keyboard the room.
 */
const isForm = (path: string) => path === '/add' || path === '/notes/note' || /\/(new|edit|close|correct)$/.test(path);

/**
 * The tab the bottom bar marks on a page (path without a trailing slash), or
 * undefined when the page has no tab bar: forms and unknown pages.
 */
export function tabFor(path: string): string | undefined {
  const tab = TABS.find((t) => strip(t.href) === path);
  if (tab) return tab.href;
  if (isForm(path)) return undefined;
  return SECTIONS.find((s) => inside(path, s.path))?.tab;
}
