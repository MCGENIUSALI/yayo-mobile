import { router } from 'expo-router';
import { PencilRuler } from 'lucide-react-native';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { PRESETS, presetSite, type SiteSettings } from '@/domain/minisite';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Screen } from '@/ui/Layout';
import { MiniSiteView } from '@/ui/MiniSite';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic, PressableScale } from '@/ui/Pressable';
import { useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/**
 * Point de départ du mini-site : un modèle tout prêt (une boutique d'exemple par mise en page,
 * montrée avec TES produits), ou « Partir de zéro » en 3 étapes simples.
 */
export default function SiteStart() {
  const { width } = useWindowDimensions();
  const e = useSiteEditor();
  const gate = premiumGate(e.mine, 'Créer mon site');
  if (gate) return gate;
  const cardW = (width - space.screen * 2 - space.md) / 2;
  const use = (key: string) => {
    haptic('success');
    e.update({ site: presetSite(key, e.view.name, e.d.site) });
    router.replace('/vendeur/premium/site');
  };
  const shop = {
    name: e.view.name,
    initials: e.view.initials,
    logo: e.d.logo ?? e.view.logo,
  };

  return (
    <Screen>
      <TopAppBar title={e.d.site ? 'Changer de modèle' : 'Créer mon site'} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text variant="bodyM" color={color.text.secondary}>
          {e.d.site
            ? 'Ton contenu reste le même : seule l’allure change. Tu peux tout ajuster ensuite.'
            : 'Pars d’un modèle tout prêt, ou construis ton site pas à pas.'}
        </Text>

        <PressableScale
          onPress={() => router.push('/vendeur/premium/zero')}
          accessibilityRole="button"
          accessibilityLabel="Partir de zéro, en 3 étapes"
          haptic="selection"
          scaleTo={pressScale.card}
        >
          <View style={styles.zero}>
            <View style={styles.zeroIcon}>
              <PencilRuler size={22} color={color.icon.inverse} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="labelL">Partir de zéro</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                3 étapes : ton nom, ta couleur, ta mise en page. Rien d’autre à remplir.
              </Text>
            </View>
          </View>
        </PressableScale>

        <Text variant="h4">Ou choisis un modèle</Text>
        <View style={styles.grid}>
          {PRESETS.map((p) => {
            const site: SiteSettings = presetSite(p.key, e.view.name, e.d.site);
            const on = e.d.site?.preset === p.key;
            return (
              <PressableScale
                key={p.key}
                onPress={() => use(p.key)}
                accessibilityRole="button"
                accessibilityLabel={`Modèle ${p.label}, ${p.pitch}`}
                haptic="selection"
                scaleTo={pressScale.card}
              >
                <View style={[styles.card, { width: cardW }, on ? styles.cardOn : null]}>
                  <View style={styles.thumb} pointerEvents="none">
                    <View
                      style={{
                        width: 360,
                        transform: [{ scale: (cardW - 2) / 360 }],
                        transformOrigin: 'top left',
                      }}
                    >
                      <MiniSiteView compact site={site} shop={shop} heroImage={e.d.banner} items={e.items} collections={e.collections} width={360} />
                    </View>
                  </View>
                  <View style={styles.cardText}>
                    <Text variant="labelM">{p.label}</Text>
                    <Text variant="caption" color={color.text.secondary} numberOfLines={2}>
                      {p.pitch}
                    </Text>
                    <Text variant="caption" color={color.text.tertiary}>
                      Comme {p.example}
                    </Text>
                  </View>
                </View>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  body: {
    paddingHorizontal: space.screen,
    paddingBottom: space.screen,
    gap: space.lg,
  },
  zero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
    borderWidth: 1.5,
    borderColor: color.text.primary,
  },
  zeroIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: color.bg.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: {
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: color.border.subtle,
  },
  cardOn: { borderWidth: 2, borderColor: color.text.primary },
  thumb: {
    height: 190,
    overflow: 'hidden',
    backgroundColor: color.bg.surfaceMuted,
  },
  cardText: { padding: space.md, gap: 2 },
}));
