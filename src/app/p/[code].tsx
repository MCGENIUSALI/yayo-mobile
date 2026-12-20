import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { BadgeCheck, Clock, Link2Off, MapPin, Plus, Smartphone } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { deliverySlots } from '@/domain/catalog';
import { formatFC } from '@/domain/money';
import { timeLeft, type PayLinkPage } from '@/domain/payLinks';
import { detectOperator, formatLocalMsisdn } from '@/domain/paymentProvider';
import type { PaymentMethod } from '@/domain/types';
import { buyerAddresses, defaultAddressId } from '@/domain/state';
import { isServerMode } from '@/lib/supabase';
import { useStore } from '@/store/AppStore';
import { openLink, payLink } from '@/store/serverPayLinks';
import { affiliationOpen, attachReferral, lastClick } from '@/store/serverAffiliate';
import { distanceOpen, pointKey, useDeliveryQuotes } from '@/store/serverDelivery';
import { momoOpen, requestDeposit } from '@/store/serverPayments';
import { useServerRules } from '@/store/serverRules';
import { useOpenWithAccount } from '@/store/useRequireAccount';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { EscrowBanner, SummaryRow } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { guaranteedUntil, QuoteCard } from '@/ui/DeliveryQuote';
import { Chip, Section, SelectCard, TextField } from '@/ui/Form';
import { MapPointRow } from '@/ui/MapPoint';
import { BottomBar, Card, Content, Divider, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { EmptyState } from '@/ui/Seller';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const METHODS: { id: PaymentMethod; title: string; subtitle: string; icon: typeof Smartphone }[] = [
  { id: 'mobile_money', title: 'Mobile Money', subtitle: 'M-Pesa, Orange Money, Airtel Money', icon: Smartphone },
];

/**
 * Lien de paiement (maquette p. 27) : la page qu'ouvre un client depuis
 * WhatsApp. Visible sans compte ; pour payer, il se connecte (son numéro sert
 * au suivi et au code de réception), choisit l'adresse, le créneau et le moyen.
 * Prix, frais et total viennent de la base, comme pour le panier.
 */
export default function PayLinkScreen() {
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const code = String(raw ?? '').toUpperCase();
  const { state, server } = useStore();
  const toast = useToast();
  const openWithAccount = useOpenWithAccount();
  const signedIn = !!state.auth.session;
  const [page, setPage] = useState<PayLinkPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'product' | 'checkout'>('product');
  const [variantId, setVariantId] = useState<string | undefined>();
  const [pickedAddress, setAddressId] = useState<string | undefined>();
  const [slotId, setSlotId] = useState<string>(deliverySlots[0]?.id ?? 'asap');
  const [method, setMethod] = useState<PaymentMethod>('mobile_money');
  const [msisdn, setMsisdn] = useState('');
  const rules = useServerRules();
  const momoAllowed = momoOpen(rules);
  // C2b : même prix à la distance que le panier quand YA YO l'ouvre (sinon forfait du lien).
  const byDistance = distanceOpen(rules);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (track: boolean) => {
      const r = await openLink(code, track);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setError(null);
      setPage(r.value);
      setVariantId((v) => v ?? r.value.variantId ?? (r.value.product.variants.length === 1 ? r.value.product.variants[0]?.id : undefined));
    },
    [code],
  );
  // Une ouverture comptée par visite ; au retour (adresse ajoutée, connexion), la page est relue sans compter.
  const tracked = useRef(false);
  useFocusEffect(
    useCallback(() => {
      void load(!tracked.current);
      tracked.current = true;
    }, [load]),
  );

  const addresses = useMemo(() => buyerAddresses(state), [state]);
  const fallback = defaultAddressId(state);
  // D13 : l'adresse par défaut est proposée d'abord.
  const addressId = addresses.some((a) => a.id === pickedAddress) ? pickedAddress : fallback;
  const shopIds = useMemo(() => (page ? [page.shop.id] : []), [page]);
  const [quotes, retry] = useDeliveryQuotes(byDistance && step === 'checkout', addressId, shopIds, pointKey(addresses.find((a) => a.id === addressId)));
  const quote = quotes.status === 'ready' ? quotes.quotes[0] : undefined;

  if (!isServerMode()) {
    return (
      <Screen>
        <TopAppBar title="Lien de paiement" />
        <Content>
          <EmptyState icon={Link2Off} title="Lien indisponible" body="Les liens de paiement demandent le serveur YA YO : ils ne fonctionnent pas en démo." />
        </Content>
      </Screen>
    );
  }
  if (error || !page) {
    return (
      <Screen>
        <TopAppBar title="Lien de paiement" />
        <Content>
          {error ? (
            <EmptyState icon={Link2Off} title="Lien introuvable" body={error} action={<Button label="Découvrir YA YO" onPress={() => router.replace('/')} />} />
          ) : (
            <Text variant="bodyM" color={color.text.secondary}>
              Chargement du lien…
            </Text>
          )}
        </Content>
      </Screen>
    );
  }

  const p = page.product;
  const items = p.price * page.qty;
  const deliveryFee = byDistance ? quote?.fee : page.deliveryFee;
  const total = items + (deliveryFee ?? 0);
  const closed = page.status === 'paid' || page.status === 'expired' || !page.available;
  const fixedColor = page.variantId ? p.variants.find((v) => v.id === page.variantId)?.color : undefined;

  const goCheckout = () => {
    if (!variantId) {
      haptic('warning');
      toast('Choisis une couleur.', 'danger');
      return;
    }
    if (!signedIn) {
      openWithAccount({ pathname: '/p/[code]', params: { code } }, 'Connecte-toi pour acheter');
      return;
    }
    setStep('checkout');
  };

  const pay = async () => {
    if (busy) return;
    if (method !== 'mobile_money' || !momoAllowed) {
      haptic('warning');
      toast(method === 'card' ? 'Le paiement par carte n’est pas encore ouvert. Choisis Mobile Money.' : 'Le paiement Mobile Money arrive bientôt sur YA YO : ce lien ne peut pas encore être payé.', 'danger');
      return;
    }
    const digits = msisdn.replace(/\D/g, '');
    if (method === 'mobile_money' && (digits.length !== 9 || !detectOperator(digits))) {
      haptic('warning');
      toast('Saisis un numéro M-Pesa, Orange Money ou Airtel Money.', 'danger');
      return;
    }
    if (!addressId) {
      haptic('warning');
      toast('Choisis une adresse de livraison.', 'danger');
      return;
    }
    if (byDistance && !quote) {
      haptic('warning');
      toast('Attends le calcul du prix de la livraison.', 'danger');
      return;
    }
    setBusy(true);
    const r = await payLink({ code, variantId, addressId, slotId, method, note, msisdn: digits, momoOpen: momoAllowed, quoteIds: quote ? [quote.id] : undefined });
    if (!r.ok) {
      setBusy(false);
      haptic('warning');
      toast(r.message, 'danger');
      if (r.code === 'QUOTE_EXPIRED') retry();
      void load(false);
      return;
    }
    if (affiliationOpen(rules)) {
      // Lien d'affilié cliqué avant (7 jours) : figé sur la commande avant le paiement.
      const click = await lastClick();
      if (click) await attachReferral(r.value, { clickId: click.id }).catch(() => undefined);
    }
    if (method === 'mobile_money') {
      const d = await requestDeposit(r.value);
      if (!d.ok) toast(d.message, 'danger');
      await server.reloadOrders(r.value);
      setBusy(false);
      router.push('/achat/validation');
      return;
    }
    await server.reloadOrders(r.value);
    setBusy(false);
    haptic('success');
    router.replace('/achat/confirmee');
  };

  if (step === 'checkout') {
    return (
      <Screen>
        <TopAppBar title="Paiement" onBack={() => setStep('product')} />
        <Content gap={space.xl}>
          <Section title="Adresse de livraison">
            <View style={{ gap: space.md }} accessibilityRole="radiogroup">
              {addresses.length === 0 ? <Alert tone="info" icon={MapPin} title="Aucune adresse enregistrée" body="Ajoute l’adresse où le livreur doit t’apporter ton colis." /> : null}
              {addresses.map((a) => (
                <SelectCard
                  key={a.id}
                  align="start"
                  icon={MapPin}
                  title={a.label}
                  lines={[{ text: a.line }, ...(a.landmark ? [{ text: a.landmark, tone: 'secondary' as const }] : [])]}
                  selected={addressId === a.id}
                  onPress={() => setAddressId(a.id)}
                />
              ))}
            </View>
            {addresses.find((a) => a.id === addressId) ? <MapPointRow address={addresses.find((a) => a.id === addressId)!} /> : null}
            <Button label="Ajouter une adresse" variant="ghost" size="M" leadingIcon={Plus} style={styles.addBtn} onPress={() => router.push('/compte/adresse')} />
          </Section>
          <Section title="Créneau de livraison">
            <View style={styles.chips} accessibilityRole="radiogroup">
              {deliverySlots.map((s) => (
                <Chip key={s.id} label={s.label} selected={slotId === s.id} onPress={() => setSlotId(s.id)} />
              ))}
            </View>
          </Section>
          {byDistance && addressId ? (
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
              {quotes.status === 'ready' && quote ? (
                <>
                  <QuoteCard shop={page.shop.name} quote={quote} />
                  <Alert tone="info" icon={Clock} title="Prix garanti 15 min" body={`Ce prix est bloqué jusqu’à ${guaranteedUntil(quotes.quotes)}. Passé ce délai, il est recalculé.`} />
                </>
              ) : null}
            </Section>
          ) : null}
          <TextField label="Indication pour le livreur (facultatif)" placeholder="Portail bleu, face à la pharmacie" value={note} muted maxLength={140} onChangeText={setNote} />
          <Section title="Comment veux-tu payer ?">
            <View style={{ gap: space.md }} accessibilityRole="radiogroup">
              {METHODS.map((m) => (
                <SelectCard key={m.id} icon={m.icon} title={m.title} lines={[{ text: m.subtitle }]} selected={method === m.id} onPress={() => setMethod(m.id)} />
              ))}
            </View>
          </Section>
          {method === 'mobile_money' ? (
            <TextField
              label="Numéro Mobile Money"
              prefix="phone-cd"
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              placeholder="81 234 5678"
              value={msisdn}
              maxLength={11}
              onChangeText={(v) => setMsisdn(formatLocalMsisdn(v))}
            />
          ) : null}
          <Card gap={space.sm}>
            <SummaryRow label={page.qty > 1 ? `${p.name} × ${page.qty}` : p.name} value={formatFC(items)} />
            <SummaryRow label="Livraison" value={deliveryFee == null ? '…' : formatFC(deliveryFee)} />
            <Divider />
            <SummaryRow label="Total" value={formatFC(total)} type="total" />
          </Card>
          <EscrowBanner variant="detailed" />
        </Content>
        <BottomBar>
          <Button label={`Payer ${formatFC(total)}`} loading={busy} disabled={byDistance && !quote} haptic="medium" onPress={pay} fill />
        </BottomBar>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopAppBar title={page.shop.name} />
      <Content gap={space.lg}>
        <View style={styles.photo}>{p.photo ? <Image source={p.photo} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} /> : null}</View>
        <View style={styles.shop}>
          <Text variant="labelM">{page.shop.name}</Text>
          {page.shop.verified ? <Badge label="Vendeur vérifié" icon={BadgeCheck} tone="success" /> : null}
        </View>
        <Text variant="h3">{p.name}</Text>
        <View style={styles.price}>
          <Text variant="priceL">{formatFC(p.price)}</Text>
          {p.compareAt ? (
            <Text variant="bodyM" color={color.text.tertiary} style={{ textDecorationLine: 'line-through' }}>
              {formatFC(p.compareAt)}
            </Text>
          ) : null}
        </View>
        {page.qty > 1 ? (
          <Text variant="bodyM" color={color.text.secondary}>
            Quantité : {page.qty}
          </Text>
        ) : null}

        {fixedColor ? (
          <Text variant="bodyM" color={color.text.secondary}>
            Couleur : {fixedColor}
          </Text>
        ) : p.variants.length > 1 ? (
          <Section title="Couleur">
            <View style={styles.chips} accessibilityRole="radiogroup">
              {p.variants.map((v) => (
                <Chip key={v.id} label={v.color || 'Unique'} selected={variantId === v.id} onPress={() => setVariantId(v.id)} />
              ))}
            </View>
          </Section>
        ) : null}

        {page.status === 'paid' ? <Alert tone="info" title="Ce lien a déjà été payé" body="Demande un nouveau lien au vendeur pour un autre achat." /> : null}
        {page.status === 'expired' ? <Alert tone="warning" icon={Clock} title="Ce lien a expiré" body="Demande au vendeur de le prolonger ou de t’en envoyer un nouveau." /> : null}
        {!page.available && page.status !== 'paid' ? <Alert tone="warning" title="Produit indisponible" body="Ce produit n’est plus en vente pour le moment." /> : null}
        {!closed ? (
          <Text variant="caption" color={color.text.secondary}>
            Lien valable encore {timeLeft(page.expiresAt, new Date().toISOString())} · {byDistance ? 'livraison calculée selon ton adresse' : `livraison ${formatFC(page.deliveryFee)}`}
          </Text>
        ) : null}
        <EscrowBanner variant="detailed" />
      </Content>
      <BottomBar>
        <Button label={`Acheter · ${formatFC(items)}`} disabled={closed} haptic="medium" onPress={goCheckout} fill />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  photo: { width: '100%', aspectRatio: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.bg.surfaceSunken },
  shop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  price: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  addBtn: { alignSelf: 'flex-start', paddingHorizontal: 0 },
}));
