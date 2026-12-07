/**
 * Export and backup plumbing. On phones the share sheet opens (Save to Files,
 * Drive, WhatsApp, email…); elsewhere the file downloads. PDFs open the
 * browser's print dialog, where "Save as PDF" is one of the printers.
 */

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const touchDevice = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * Send text to another app (WhatsApp, Messages…) through the share sheet on
 * phones; elsewhere, or if sharing is unavailable, copy it to the clipboard.
 * Resolves 'cancelled' when the person closes the share sheet.
 */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (touchDevice() && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Share sheet unavailable here: fall back to copying.
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

export async function saveFile(name: string, content: string, mimeType: string): Promise<void> {
  const blob = new Blob([content], { type: mimeType });
  if (touchDevice() && typeof navigator.canShare === 'function') {
    const file = new File([blob], name, { type: mimeType });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        // Share sheet unavailable here (e.g. the tap expired): fall back to a download.
      }
    }
  }
  download(name, blob);
}

export function saveCsv(name: string, csv: string): Promise<void> {
  // BOM so Excel opens ₹ and other UTF-8 text correctly.
  return saveFile(name, `﻿${csv}`, 'text/csv;charset=utf-8');
}

/** Print the report from a hidden frame; choose "Save as PDF" in the dialog. */
export async function printPdf(name: string, html: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) throw new Error('Could not open the print view');
  doc.open();
  doc.write(html.replace('<title>Payoff report</title>', `<title>${name.replace(/\.pdf$/, '')}</title>`));
  doc.close();
  await new Promise((r) => setTimeout(r, 250));
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 60_000);
}

export function pickTextFile(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, reject);
    };
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** File-name friendly local timestamp, e.g. 2025-04-10_0930. */
export function fileStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
