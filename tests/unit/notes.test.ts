import { DASHBOARD_PINNED, NOTE_COLOR_LABELS, SAVE_DELAY_MS, editedOn, isBlankDraft, isBlankNote, matchesSearch, saveAction, serialRunner } from '@/features/notes/utils/notes';
import { NOTE_COLORS, type NoteDraft, type StickyNote } from '@/types/notes';

const d = (body: string, over: Partial<NoteDraft> = {}): NoteDraft => ({ title: '', body, color: 'yellow', pinned: false, ...over });
const stored = (body: string): StickyNote => ({ id: 'a', title: '', body, color: 'yellow', pinned: false, createdAt: '', updatedAt: '' });

describe('constants', () => {
  it('names every colour and keeps the spec values', () => {
    expect(NOTE_COLORS.map((c) => NOTE_COLOR_LABELS[c])).toEqual(['Yellow', 'Green', 'Pink', 'Purple', 'Blue', 'Grey']);
    expect(SAVE_DELAY_MS).toBe(800);
    expect(DASHBOARD_PINNED).toBe(6);
  });
});

describe('isBlankNote', () => {
  it('sees through marks and empty list items', () => {
    for (const body of ['', '  \n', '- ', '****', '1. ']) expect(isBlankNote(body), JSON.stringify(body)).toBe(true);
    expect(isBlankNote('~~x~~')).toBe(false);
  });
});

describe('saveAction', () => {
  it('creates once there is text, and never stores a blank note', () => {
    expect(saveAction(null, d(''), null, false)).toBe('none');
    expect(saveAction(null, d('- '), null, true)).toBe('none');
    expect(saveAction(null, d('Milk'), null, false)).toBe('create');
    expect(saveAction(null, d('Milk'), null, true)).toBe('create'); // leaving before the delay still saves
  });

  it('updates only what changed, and deletes a note emptied and left', () => {
    expect(saveAction('n1', d('Milk'), d('Milk'), false)).toBe('none');
    expect(saveAction('n1', d('Milk', { pinned: true }), d('Milk'), false)).toBe('update');
    expect(saveAction('n1', d('Milk', { color: 'pink' }), d('Milk'), false)).toBe('update');
    expect(saveAction('n1', d('Milk and eggs'), d('Milk'), true)).toBe('update');
    expect(saveAction('n1', d(''), d('Milk'), false)).toBe('none'); // emptied while open: kept for now
    expect(saveAction('n1', d(''), d('Milk'), true)).toBe('delete');
  });
});

describe('titles', () => {
  it('count as words: a title alone is a note, and a title change saves', () => {
    expect(saveAction(null, d('', { title: 'HDFC card' }), null, false)).toBe('create');
    expect(saveAction('n1', d('', { title: 'HDFC card' }), d('Due 15th', { title: 'HDFC card' }), false)).toBe('update');
    expect(saveAction('n1', d('Milk', { title: 'Shop' }), d('Milk'), false)).toBe('update');
    expect(saveAction('n1', d('', { title: ' ' }), d('Milk'), true)).toBe('delete');
    expect(saveAction('n1', d('', { title: ' ' }), d('Milk'), false)).toBe('none');
    expect(isBlankDraft({ title: ' ', body: '- ' })).toBe(true);
    expect(isBlankDraft({ title: 'x', body: '' })).toBe(false);
  });

  it('are searched', () => {
    expect(matchesSearch({ ...stored('Due 15th'), title: 'HDFC card' }, 'hdfc')).toBe(true);
    expect(matchesSearch({ ...stored('Due 15th'), title: 'HDFC card' }, 'icici')).toBe(false);
  });
});

describe('matchesSearch', () => {
  it('reads through the marks, ignoring case', () => {
    const n = stored('Pay **HDFC bill**\n- ~~milk~~');
    expect(matchesSearch(n, 'hdfc BILL')).toBe(true);
    expect(matchesSearch(n, 'milk')).toBe(true);
    expect(matchesSearch(n, 'eggs')).toBe(false);
    expect(matchesSearch(n, '**')).toBe(false);
    expect(matchesSearch(n, '~~')).toBe(false);
    expect(matchesSearch(n, '   ')).toBe(true);
  });
});

describe('serialRunner', () => {
  it('runs one save at a time, and only the latest of those waiting', async () => {
    const runs: string[] = [];
    let release!: () => void;
    const r = serialRunner<string>(async (v) => {
      runs.push(v);
      if (runs.length === 1) await new Promise<void>((res) => (release = res));
    });
    const first = r.push('M');
    const middle = r.push('Mi');
    const last = r.push('Milk');
    expect(runs).toEqual(['M']);
    release();
    await Promise.all([first, middle, last]);
    await r.idle();
    expect(runs).toEqual(['M', 'Milk']);
  });

  it('keeps going after a failed run', async () => {
    let fail = true;
    const r = serialRunner<number>(async () => {
      if (fail) {
        fail = false;
        throw new Error('x');
      }
    });
    await expect(r.push(1)).rejects.toThrow('x');
    await expect(r.push(2)).resolves.toBeUndefined();
  });
});

describe('editedOn', () => {
  it('is the local calendar date of the timestamp', () => {
    expect(editedOn(new Date(2026, 11, 13, 23, 30).toISOString())).toBe('2026-12-13');
    expect(editedOn(new Date(2026, 11, 14, 0, 30).toISOString())).toBe('2026-12-14');
  });
});
