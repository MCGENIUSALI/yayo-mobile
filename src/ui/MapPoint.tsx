import { router } from 'expo-router';
import { ChevronRight, MapPin, MapPinned } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import type { Address } from '@/domain/types';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/** « Précis à 20 m · Toucher pour déplacer » (Figma C2b, P2). */
export function pointSubtitle(a: Address): string {
  if (!a.point) return 'Aide le livreur à trouver ta porte';
  return a.point.accuracy != null
    ? `Précis à ${Math.max(5, Math.round(a.point.accuracy))} m · Toucher pour déplacer`
    : 'Placé à la main · Toucher pour déplacer';
}

/** C2b · List Item « Point placé sur la carte » sous les adresses : ouvre la carte de l'adresse choisie. */
export function MapPointRow({ address }: { address: Address }) {
  const placed = !!address.point;
  const title = placed ? 'Point placé sur la carte' : 'Placer le point sur la carte';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${pointSubtitle(address)}`}
      onPress={() => router.push({ pathname: '/achat/carte', params: { id: address.id } })}
      haptic="selection"
      scaleTo={pressScale.card}
      style={styles.row}
    >
      <View style={[styles.leading, !placed && { backgroundColor: color.bg.accentSubtle }]}>
        {placed ? <MapPinned size={20} color={color.icon.primary} strokeWidth={2} /> : <MapPin size={20} color={color.icon.accent} strokeWidth={2} />}
      </View>
      <View style={styles.text}>
        <Text variant="labelL" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="bodyS" color={color.text.secondary} numberOfLines={2}>
          {pointSubtitle(address)}
        </Text>
      </View>
      <ChevronRight size={20} color={color.icon.secondary} strokeWidth={2} />
    </PressableScale>
  );
}

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    minHeight: 64,
  },
  leading: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: color.bg.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
}));
