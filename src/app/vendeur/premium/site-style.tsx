import { router } from 'expo-router';
import { Columns2, LayoutGrid, LayoutList, Rows3, Shapes, Square } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BACKGROUNDS, CARDS, CORNERS, LAYOUTS, TITLE_FONTS, type LayoutKey } from '@/domain/minisite';
import { color, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { BottomBar, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { ColorDots, Group, OptionTile, SitePreview, Tiles, useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const LAYOUT_ICON: Record<LayoutKey, typeof LayoutGrid> = {
  vitrine: Rows3,
  douce: Square,
  grille: LayoutGrid,
  liste: LayoutList,
  rayons: Columns2,
  mosaique: Shapes,
};

/** 2 · Couleur et style (maquettes p. 35 à 39) : chaque choix change l'aperçu en haut immédiatement. */
export default function SiteStyle() {
  const e = useSiteEditor();
  const gate = premiumGate(e.mine, 'Couleur et style');
  if (gate) return gate;
  const s = e.site;
  const layout = LAYOUTS.find((l) => l.key === s.layout)!;
  return (
    <Screen>
      <TopAppBar title="Couleur et style" />
      <View style={styles.top}>
        <SitePreview e={e} height={180} />
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Group title="Couleur de la marque" note="1 seule couleur">
          <ColorDots value={s.color} onChange={(c) => e.setSite({ color: c })} />
          <Text variant="caption" color={color.text.tertiary}>
            Une seule couleur : boutons, bandeau, prix barrés. Le reste reste noir et blanc.
          </Text>
        </Group>

        <Group title="Style des titres">
          <Tiles>
            {TITLE_FONTS.map((f) => (
              <OptionTile key={f.key} label={f.label} selected={s.font === f.key} onPress={() => e.setSite({ font: f.key })}>
                <Text
                  style={{
                    fontFamily: f.family,
                    fontSize: 18,
                    color: color.text.primary,
                  }}
                >
                  {f.upper ? 'AA' : 'Aa'}
                </Text>
              </OptionTile>
            ))}
          </Tiles>
          <Text variant="caption" color={color.text.tertiary}>
            {TITLE_FONTS.find((f) => f.key === s.font)?.pitch} Les prix, les boutons et les textes longs restent en Inter.
          </Text>
        </Group>

        <Group title="Mise en page">
          <Tiles>
            {LAYOUTS.map((l) => {
              const Icon = LAYOUT_ICON[l.key];
              return (
                <OptionTile key={l.key} label={l.label} selected={s.layout === l.key} onPress={() => e.setSite({ layout: l.key })}>
                  <Icon size={18} color={color.icon.primary} strokeWidth={2} />
                </OptionTile>
              );
            })}
          </Tiles>
          <Text variant="caption" color={color.text.tertiary}>
            {layout.pitch} Idéal pour : {layout.ideal.charAt(0).toLowerCase() + layout.ideal.slice(1)}
          </Text>
        </Group>

        <Group title="Coins">
          <Tiles>
            {CORNERS.map((c) => (
              <OptionTile key={c.key} label={c.label} selected={s.corners === c.key} onPress={() => e.setSite({ corners: c.key })} width="23%">
                <View style={[styles.corner, { borderRadius: c.key === 'pilule' ? 12 : c.px / 2 }]} />
              </OptionTile>
            ))}
          </Tiles>
        </Group>

        <Group title="Cartes">
          <Tiles>
            {CARDS.map((c) => (
              <OptionTile key={c.key} label={c.label} selected={s.cards === c.key} onPress={() => e.setSite({ cards: c.key })}>
                <View style={[styles.card, c.key === 'contour' ? styles.cardLine : c.key === 'ombre' ? styles.cardShadow : styles.cardFlat]} />
              </OptionTile>
            ))}
          </Tiles>
        </Group>

        <Group title="Fond de page">
          <View style={styles.bgRow}>
            {BACKGROUNDS.map((b) => {
              const on = s.background === b.key;
              return <Button key={b.key} label={b.label} size="S" variant={on ? 'primary' : 'outline'} onPress={() => e.setSite({ background: b.key })} />;
            })}
          </View>
          <Text variant="caption" color={color.text.tertiary}>
            {BACKGROUNDS.find((b) => b.key === s.background)?.pitch}
          </Text>
        </Group>
      </ScrollView>
      <BottomBar>
        <Button label="Terminé" fill onPress={() => router.back()} />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  top: { paddingHorizontal: space.screen, paddingBottom: space.md },
  body: {
    paddingHorizontal: space.screen,
    paddingBottom: space.xl,
    gap: space.xl,
  },
  corner: {
    width: 28,
    height: 18,
    borderWidth: 2,
    borderColor: color.text.primary,
  },
  card: {
    width: 34,
    height: 22,
    borderRadius: 4,
    backgroundColor: color.bg.surface,
  },
  cardLine: { borderWidth: 1, borderColor: color.border.default },
  cardShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  cardFlat: { backgroundColor: color.bg.surfaceSunken },
  bgRow: { flexDirection: 'row', gap: space.sm },
}));
