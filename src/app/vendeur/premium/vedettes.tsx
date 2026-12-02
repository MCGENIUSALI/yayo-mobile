import { router } from 'expo-router';
import { ArrowDown, ArrowUp, LayoutGrid, MessageSquareText, Plus, ShoppingBag, Star, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { products } from '@/domain/catalog';
import { useStore } from '@/store/AppStore';
import { FEATURED_MAX, moveSection, SECTION_LABEL, toggleFeatured, useLookDraft, type SectionKey } from '@/store/serverLook';
import { useSeller } from '@/store/useSeller';
import { color, radius, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Form';
import { BottomBar, Card, Content, Screen } from '@/ui/Layout';
import { PressableScale } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { ProductTag } from '@/ui/Social';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const ICON: Record<SectionKey, LucideIcon> = { featured: Star, collections: LayoutGrid, reviews: MessageSquareText };

/** SV22 · Vedettes et sections (US-33) : 3 vedettes au plus, parmi les produits en ligne ; « Tous les produits » toujours en dernier. */
export default function LookFeatured() {
  const { shop } = useSeller();
  const { state } = useStore();
  const [, d, update] = useLookDraft();
  const [picking, setPicking] = useState(false);
  const online = useMemo(() => Object.values(products).filter((p) => p.shopId === shop?.shopId), [shop?.shopId]);
  const featured = d.featured.filter((id) => products[id]);
  const collections = Object.values(state.content.collections).filter((c) => c.shopId === shop?.shopId && c.status === 'published').length;
  const subtitle: Record<SectionKey, string> = {
    featured: 'En haut de ta boutique',
    collections: `${collections} collection${collections > 1 ? 's' : ''} publiée${collections > 1 ? 's' : ''}`,
    reviews: 'Note et derniers avis',
  };

  return (
    <Screen>
      <TopAppBar title="Vedettes et sections" />
      <Content gap={space.xl}>
        <View style={{ gap: space.md }}>
          <View style={styles.row}>
            <Text variant="labelL" style={{ flex: 1 }}>
              Produits vedettes ({featured.length}/{FEATURED_MAX})
            </Text>
            <Button label="Ajouter" variant="ghost" size="S" leadingIcon={Plus} disabled={featured.length >= FEATURED_MAX} onPress={() => setPicking(true)} />
          </View>
          {featured.map((id) => (
            <ProductTag key={id} productId={id} tone="light" actionLabel="Retirer" onAdd={() => update({ featured: featured.filter((x) => x !== id) })} />
          ))}
          {featured.length === 0 ? (
            <Text variant="bodyS" color={color.text.secondary}>
              Choisis jusqu’à 3 produits en ligne à montrer en premier.
            </Text>
          ) : null}
        </View>

        <Section title="Sections de la boutique">
          <Card gap={0}>
            {d.sections.map((k, i) => {
              const Icon = ICON[k];
              const on = !d.hidden.includes(k);
              return (
                <View key={k} style={styles.section}>
                  <Icon size={20} color={color.icon.primary} strokeWidth={2} />
                  <View style={{ flex: 1 }}>
                    <Text variant="labelM">{SECTION_LABEL[k]}</Text>
                    <Text variant="bodyS" color={color.text.secondary}>
                      {subtitle[k]}
                    </Text>
                  </View>
                  <Mover label={`Monter ${SECTION_LABEL[k]}`} icon={ArrowUp} disabled={i === 0} onPress={() => update({ sections: moveSection(d.sections, k, -1) })} />
                  <Mover label={`Descendre ${SECTION_LABEL[k]}`} icon={ArrowDown} disabled={i === d.sections.length - 1} onPress={() => update({ sections: moveSection(d.sections, k, 1) })} />
                  <Switch
                    accessibilityLabel={`Afficher ${SECTION_LABEL[k]}`}
                    value={on}
                    onValueChange={(v) => update({ hidden: v ? d.hidden.filter((x) => x !== k) : [...d.hidden, k] })}
                    trackColor={{ false: color.border.strong, true: color.bg.success }}
                    thumbColor={color.bg.surface}
                  />
                </View>
              );
            })}
            <View style={styles.section}>
              <ShoppingBag size={20} color={color.icon.primary} strokeWidth={2} />
              <View style={{ flex: 1 }}>
                <Text variant="labelM">Tous les produits</Text>
                <Text variant="bodyS" color={color.text.secondary}>
                  Toujours affichée, en dernier
                </Text>
              </View>
            </View>
          </Card>
          <Text variant="bodyS" color={color.text.secondary}>
            Utilise les flèches pour changer l’ordre des sections.
          </Text>
        </Section>
      </Content>
      <BottomBar>
        <Button label="Voir l’aperçu" fill onPress={() => router.push('/vendeur/premium/apercu')} />
      </BottomBar>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="Ajouter une vedette">
        {online.filter((p) => !featured.includes(p.id)).length === 0 ? (
          <Text variant="bodyM" color={color.text.secondary}>
            Aucun autre produit en ligne.
          </Text>
        ) : null}
        {online
          .filter((p) => !featured.includes(p.id))
          .map((p) => (
            <ProductTag
              key={p.id}
              productId={p.id}
              tone="light"
              actionLabel="Choisir"
              onAdd={() => {
                update({ featured: toggleFeatured(featured, p.id) });
                setPicking(false);
              }}
            />
          ))}
      </Sheet>
    </Screen>
  );
}

function Mover({ label, icon: Icon, disabled, onPress }: { label: string; icon: LucideIcon; disabled: boolean; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} haptic="selection" style={styles.mover}>
      <Icon size={18} color={disabled ? color.icon.disabled : color.icon.secondary} strokeWidth={2} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  section: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  mover: { width: 32, height: 32, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
