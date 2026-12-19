import { Redirect, router, useFocusEffect } from 'expo-router';
import { CreditCard, Lock, Smartphone } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { formatFC, formatUSD } from '@/domain/money';
import { detectOperator, formatLocalMsisdn } from '@/domain/paymentProvider';
import { plural } from '@/domain/format';
import { summarizeCart } from '@/domain/pricing';
import type { PaymentMethod } from '@/domain/types';
import { isServerMode } from '@/lib/supabase';
import { buyerAddresses } from '@/domain/state';
import { useStore } from '@/store/AppStore';
import { PAYMENT_CLOSED, placeCheckout } from '@/store/serverOrders';
import { affiliationOpen, attachReferral, lastClick, loadCreditBalance, parseRefCode, refCodeValid } from '@/store/serverAffiliate';
import { distanceOpen, keptQuotes, pointKey } from '@/store/serverDelivery';
import { momoOpen, requestDeposit } from '@/store/serverPayments';
import { useServerRules } from '@/store/serverRules';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { EscrowBanner, SummaryRow } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { CheckoutSteps, Section, SelectCard, TextField } from '@/ui/Form';
import { BottomBar, Card, Content, Divider, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { SwitchRow } from '@/ui/Seller';
import { readSaved } from '@/store/savedWallet';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const METHODS: { id: PaymentMethod; title: string; subtitle: string; icon: typeof Smartphone }[] = [
  { id: 'mobile_money', title: 'Mobile Money', subtitle: 'M-Pesa, Orange Money, Airtel Money', icon: Smartphone },
  { id: 'card', title: 'Carte bancaire', subtitle: 'Visa, Mastercard', icon: CreditCard },
];

/** C3 · Paiement — étape 2 sur 3 : moyen de paiement. */
export default function PaymentStep() {
  const { state, dispatch, server } = useStore();
  const toast = useToast();
  const { draft } = state;
  const summary = useMemo(() => summarizeCart(state.cart, state.promoCode), [state.cart, state.promoCode]);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [serverBusy, setServerBusy] = useState(false);
  const handled = useRef<string | null>(null);
  // Pas de paiement à la livraison (décision du 2026-12-01) : tout est payé en ligne.
  const rules = useServerRules();
  // Mobile Money passe par pawaPay ; YA YO l'ouvre avec le réglage momo_enabled.
  const momoAllowed = !isServerMode() || momoOpen(rules);
  const methods = METHODS;
  // C2b : livraison au prix des devis de C2 (relus par la base au paiement).
  const byDistance = isServerMode() && distanceOpen(rules);
  const quotes = byDistance ? keptQuotes(draft.addressId, summary.groups.map((g) => g.shop.id), pointKey(buyerAddresses(state).find((a) => a.id === draft.addressId))) : undefined;
  const deliveryTotal = quotes ? quotes.reduce((t, q) => t + q.fee, 0) : summary.deliveryTotal;
  const total = summary.total - summary.deliveryTotal + deliveryTotal;
  // US-34 : code de parrainage facultatif (l'emporte sur le dernier lien cliqué).
  const referral = isServerMode() && affiliationOpen(rules);
  const [refCode, setRefCode] = useState('');
  const [refError, setRefError] = useState<string | undefined>();
  // Gains d'affiliation : utilisés d'abord (D20b) ; si le solde couvre tout, plus de Mobile Money.
  const [balance, setBalance] = useState(0);
  const [useGains, setUseGains] = useState(true);
  const gainsOn = referral && useGains && balance > 0;
  const gains = gainsOn ? Math.min(balance, total) : 0;
  const rest = total - gains;
  const allGains = gainsOn && gains >= total && total > 0;
  const payMethod: PaymentMethod = allGains ? 'credit' : draft.method;
  // Un ancien brouillon « cash » (version précédente de l'app) repasse sur Mobile Money.
  useEffect(() => {
    if (draft.method === 'cash') dispatch({ type: 'draft/update', patch: { method: 'mobile_money' } });
  }, [draft.method, dispatch]);

  // Coming back from C4 / C6 re-enables the form.
  useFocusEffect(
    useCallback(() => {
      setSubmittedAt(null);
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (!referral) return;
      let live = true;
      void loadCreditBalance().then((b) => live && setBalance(b));
      return () => {
        live = false;
      };
    }, [referral]),
  );

  // Numéro enregistré dans Profil > Moyens de paiement : proposé si le champ est vide.
  useEffect(() => {
    if (draft.msisdn) return;
    void readSaved().then((l) => {
      if (l[0]) dispatch({ type: 'draft/update', patch: { msisdn: formatLocalMsisdn(l[0].digits) } });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = state.activeCheckoutId ? state.checkouts[state.activeCheckoutId] : undefined;
  const digits = draft.msisdn.replace(/\D/g, '');
  const operator = detectOperator(digits);
  const localError =
    payMethod !== 'mobile_money' || (!touched && digits.length < 9)
      ? undefined
      : digits.length !== 9
        ? 'Saisis un numéro à 9 chiffres.'
        : !operator
          ? 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.'
          : undefined;

  const submitError = submittedAt && state.lastError && state.lastError.at >= submittedAt ? state.lastError : undefined;
  const submitting = serverBusy || (!!submittedAt && !submitError);

  // React to the outcome of *this* submission only, once per error / attempt.
  useEffect(() => {
    if (!submittedAt) return;
    if (submitError) {
      if (handled.current === submitError.at) return;
      handled.current = submitError.at;
      haptic('warning');
      if (submitError.code === 'HOLD_EXPIRED' || submitError.code === 'EMPTY_CART') {
        toast(submitError.message, 'danger');
        router.dismissTo('/panier');
      } else if (submitError.code !== 'INVALID_MSISDN' && submitError.code !== 'UNKNOWN_OPERATOR') {
        toast(submitError.message, 'danger');
      }
      return;
    }
    if (!active) return;
    // Keyed by attempt: C4 owns everything that happens to an attempt after the push.
    const key = `${active.id}#${active.attempt}`;
    if (handled.current === key) return;
    if (active.status === 'pending') {
      handled.current = key;
      router.push('/achat/validation');
    } else if (active.status === 'succeeded') {
      handled.current = key;
      router.replace('/achat/confirmee');
    }
  }, [active, submitError, submittedAt, toast]);

  const canReuse = active && active.status !== 'succeeded';
  if (state.cart.length === 0 && !canReuse && !serverBusy) return <Redirect href="/panier" />;

  const pay = () => {
    setTouched(true);
    if (payMethod === 'mobile_money' && (digits.length !== 9 || !operator)) {
      haptic('warning');
      return;
    }
    if (isServerMode()) {
      void payOnServer();
      return;
    }
    setSubmittedAt(new Date().toISOString());
    dispatch({ type: 'checkout/pay' });
  };

  // Server mode: the base re-checks stock, prices, promo and fees, then creates the orders.
  const payOnServer = async () => {
    if (serverBusy) return;
    const allowed = payMethod === 'credit' || (payMethod === 'mobile_money' && momoAllowed);
    if (byDistance && !quotes) {
      haptic('warning');
      toast('Le prix de la livraison a expiré. Recalcule-le avant de payer.', 'danger');
      router.back();
      return;
    }
    if (!allowed) {
      haptic('warning');
      toast(draft.method === 'mobile_money' ? 'Le paiement Mobile Money arrive bientôt sur YA YO.' : PAYMENT_CLOSED.message, 'danger');
      return;
    }
    const typed = refCode.trim();
    const code = typed ? parseRefCode(typed) : null;
    if (referral && typed) {
      const v = code ? await refCodeValid(code) : null;
      if (!code || (v && v.ok && !v.value)) {
        haptic('warning');
        setRefError('Ce code de parrainage n’existe pas. Vérifie-le ou laisse le champ vide.');
        return;
      }
    }
    setServerBusy(true);
    const r = await placeCheckout({
      cart: state.cart,
      addressId: draft.addressId,
      slotId: draft.slotId,
      method: payMethod,
      useCredit: gainsOn,
      promoCode: state.promoCode,
      note: draft.note,
      msisdn: digits,
      momoOpen: momoAllowed,
      quoteIds: quotes?.map((q) => q.id),
    });
    if (!r.ok) {
      setServerBusy(false);
      haptic('warning');
      toast(r.message, 'danger');
      if (r.code === 'EMPTY_CART' || r.code === 'UNAVAILABLE' || r.code === 'OUT_OF_STOCK') router.dismissTo('/panier');
      else if (r.code === 'QUOTE_EXPIRED') router.back();
      return;
    }
    if (referral) {
      // Avant le paiement : l'affilié est figé sur les commandes (sans bloquer l'achat).
      const click = code ? null : await lastClick();
      await attachReferral(r.checkoutId, { code: code ?? undefined, clickId: click?.id }).catch(() => undefined);
    }
    if (!r.paidByCredit && draft.method === 'mobile_money') {
      // La commande est créée et gardée ; la demande part vers le téléphone (C4).
      const d = await requestDeposit(r.checkoutId);
      if (!d.ok) toast(d.message, 'danger');
      await server.reloadOrders(r.checkoutId);
      setServerBusy(false);
      router.push('/achat/validation');
      return;
    }
    await server.reloadOrders(r.checkoutId);
    setServerBusy(false);
    haptic('success');
    router.replace('/achat/confirmee');
  };

  const serverError =
    state.lastError && (state.lastError.code === 'INVALID_MSISDN' || state.lastError.code === 'UNKNOWN_OPERATOR')
      ? state.lastError.message
      : undefined;

  return (
    <Screen>
      <TopAppBar title="Paiement" />
      <Content gap={space.xl}>
        <CheckoutSteps step={2} label="Moyen de paiement" />
        {referral && balance > 0 ? (
          <Card gap={space.sm}>
            <SwitchRow
              title="Payer avec mes gains"
              subtitle={`${formatFC(balance)} disponibles${gainsOn ? ` · ${formatFC(gains)} utilisés` : ''}`}
              value={useGains}
              onChange={setUseGains}
            />
            {allGains ? (
              <Text variant="bodyS" color={color.text.secondary}>
                Tes gains couvrent toute la commande : rien d’autre à payer.
              </Text>
            ) : gainsOn ? (
              <Text variant="bodyS" color={color.text.secondary}>
                Il restera {formatFC(rest)} à payer par Mobile Money.
              </Text>
            ) : null}
          </Card>
        ) : null}

        {allGains ? null : (
          <Section title="Comment veux-tu payer ?">
            <View style={{ gap: space.md }} accessibilityRole="radiogroup">
              {methods.map((m) => (
                <SelectCard
                  key={m.id}
                  icon={m.icon}
                  title={m.title}
                  lines={[{ text: m.subtitle }]}
                  selected={draft.method === m.id}
                  onPress={() => dispatch({ type: 'draft/update', patch: { method: m.id } })}
                />
              ))}
            </View>
          </Section>
        )}

        {isServerMode() && !momoAllowed && !allGains ? (
          <Alert tone="info" title="Paiement en ligne bientôt ouvert" body="Mobile Money et carte arrivent bientôt : tu pourras alors finaliser ta commande." />
        ) : null}

        {payMethod === 'mobile_money' ? (
          <TextField
            label="Numéro Mobile Money"
            prefix="phone-cd"
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            placeholder="81 234 5678"
            value={draft.msisdn}
            maxLength={11}
            error={localError ?? serverError}
            onBlur={() => setTouched(true)}
            onChangeText={(v) => dispatch({ type: 'draft/update', patch: { msisdn: formatLocalMsisdn(v) } })}
          />
        ) : null}

        {referral ? (
          <TextField
            label="Code de parrainage (facultatif)"
            placeholder="Ex. K7F2Q9"
            value={refCode}
            autoCapitalize="characters"
            maxLength={40}
            muted
            error={refError}
            onChangeText={(v) => {
              setRefCode(v);
              setRefError(undefined);
            }}
          />
        ) : null}

        <Card gap={space.sm}>
          <SummaryRow label={`Articles (${summary.itemsCount})`} value={formatFC(summary.itemsTotal)} />
          <SummaryRow label={`Livraison (${plural(summary.groups.length, 'vendeur', 'vendeurs')})`} value={formatFC(deliveryTotal)} />
          {summary.promo && summary.discount > 0 ? (
            <SummaryRow label={`Code promo ${summary.promo.code}`} value={formatFC(-summary.discount)} type="discount" />
          ) : null}
          <Divider />
          <SummaryRow label="Total" value={formatFC(total)} type={gains > 0 ? 'default' : 'total'} />
          {gains > 0 ? <SummaryRow label="Mes gains utilisés" value={formatFC(-gains)} type="discount" /> : null}
          {gains > 0 ? <SummaryRow label="Reste à payer" value={formatFC(rest)} type="total" /> : null}
          <Text variant="caption" color={color.text.secondary} align="right">
            {formatUSD(rest)} · taux BCC du jour
          </Text>
        </Card>
        <EscrowBanner variant="detailed" />
      </Content>
      <BottomBar>
        <Button
          label={allGains ? 'Payer avec mes gains' : `Payer ${formatFC(rest)}`}
          leadingIcon={Lock}
          loading={submitting}
          onPress={pay}
          haptic="medium"
          fill
          testID="pay-button"
        />
      </BottomBar>
    </Screen>
  );
}
