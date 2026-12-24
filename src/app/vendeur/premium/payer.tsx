import { router } from 'expo-router';
import { CreditCard, RefreshCw, Smartphone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { formatDay } from '@/domain/format';
import { nextUntil, premiumPhase } from '@/domain/premium';
import { detectOperator, formatLocalMsisdn } from '@/domain/paymentProvider';
import { forgetMyLook, payPremium, premiumFailure, premiumPayment, premiumPrice, useLookDraft, type PremiumPlan } from '@/store/serverLook';
import { useServerRules } from '@/store/serverRules';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { SummaryRow } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { Chip, Section, SelectCard, TextField } from '@/ui/Form';
import { BottomBar, Card, Content, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const POLL_MS = 4000;
const POLL_MAX = 45; // ~3 min, le temps de valider sur le téléphone

/** SV20 · Payer l'abonnement Premium : Mobile Money seulement (pas de cash, carte bientôt). SV20b (US-33d) : même écran pour renouveler. */
export default function PremiumPay() {
  const toast = useToast();
  const rules = useServerRules();
  const price = premiumPrice(rules);
  const [plan, setPlan] = useState<PremiumPlan>('month');
  const [msisdn, setMsisdn] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // SV20b : la boutique a déjà eu Premium (mois offert ou payé), actif ou terminé.
  const [look] = useLookDraft();
  const until = look.status === 'ready' ? look.mine.premiumUntil : null;
  const phase = premiumPhase(until);
  const renewing = phase.kind !== 'none';
  const expired = phase.kind === 'expired';

  const digits = msisdn.replace(/\D/g, '');
  const operator = detectOperator(digits);
  const phoneError = !touched && digits.length < 9 ? undefined : digits.length !== 9 ? 'Saisis un numéro à 9 chiffres.' : !operator ? 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.' : undefined;
  const amount = plan === 'month' ? price.month : price.year;

  // Le vendeur valide sur son téléphone ; la base dit quand c'est payé.
  useEffect(() => {
    if (!paying) return;
    let n = 0;
    let live = true;
    const tick = async () => {
      if (!live) return;
      const r = await premiumPayment(paying);
      if (!live) return;
      const s = r.ok ? r.value : null;
      if (s?.status === 'succeeded') {
        forgetMyLook();
        haptic('success');
        toast(`Premium actif jusqu’au ${s.until ? formatDay(s.until) : '—'}.`, 'success');
        // Renouvelé : retour à Ma boutique, qui relit l'échéance ; premier abonnement : on personnalise.
        if (renewing && router.canGoBack()) router.back();
        else router.replace('/vendeur/premium/apparence');
        return;
      }
      if (s?.status === 'failed') {
        haptic('warning');
        setPaying(null);
        setError(premiumFailure(s.failure));
        return;
      }
      if (++n >= POLL_MAX) {
        setPaying(null);
        setError('Pas encore de réponse de l’opérateur. Si tu as validé, Premium s’activera tout seul dans quelques minutes.');
        return;
      }
      setTimeout(tick, POLL_MS);
    };
    const t = setTimeout(tick, POLL_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [paying, toast, renewing]);

  const pay = async () => {
    setTouched(true);
    if (busy || paying || digits.length !== 9 || !operator) return;
    setBusy(true);
    setError(null);
    const r = await payPremium(plan, `0${digits}`);
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      setError(r.message);
      return;
    }
    setPaying(r.value);
  };

  return (
    <Screen>
      <TopAppBar title={renewing ? 'Renouveler Premium' : 'Abonnement Premium'} />
      <Content gap={space.xl}>
        <View style={{ flexDirection: 'row', gap: space.sm }} accessibilityRole="radiogroup">
          <Chip label={price.month ? `Mensuel · ${price.month} $` : 'Mensuel'} selected={plan === 'month'} onPress={() => setPlan('month')} />
          <Chip label={price.year ? `Annuel · ${price.year} $` : 'Annuel'} selected={plan === 'year'} onPress={() => setPlan('year')} />
        </View>
        <Card gap={space.sm}>
          <SummaryRow label={plan === 'month' ? 'Premium · 1 mois' : 'Premium · 1 an'} value={amount ? `${amount} $` : 'Prix à fixer'} />
          {renewing && until && !expired ? <SummaryRow label="Actif jusqu’au" value={formatDay(until)} /> : null}
          {renewing && until && expired ? <SummaryRow label="Terminé le" value={formatDay(until)} /> : null}
          {renewing ? <SummaryRow label="Nouvelle échéance" value={formatDay(nextUntil(until, plan).toISOString())} /> : null}
          <SummaryRow label="À payer aujourd’hui" value={amount ? `${amount} $` : '—'} type="total" />
        </Card>
        <Section title="Moyen de paiement">
          <View style={{ gap: space.md }} accessibilityRole="radiogroup">
            <SelectCard icon={Smartphone} title="Mobile Money" lines={[{ text: 'M-Pesa, Orange Money, Airtel Money' }]} selected onPress={() => undefined} />
            <SelectCard icon={CreditCard} title="Carte bancaire" lines={[{ text: 'Bientôt sur YA YO', tone: 'tertiary' }]} selected={false} onPress={() => toast('Le paiement par carte arrive bientôt.')} />
          </View>
          <Text variant="bodyS" color={color.text.secondary}>
            Le paiement à la livraison n’est pas proposé pour un abonnement.
          </Text>
        </Section>
        <TextField
          label="Numéro Mobile Money"
          prefix="phone-cd"
          keyboardType="phone-pad"
          placeholder="81 234 5678"
          value={msisdn}
          maxLength={11}
          error={phoneError}
          onBlur={() => setTouched(true)}
          onChangeText={(v) => setMsisdn(formatLocalMsisdn(v))}
        />
        {paying ? <Alert tone="info" icon={Smartphone} title="Valide sur ton téléphone" body={`Une demande de ${amount} $ a été envoyée${operator ? ` sur ${operator}` : ''}. Saisis ton code secret pour confirmer.`} /> : null}
        {error ? <Alert tone="danger" title="Paiement non abouti" body={error} /> : null}
        {renewing ? (
          <Alert
            tone="info"
            icon={RefreshCw}
            title={expired ? 'Ton mini-site revient dès le paiement' : plan === 'month' ? 'Le mois payé s’ajoute' : 'L’année payée s’ajoute'}
            body={
              expired
                ? 'Tes réglages Premium sont gardés ; la nouvelle période part d’aujourd’hui.'
                : `Payé avant la fin, ${plan === 'month' ? 'le nouveau mois s’ajoute' : 'la nouvelle année s’ajoute'} à la période en cours : rien n’est perdu.${price.month && price.year ? ` Mensuel ${price.month} $ ou annuel ${price.year} $.` : ''}`
            }
          />
        ) : (
          <Alert
            tone="info"
            icon={RefreshCw}
            title={plan === 'month' ? 'Payé pour un mois' : 'Payé pour un an'}
            body="Tu renouvelles depuis Ma boutique. Sans renouvellement, la boutique reprend l’apparence standard ; tes produits, avis et commandes restent intacts."
          />
        )}
      </Content>
      <BottomBar>
        <Button label={renewing ? 'Payer et renouveler' : 'Payer et activer'} loading={busy || !!paying} disabled={!amount} haptic="medium" fill onPress={() => void pay()} />
      </BottomBar>
    </Screen>
  );
}
