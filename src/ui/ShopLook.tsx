import { Image } from 'expo-image';
import { Check, ImagePlus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { ACCENTS, type AccentKey } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space } from '@/theme/tokens';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/** Bannière de la boutique (SV21, SV23, B5b). Sans image : un emplacement vide à remplir. */
export function ShopBanner({ uri, height = 96, onPress }: { uri?: string; height?: number; onPress?: () => void }) {
  const body = uri ? (
    <Image source={uri} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
  ) : (
    <View style={styles.empty}>
      <ImagePlus size={24} color={color.icon.secondary} strokeWidth={2} />
      <Text variant="bodyS" color={color.text.secondary}>
        Ajoute une photo de couverture
      </Text>
    </View>
  );
  if (!onPress) return <View style={[styles.banner, { height }]}>{body}</View>;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel="Changer la bannière" onPress={onPress} scaleTo={pressScale.card} style={[styles.banner, { height }]}>
      {body}
    </PressableScale>
  );
}

/** SV21 · Couleur d'accent : 6 couleurs YA YO, pas de couleur libre. */
export function AccentSwatches({ value, onChange }: { value: AccentKey; onChange: (k: AccentKey) => void }) {
  return (
    <View style={styles.swatches} accessibilityRole="radiogroup">
      {ACCENTS.map((a) => {
        const on = a.key === value;
        return (
          <PressableScale
            key={a.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={a.label}
            haptic="selection"
            scaleTo={pressScale.icon}
            onPress={() => onChange(a.key)}
            style={[styles.ring, on && { borderColor: a.hex }]}
          >
            <View style={[styles.dot, { backgroundColor: a.hex }]}>{on ? <Check size={14} color={color.icon.inverse} strokeWidth={3} /> : null}</View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.bg.surfaceSunken },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  swatches: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  ring: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
