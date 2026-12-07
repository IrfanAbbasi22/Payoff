'use client';

import { useEffect, useRef } from 'react';
import { create } from 'zustand';

import { Button, Text } from './primitives';

export interface AlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

interface DialogState {
  current: { title: string; message?: string; buttons: AlertButton[] } | null;
  queue: { title: string; message?: string; buttons: AlertButton[] }[];
}

const useDialogStore = create<DialogState>(() => ({ current: null, queue: [] }));

function next() {
  const { queue } = useDialogStore.getState();
  useDialogStore.setState({ current: queue[0] ?? null, queue: queue.slice(1) });
}

/** In-app alert/confirm dialog. With no buttons it shows a single "OK". */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    const item = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] };
    const { current, queue } = useDialogStore.getState();
    if (current) useDialogStore.setState({ queue: [...queue, item] });
    else useDialogStore.setState({ current: item });
  },
};

/** Renders the active dialog. Mount once in the app shell. */
export function DialogHost() {
  const current = useDialogStore((s) => s.current);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (current && !el.open) el.showModal();
    if (!current && el.open) el.close();
  }, [current]);

  const press = (b?: AlertButton) => {
    next();
    b?.onPress?.();
  };
  const cancel = current?.buttons.find((b) => b.style === 'cancel');

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        // Esc counts as Cancel; a lone OK button dismisses too.
        if (cancel || current?.buttons.length === 1) press(cancel ?? current?.buttons[0]);
      }}
    >
      {current ? (
        <>
          <Text variant="heading" as="h2" id="dialog-title">
            {current.title}
          </Text>
          {current.message ? (
            <Text color="textMuted" style={{ marginTop: 8, whiteSpace: 'pre-line' }}>
              {current.message}
            </Text>
          ) : null}
          <div className="dialog-actions">
            {current.buttons.map((b, i) => (
              <Button
                key={`${b.text}-${i}`}
                title={b.text}
                size="sm"
                variant={b.style === 'cancel' ? 'ghost' : b.style === 'destructive' ? 'danger' : i === current.buttons.length - 1 ? 'primary' : 'secondary'}
                autoFocus={b.style !== 'destructive' && i === current.buttons.length - 1}
                onClick={() => press(b)}
              />
            ))}
          </div>
        </>
      ) : null}
    </dialog>
  );
}
