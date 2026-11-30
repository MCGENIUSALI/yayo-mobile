import * as Clipboard from 'expo-clipboard';
import { Linking, Platform, Share } from 'react-native';
import { formatFC } from '@/domain/money';
import { linkUrl, shareMessage } from '@/domain/payLinks';

/** Partage d'un lien : WhatsApp d'abord (c'est là que vendent les boutiques), sinon la feuille du téléphone. */
export async function shareLink(l: { code: string; productName: string; price: number; qty: number; recipient?: string }, via: 'whatsapp' | 'system' | 'copy') {
  const url = linkUrl(l.code);
  const text = shareMessage(l, url, formatFC);
  if (via === 'copy') {
    await Clipboard.setStringAsync(url);
    return 'copied' as const;
  }
  if (via === 'whatsapp') {
    const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;
    try {
      await Linking.openURL(Platform.OS === 'web' ? wa : `whatsapp://send?text=${encodeURIComponent(text)}`);
      return 'shared' as const;
    } catch {
      await Linking.openURL(wa).catch(() => undefined);
      return 'shared' as const;
    }
  }
  await Share.share({ message: text });
  return 'shared' as const;
}
