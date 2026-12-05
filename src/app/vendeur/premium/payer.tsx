import { router } from 'expo-router';
import { CreditCard, RefreshCw, Smartphone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { formatDay } from '@/domain/format';
import { detectOperator, formatLocalMsisdn } from '@/domain/paymentProvider';
import { forgetMyLook, payPremium, premiumFailure, premiumPayment, premiumPrice, type PremiumPlan } from '@/store/serverLook';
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

/** SV20 · Payer l'abonnement Premium : Mobile Money seulement (pas de cash, carte bientôt). */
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
        router.replace('/vendeur/premium/apparence');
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
  }, [paying, toast]);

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
      <TopAppBar title="Abonnement Premium" />
      <Content gap={space.xl}>
        <View style={{ flexDirection: 'row', gap: space.sm }} accessibilityRole="radiogroup">
          <Chip label={price.month ? `Mensuel · ${price.month} $` : 'Mensuel'} selected={plan === 'month'} onPress={() => setPlan('month')} />
          <Chip label={price.year ? `Annuel · ${price.year} $` : 'Annuel'} selected={plan === 'year'} onPress={() => setPlan('year')} />
        </View>
        <Card gap={space.sm}>
          <SummaryRow label={plan === 'month' ? 'Premium · 1 mois' : 'Premium · 1 an'} value={amount ? `${amount} $` : 'Prix à fixer'} />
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
        <Alert
          tone="info"
          icon={RefreshCw}
          title={plan === 'month' ? 'Payé pour un mois' : 'Payé pour un an'}
          body="Tu renouvelles depuis Ma boutique. Sans renouvellement, la boutique reprend l’apparence standard ; tes produits, avis et commandes restent intacts."
        />
      </Content>
      <BottomBar>
        <Button label="Payer et activer" loading={busy || !!paying} disabled={!amount} haptic="medium" fill onPress={() => void pay()} />
      </BottomBar>
    </Screen>
  );
}
