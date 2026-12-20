import { router } from 'expo-router';
import { ImageIcon, LayoutList, Palette, Sparkles, Star, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { premiumPrice, startPremiumTrial, useLookDraft } from '@/store/serverLook';
import { useServerRules } from '@/store/serverRules';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Section } from '@/ui/Form';
import { BottomBar, Card, Content, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const PERKS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Sparkles, title: 'Ton mini-site', body: '6 mises en page, ou pars de zéro en 3 étapes' },
  { icon: ImageIcon, title: 'Grande image et bandeau', body: 'Ta photo en vitrine, ton annonce en couleur' },
  { icon: Palette, title: 'Ton style', body: 'Ta couleur, la police des titres, les coins, le fond' },
  { icon: Star, title: 'Les blocs de ton accueil', body: 'Produits, collections, vidéos, avis, à propos' },
  { icon: LayoutList, title: 'Brouillon, puis « Publier »', body: 'Rien n’est en ligne avant. Retour possible à la version précédente' },
];

/** SV19 · Découvrir Premium (US-33). Le prix vient des réglages YA YO ; tant qu'il n'est pas fixé, il est affiché « à fixer ». */
export default function PremiumOffer() {
  const toast = useToast();
  const rules = useServerRules();
  const [mine] = useLookDraft();
  const price = premiumPrice(rules);
  const active = mine.status === 'ready' && mine.mine.active;
  const trialUsed = mine.status === 'ready' && mine.mine.trialUsed === true;
  const [busy, setBusy] = useState(false);
  const tryIt = async () => {
    if (active) return router.push('/vendeur/premium/site');
    if (trialUsed) return router.push('/vendeur/premium/payer');
    setBusy(true);
    const r = await startPremiumTrial();
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      return toast(r.message, 'danger');
    }
    haptic('success');
    toast('Ton mois Premium offert commence.', 'success');
    router.push('/vendeur/premium/site');
  };
  return (
    <Screen>
      <TopAppBar title="Boutique Premium" />
      <Content gap={space.xl}>
        <View style={styles.hero}>
          <Sparkles size={28} color={color.icon.accent} strokeWidth={2} />
          <Text variant="h4">Fais de ta boutique une vitrine à ton image</Text>
          <Text variant="bodyS" color={color.text.secondary}>
            Choisis un template, ta couverture, tes couleurs et tes rubriques. Le panier et le paiement gardent le design YA YO.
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
          {price.month && !trialUsed ? (
            <Text variant="labelM" color={color.text.accent}>
              Premier mois offert{price.year ? ` · ou ${price.year} $ par an` : ''}
            </Text>
          ) : null}
          <Text variant="bodyS" color={color.text.secondary}>
            Sans engagement, résiliable depuis Ma boutique. La commission de 10 % sur les ventes ne change pas.
          </Text>
        </Card>
      </Content>
      <BottomBar>
        <Button
          label={active ? 'Personnaliser ma boutique' : trialUsed ? 'S’abonner à Premium' : 'Essayer Premium'}
          fill
          loading={busy}
          disabled={mine.status !== 'ready'}
          onPress={() => void tryIt()}
        />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  hero: { backgroundColor: color.bg.accentSubtle, borderRadius: radius.lg, padding: space.xl, gap: space.sm },
  perk: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  perkIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.bg.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
}));
