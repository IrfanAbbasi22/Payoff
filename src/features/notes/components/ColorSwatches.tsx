'use client';

import { NOTE_COLORS, type NoteColor } from '@/types/notes';
import { Icon } from '@/components/ui';
import { NOTE_COLOR_LABELS } from '../utils/notes';

/** The six note colours as buttons. The chosen one carries a tick, so it never relies on colour alone. */
export function ColorSwatches({ value, onChange, label = 'Note colour' }: { value: NoteColor; onChange: (color: NoteColor) => void; label?: string }) {
  return (
    <div className="note-swatches" role="group" aria-label={label}>
      {NOTE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className="note-swatch note-paper"
          data-color={c}
          aria-label={NOTE_COLOR_LABELS[c]}
          aria-pressed={value === c}
          title={NOTE_COLOR_LABELS[c]}
          onClick={() => onChange(c)}
        >
          {value === c ? <Icon name="checkmark" size={18} strokeWidth={2.6} /> : null}
        </button>
      ))}
    </div>
  );
}
