/**
 * Browser versions of the export/backup plumbing: files download to the
 * Downloads folder, PDFs open the browser's print dialog (Save as PDF), and
 * restore uses a file chooser.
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

export async function shareTextFile(name: string, content: string, mimeType: string, _UTI?: string): Promise<void> {
  download(name, new Blob([content], { type: mimeType }));
}

export function shareCsv(name: string, csv: string): Promise<void> {
  return shareTextFile(name, `﻿${csv}`, 'text/csv;charset=utf-8');
}

/** Print the report from a hidden frame; choose "Save as PDF" in the dialog. */
export async function sharePdf(name: string, html: string): Promise<void> {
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

export function fileStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
