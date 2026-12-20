import { StyleSheet, View } from 'react-native';
import { APPEARANCE_LABEL, useAppearance, type AppearancePreference } from '@/store/appearance';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Radio, Section } from '@/ui/Form';
import { Content, Screen } from '@/ui/Layout';
import { PressableScale } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const OPTIONS: { id: AppearancePreference; hint: string }[] = [
  { id: 'light', hint: 'Fond clair, idéal en journée.' },
  { id: 'dark', hint: 'Fond noir, plus doux pour les yeux le soir.' },
  { id: 'system', hint: 'Suit le réglage clair ou sombre de ton téléphone.' },
];

/** D23 · Apparence (US-38) : Claire, Sombre ou Système. Ouvert à tous, même sans compte. */
export default function AppearanceScreen() {
  const { preference, setPreference } = useAppearance();
  return (
    <Screen>
      <TopAppBar title="Apparence" />
      <Content gap={space.xl}>
        <Text variant="bodyM" color={color.text.secondary}>
          Choisis comment YA YO s’affiche sur cet appareil.
        </Text>
        <Section title="Apparence">
          <View style={styles.list} accessibilityRole="radiogroup">
            {OPTIONS.map((o) => {
              const selected = preference === o.id;
              return (
                <PressableScale
                  key={o.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={`${APPEARANCE_LABEL[o.id]}. ${o.hint}`}
                  onPress={() => setPreference(o.id)}
                  haptic="selection"
                  scaleTo={pressScale.card}
                  style={[styles.option, selected ? styles.optionOn : styles.optionOff]}
                >
                  <Radio checked={selected} />
                  <View style={styles.texts}>
                    <Text variant="labelL">{APPEARANCE_LABEL[o.id]}</Text>
                    <Text variant="bodyS" color={color.text.secondary}>
                      {o.hint}
                    </Text>
                  </View>
                </PressableScale>
              );
            })}
          </View>
        </Section>
        <Text variant="bodyS" color={color.text.secondary}>
          Le choix est gardé sur cet appareil et s’applique tout de suite, dans les espaces acheteur, vendeur et livreur. Par défaut : Système.
        </Text>
      </Content>
    </Screen>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    list: { gap: space.sm },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      borderRadius: radius.md,
      backgroundColor: color.bg.surface,
      paddingHorizontal: space.lg,
      paddingVertical: 14,
    },
    // La bordure plus épaisse ne décale pas le contenu.
    optionOn: { borderWidth: 2, borderColor: color.border.focus, paddingHorizontal: space.lg - 1, paddingVertical: 13 },
    optionOff: { borderWidth: 1, borderColor: color.border.default },
    texts: { flex: 1, minWidth: 0, gap: 2 },
  }),
);
