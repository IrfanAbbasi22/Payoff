import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/**
 * Device file plumbing for exports and backups. Kept apart from the pure
 * builders in src/lib/reports.ts so those stay unit-testable.
 */

function cacheFile(name: string): File {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  return file;
}

async function share(uri: string, mimeType: string, dialogTitle: string, UTI?: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI });
}

/** Write text to a cache file and open the share sheet (Save to Files, Drive, WhatsApp, email…). */
export async function shareTextFile(name: string, content: string, mimeType: string, UTI?: string): Promise<void> {
  const file = cacheFile(name);
  file.create();
  file.write(content);
  await share(file.uri, mimeType, name, UTI);
}

export function shareCsv(name: string, csv: string): Promise<void> {
  // BOM so Excel opens ₹ and other UTF-8 text correctly.
  return shareTextFile(name, `﻿${csv}`, 'text/csv', 'public.comma-separated-values-text');
}

export async function sharePdf(name: string, html: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const target = cacheFile(name);
  new File(uri).move(target);
  await share(target.uri, 'application/pdf', name, 'com.adobe.pdf');
}

/** Let the user pick a file and return its text, or null if they cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (result.canceled || !result.assets[0]) return null;
  return new File(result.assets[0].uri).text();
}

/** File-name friendly local timestamp, e.g. 2025-04-10_0930. */
export function fileStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
