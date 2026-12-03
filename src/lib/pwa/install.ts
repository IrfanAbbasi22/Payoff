'use client';

import { create } from 'zustand';

/**
 * "Install app" support. Chrome, Edge and Android fire `beforeinstallprompt`
 * early, so it is captured at startup and replayed from a button later.
 * Safari on iPhone has no prompt: the user adds it from the Share menu.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallState {
  prompt: BeforeInstallPromptEvent | null;
  installed: boolean;
}

export const useInstallStore = create<InstallState>(() => ({ prompt: null, installed: false }));

let listening = false;

export function listenForInstallPrompt(): void {
  if (listening) return;
  listening = true;
  useInstallStore.setState({ installed: isStandalone() });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useInstallStore.setState({ prompt: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => useInstallStore.setState({ prompt: null, installed: true }));
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export async function promptInstall(): Promise<void> {
  const e = useInstallStore.getState().prompt;
  if (!e) return;
  await e.prompt();
  const { outcome } = await e.userChoice;
  useInstallStore.setState({ prompt: null, installed: outcome === 'accepted' });
}
