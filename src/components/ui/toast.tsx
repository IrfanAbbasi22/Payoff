'use client';

import { useEffect } from 'react';
import { create } from 'zustand';

import { Icon, type IconName } from './icons';

export type ToastTone = 'info' | 'danger';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const useToastStore = create<{ items: ToastItem[] }>(() => ({ items: [] }));
let nextId = 1;
const DURATION_MS = 4500;

function dismiss(id: number) {
  useToastStore.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
}

/** A short message at the bottom of the screen that goes away by itself: errors after a quick action, undo-free confirmations. */
export const Toast = {
  show(message: string, tone: ToastTone = 'info'): void {
    const item = { id: nextId++, message, tone };
    useToastStore.setState((s) => ({ items: [...s.items.slice(-2), item] }));
  },
  error(message: string): void {
    Toast.show(message, 'danger');
  },
};

function ToastView({ item }: { item: ToastItem }) {
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(item.id), DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [item.id]);
  const icon: IconName = item.tone === 'danger' ? 'alert-circle' : 'checkmark-circle';
  return (
    <div className={`toast toast-${item.tone}`} role={item.tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon} size={18} />
      <span className="grow">{item.message}</span>
      <button type="button" className="toast-close" onClick={() => dismiss(item.id)} aria-label="Dismiss">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

/** Renders the toasts. Mount once in the app shell. */
export function ToastHost() {
  const items = useToastStore((s) => s.items);
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <ToastView key={t.id} item={t} />
      ))}
    </div>
  );
}
