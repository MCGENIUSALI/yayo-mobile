import { Redirect, router } from 'expo-router';
import { Clock, MapPin, Package, Plus } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { deliverySlots } from '@/domain/catalog';
import { formatFC } from '@/domain/money';
import { summarizeCart } from '@/domain/pricing';
import { isServerMode } from '@/lib/supabase';
import { buyerAddresses, defaultAddressId } from '@/domain/state';
import { useStore } from '@/store/AppStore';
import { distanceOpen, useDeliveryQuotes, type DeliveryQuote } from '@/store/serverDelivery';
import { useServerRules } from '@/store/serverRules';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { SummaryRow } from '@/ui/Commerce';
import { Alert } from '@/ui/Feedback';
import { CheckoutSteps, Chip, Section, SelectCard, TextField } from '@/ui/Form';
import { BottomBar, Card, Content, Divider, Screen } from '@/ui/Layout';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** C2 · Livraison — étape 1 sur 3 : adresse et créneau. Inputs are kept in the store draft. */
export default function DeliveryStep() {
  const { state, dispatch } = useStore();
  const { draft } = state;
  const groups = useMemo(() => summarizeCart(state.cart, state.promoCode).groups, [state.cart, state.promoCode]);
  const parcels = groups.length;
  // C2b : prix à la distance quand YA YO l'ouvre (sinon forfait par vendeur, inchangé).
  const rules = useServerRules();
  const byDistance = isServerMode() && distanceOpen(rules);
  const shopIds = useMemo(() => groups.map((g) => g.shop.id), [groups]);
  const addresses = useMemo(() => buyerAddresses(state), [state]);
  const fallback = defaultAddressId(state);
  const selected = addresses.some((a) => a.id === draft.addressId);
  // D13: the default address is proposed first and preselected.
  useEffect(() => {
    if (!selected && fallback) dispatch({ type: 'draft/update', patch: { addressId: fallback } });
  }, [selected, fallback, dispatch]);
  const [quotes, retry] = useDeliveryQuotes(byDistance, selected ? draft.addressId : undefined, shopIds);
  const priced = !byDistance || quotes.status === 'ready';

  if (state.cart.length === 0) return <Redirect href="/panier" />;

  return (
    <Screen>
      <TopAppBar title="Livraison" />
      <Content gap={space.xl}>
        <CheckoutSteps step={1} label="Adresse et créneau" />

        <Section title="Adresse de livraison">
          <View style={{ gap: space.md }} accessibilityRole="radiogroup">
            {addresses.length === 0 ? (
              <Alert tone="info" icon={MapPin} title="Aucune adresse enregistrée" body="Ajoute l’adresse où le livreur doit t’apporter ton colis." />
            ) : null}
            {addresses.map((a) => (
              <SelectCard
                key={a.id}
                align="start"
                icon={MapPin}
                title={a.label}
                lines={[{ text: a.line }, ...(a.landmark ? [{ text: a.landmark, tone: 'secondary' as const }] : []), { text: a.phone, tone: 'tertiary' }]}
                selected={draft.addressId === a.id}
                onPress={() => dispatch({ type: 'draft/update', patch: { addressId: a.id } })}
              />
            ))}
          </View>
          <Button
            label="Ajouter une adresse"
            variant="ghost"
            size="M"
            leadingIcon={Plus}
            style={styles.addBtn}
            onPress={() => router.push('/compte/adresse')}
          />
        </Section>

        <Section title="Créneau de livraison">
          <View style={styles.chips} accessibilityRole="radiogroup">
            {deliverySlots.map((s) => (
              <Chip
                key={s.id}
                label={s.label}
                selected={draft.slotId === s.id}
                onPress={() => dispatch({ type: 'draft/update', patch: { slotId: s.id } })}
              />
            ))}
          </View>
        </Section>

        {byDistance && selected ? (
          <Section title="Prix de la livraison">
            {quotes.status === 'loading' ? (
              <Text variant="bodyS" color={color.text.secondary}>
                Calcul de la distance…
              </Text>
            ) : null}
            {quotes.status === 'error' ? (
              <View style={{ gap: space.sm }}>
                <Alert tone="danger" title="Livraison non calculée" body={quotes.message} />
                <Button label="Recalculer" variant="ghost" size="M" style={styles.addBtn} onPress={retry} />
              </View>
            ) : null}
            {quotes.status === 'ready'
              ? groups.map((g) => {
                  const q = quotes.quotes.find((x) => x.shopId === g.shop.id);
                  return q ? <QuoteCard key={g.shop.id} shop={g.shop.name} quote={q} /> : null;
                })
              : null}
            {quotes.status === 'ready' ? (
              <Alert
                tone="info"
                icon={Clock}
                title="Prix garanti 15 min"
                body={`Ce prix est bloqué jusqu’à ${guaranteedUntil(quotes.quotes)}. Passé ce délai, il est recalculé.`}
              />
            ) : null}
          </Section>
        ) : null}

        <TextField
          label="Indication pour le livreur (facultatif)"
          placeholder="Portail bleu, face à la pharmacie"
          value={draft.note}
          muted
          maxLength={140}
          returnKeyType="done"
          onChangeText={(note) => dispatch({ type: 'draft/update', patch: { note } })}
        />

        <Alert
          tone="info"
          icon={Package}
          title={parcels > 1 ? `${parcels} colis, ${parcels} livraisons` : '1 colis, 1 livraison'}
          body={
            parcels > 1
              ? 'Chaque vendeur expédie séparément. Tu recevras un code de réception par colis.'
              : 'Tu recevras un code de réception à donner au livreur.'
          }
        />
      </Content>
      <BottomBar>
        <Button label="Continuer vers le paiement" disabled={!selected || !priced} onPress={() => router.push('/achat/paiement')} fill />
      </BottomBar>
    </Screen>
  );
}

/** One seller's price: flat fee, distance, duration with traffic, rush hour, rounding (C2b). */
function QuoteCard({ shop, quote: q }: { shop: string; quote: DeliveryQuote }) {
  const d = q.detail;
  const km = d.km.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return (
    <Card gap={space.sm}>
      <Text variant="labelM">{shop}</Text>
      <SummaryRow label="Forfait" value={formatFC(d.base)} />
      <SummaryRow label={`Distance · ${km} km`} value={formatFC(d.by_km)} />
      <SummaryRow label={`Durée du trajet · ${d.minutes} min`} value={formatFC(d.by_minute)} />
      {d.peak ? <SummaryRow label={`Heure de pointe (×${String(d.multiplier).replace('.', ',')})`} value={`+ ${formatFC(d.peak_extra)}`} /> : null}
      <Divider />
      <SummaryRow label="Livraison (arrondie au 500 FC)" value={formatFC(q.fee)} type="total" />
    </Card>
  );
}

function guaranteedUntil(quotes: DeliveryQuote[]): string {
  const first = Math.min(...quotes.map((q) => new Date(q.expiresAt).getTime()));
  const t = new Date(first);
  return `${t.getHours()} h ${String(t.getMinutes()).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  addBtn: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
