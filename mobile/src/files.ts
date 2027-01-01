import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { safeName } from './links';

/** A contract, an invoice or a list from the page: kept for a moment, then the phone asks where it goes (save, WhatsApp, print…). */
export async function handOver(name: string, mime: string, base64: string) {
  const file = new File(Paths.cache, safeName(name));
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { mimeType: mime.split(';')[0] || undefined, dialogTitle: file.name });
}
