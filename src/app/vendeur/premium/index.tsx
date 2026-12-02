import { router } from 'expo-router';
import { ImageIcon, LayoutList, Palette, Sparkles, Star, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { premiumPrice, useLookDraft } from '@/store/serverLook';
import { useServerRules } from '@/store/serverRules';
import { color, radius, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Section } from '@/ui/Form';
import { BottomBar, Card, Content, Screen } from '@/ui/Layout';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const PERKS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: ImageIcon, title: 'Bannière et logo', body: 'Une photo de couverture et ton logo' },
  { icon: Palette, title: 'Couleur d’accent', body: 'Au choix parmi 6 couleurs YA YO' },
  { icon: Star, title: 'Produits vedettes', body: 'Jusqu’à 3 produits en haut de ta boutique' },
  { icon: LayoutList, title: 'Ordre des sections', body: 'Vedettes, collections, avis, tous les produits' },
];

/** SV19 · Découvrir Premium (US-33). Le prix vient des réglages YA YO ; tant qu'il n'est pas fixé, il est affiché « à fixer ». */
export default function PremiumOffer() {
  const toast = useToast();
  const rules = useServerRules();
  const [mine] = useLookDraft();
  const price = premiumPrice(rules);
  const active = mine.status === 'ready' && mine.mine.active;
  return (
    <Screen>
      <TopAppBar title="Boutique Premium" />
      <Content gap={space.xl}>
        <View style={styles.hero}>
          <Sparkles size={28} color={color.icon.accent} strokeWidth={2} />
          <Text variant="h4">Fais de ta boutique une vitrine à ton image</Text>
          <Text variant="bodyS" color={color.text.secondary}>
            Ta boutique garde le design YA YO, avec ta bannière, ton logo, ta couleur et tes produits mis en avant.
          </Text>
        </View>
        <Section title="Ce que tu débloques">
          <Card gap={space.md}>
            {PERKS.map((p) => (
              <View key={p.title} style={styles.perk}>
                <View style={styles.perkIcon}>
                  <p.icon size={20} color={color.icon.primary} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="labelM">{p.title}</Text>
                  <Text variant="bodyS" color={color.text.secondary}>
                    {p.body}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        </Section>
        <Card gap={space.xs}>
          <Text variant="labelS" color={color.text.secondary}>
            Premium · mensuel
          </Text>
          <Text variant="priceL">{price.month ? `${price.month} $ / mois` : 'Prix à fixer'}</Text>
          <Text variant="bodyS" color={color.text.secondary}>
            Sans engagement, résiliable depuis Ma boutique. La commission de 10 % sur les ventes ne change pas.
          </Text>
        </Card>
      </Content>
      <BottomBar>
        <Button
          label={active ? 'Personnaliser ma boutique' : 'Essayer Premium'}
          fill
          onPress={() =>
            active
              ? router.push('/vendeur/premium/apparence')
              : toast('L’abonnement Premium ouvre bientôt : son prix n’est pas encore fixé par YA YO.')
          }
        />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.bg.accentSubtle, borderRadius: radius.lg, padding: space.xl, gap: space.sm },
  perk: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  perkIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.bg.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
});
