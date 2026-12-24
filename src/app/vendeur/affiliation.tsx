import { router } from 'expo-router';
import { Gift, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatFC } from '@/domain/money';
import { isServerMode } from '@/lib/supabase';
import { affiliationOpen, loadShopRate, RATE_CHOICES, saveShopRate, shopShare } from '@/store/serverAffiliate';
import { useServerRules } from '@/store/serverRules';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { SummaryRow } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { Chip, Section, SelectCard } from '@/ui/Form';
import { BottomBar, Card, Content, Divider, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { EmptyState } from '@/ui/Seller';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const EXAMPLE = 45000;

/**
 * V21 · Affiliation de ma boutique (US-34). La boutique choisit ce qu'elle
 * reverse aux clients qui font vendre ses produits (5 % par défaut, 3 à 15 %),
 * pris sur sa part ; la commission YA YO de 10 % ne change pas.
 */
export default function ShopAffiliation() {
  const toast = useToast();
  const rules = useServerRules();
  const open = isServerMode() && affiliationOpen(rules);
  const [loaded, setLoaded] = useState(false);
  const [on, setOn] = useState(true);
  const [rate, setRate] = useState<number>(5);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isServerMode()) return;
    let live = true;
    void loadShopRate().then((r) => {
      if (!live) return;
      if (r.ok) {
        setOn(r.value != null);
        if (r.value != null) setRate(r.value);
      } else toast(r.message, 'danger');
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [toast]);

  if (!isServerMode() || (rules && !open)) {
    return (
      <Screen>
        <TopAppBar title="Affiliation" />
        <Content>
          <EmptyState icon={Gift} title="Bientôt sur YA YO" body="L’affiliation n’est pas encore ouverte." />
        </Content>
      </Screen>
    );
  }

  const min = Number(rules?.affiliate_min_rate ?? 3);
  const max = Number(rules?.affiliate_max_rate ?? 15);
  const choices = RATE_CHOICES.filter((r) => r >= min && r <= max);
  const s = shopShare(EXAMPLE, on ? rate : null, Number(rules?.commission_rate ?? 0.1));

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const r = await saveShopRate(on ? rate : null);
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      toast(r.message, 'danger');
      return;
    }
    haptic('success');
    toast(on ? `Affiliation à ${rate} % enregistrée.` : 'Affiliation désactivée.', 'success');
    router.back();
  };

  return (
    <Screen>
      <TopAppBar title="Affiliation de ma boutique" />
      <Content gap={space.xl}>
        <Section title="Affiliation">
          <View style={{ gap: space.md }} accessibilityRole="radiogroup">
            <SelectCard icon={Users} title="Activée" lines={[{ text: 'Les clients qui partagent tes produits touchent une part des ventes livrées' }]} selected={on} onPress={() => setOn(true)} />
            <SelectCard icon={Gift} title="Désactivée" lines={[{ text: 'Tes produits ne rapportent rien aux affiliés' }]} selected={!on} onPress={() => setOn(false)} />
          </View>
        </Section>
        {on ? (
          <Section title="Part reversée à l’affilié">
            <View style={styles.chips} accessibilityRole="radiogroup">
              {choices.map((r) => (
                <Chip key={r} label={`${r} %`} selected={rate === r} onPress={() => setRate(r)} />
              ))}
            </View>
            <Text variant="bodyS" color={color.text.secondary}>
              Entre {min} et {max} % du prix des articles, hors livraison. Prise sur ta part, versée seulement quand la commande est livrée.
            </Text>
          </Section>
        ) : null}
        <Card gap={space.sm}>
          <SummaryRow label="Pour une vente de" value={formatFC(s.price)} />
          <SummaryRow label="Commission YA YO (10 %)" value={`− ${formatFC(s.yayo)}`} />
          {on ? <SummaryRow label={`Affilié (${rate} %)`} value={`− ${formatFC(s.affiliate)}`} /> : null}
          <Divider />
          <SummaryRow label="Tu reçois" value={formatFC(s.net)} type="total" />
        </Card>
        <Alert tone="info" title="Seulement les ventes partagées" body="Sans lien ni code d’affilié, tu reçois ta part habituelle. Le taux s’applique aux nouvelles commandes." />
      </Content>
      <BottomBar>
        <Button label="Enregistrer" loading={busy} disabled={!loaded} haptic="medium" onPress={save} fill />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
