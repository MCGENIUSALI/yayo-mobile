import * as Clipboard from 'expo-clipboard';
import { Copy, MessageCircle, Share2, Wallet } from 'lucide-react-native';
import { Linking, Platform, Share, StyleSheet, View } from 'react-native';
import { formatFC } from '@/domain/money';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from './Button';
import { useToast } from './Feedback';
import { Sheet } from './Sheet';
import { Text } from './Text';

/**
 * Partage d'un produit ou d'une boutique. Connecté et affiliation ouverte : « Partage et gagne », avec
 * le gain estimé et la règle en une phrase. Le lien montre un aperçu (photo, nom, prix) sur WhatsApp.
 */
export function ShareSheet({
  visible,
  onClose,
  title,
  message,
  url,
  gain,
  rate,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Texte avant le lien, ex. « Débardeur · 28 000 FC sur YA YO ». */
  message: string;
  url: string;
  /** Gain estimé en FC si quelqu'un achète via ce lien ; absent = pas d'affiliation. */
  gain?: number;
  rate?: number | null;
}) {
  const toast = useToast();
  const text = `${message}\n${url}`;
  const earns = !!gain && gain > 0;
  const whatsapp = async () => {
    const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;
    try {
      await Linking.openURL(Platform.OS === 'web' ? wa : `whatsapp://send?text=${encodeURIComponent(text)}`);
    } catch {
      await Linking.openURL(wa).catch(() => undefined);
    }
    onClose();
  };
  const copy = async () => {
    await Clipboard.setStringAsync(url);
    toast('Lien copié', 'success');
    onClose();
  };
  const more = async () => {
    await Share.share({ message: text }).catch(() => undefined);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={earns ? 'Partage et gagne' : title}>
      <View style={styles.body}>
        {earns ? (
          <View style={styles.gain} accessibilityRole="summary">
            <View style={styles.gainIcon}>
              <Wallet size={20} color={color.text.accent} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="labelL">Tu gagnes jusqu’à {formatFC(gain!)}</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                {rate ? `${rate.toString().replace('.', ',')} % du prix, ` : ''}si quelqu’un achète avec ton lien. Le gain arrive dans Mes gains une fois la commande livrée.
              </Text>
            </View>
          </View>
        ) : null}
        <Button label="Envoyer sur WhatsApp" fill leadingIcon={MessageCircle} haptic="medium" onPress={whatsapp} />
        <Button label="Copier le lien" fill variant="secondary" leadingIcon={Copy} onPress={copy} />
        <Button label="Autres applications" fill variant="ghost" leadingIcon={Share2} onPress={more} />
      </View>
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  body: { gap: space.md },
  gain: { flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.md, borderRadius: radius.lg, backgroundColor: color.bg.surface },
  gainIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg.canvas },
}));
