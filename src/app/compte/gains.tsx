import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { BadgeCheck, CalendarDays, Copy, MessageCircle, ShieldCheck, Undo2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { formatFC } from '@/domain/money';
import { formatLocalMsisdn } from '@/domain/paymentProvider';
import { isServerMode } from '@/lib/supabase';
import { readSaved } from '@/store/savedWallet';
import {
  affiliationOpen,
  loadAffiliateSummary,
  loadWithdrawals,
  myRefCode,
  refUrl,
  requestWithdrawal,
  sendWithdrawal,
  withdrawalMin,
  withdrawalOpen,
  WITHDRAWAL_LABEL,
  type AffiliateSummary,
  type Withdrawal,
} from '@/store/serverAffiliate';
import { useServerRules } from '@/store/serverRules';
import { color, radius, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { SummaryRow } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { TextField } from '@/ui/Form';
import { Card, Content, Divider, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { EmptyState, StatTile } from '@/ui/Seller';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const STATE_LABEL = { available: 'Disponible', pending: 'En attente de la livraison', cancelled: 'Annulé (remboursé)' } as const;
const STATE_ICON = { available: BadgeCheck, pending: ShieldCheck, cancelled: Undo2 } as const;

/**
 * D20 · Mes gains (US-34). Chaque client a un lien personnel ; il touche le taux
 * de la boutique sur les articles achetés via son lien ou son code, crédité
 * quand YA YO libère le séquestre. Retrait vers Mobile Money (pawaPay) quand YA YO l'ouvre.
 */
export default function MyGains() {
  const toast = useToast();
  const rules = useServerRules();
  const open = isServerMode() && affiliationOpen(rules);
  const [code, setCode] = useState<string | null>(null);
  const [sum, setSum] = useState<AffiliateSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [sheet, setSheet] = useState(false);
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | undefined>();

  useFocusEffect(
    useCallback(() => {
      if (!isServerMode()) return;
      let live = true;
      void Promise.all([myRefCode(), loadAffiliateSummary(), loadWithdrawals()]).then(async ([c, s, w]) => {
        if (!live) return;
        if (c.ok) setCode(c.value);
        if (s.ok) setSum(s.value);
        setError(!c.ok ? c.message : !s.ok ? s.message : null);
        if (!w.ok) return;
        setWithdrawals(w.value);
        // Retrait envoyé mais pas conclu : on relit son statut chez pawaPay.
        const open = w.value.filter((x) => x.status === 'requested' || x.status === 'accepted');
        if (open.length) {
          await Promise.all(open.map((x) => sendWithdrawal(x.id)));
          const again = await loadWithdrawals();
          if (live && again.ok) setWithdrawals(again.value);
          const s2 = await loadAffiliateSummary();
          if (live && s2.ok) setSum(s2.value);
        }
      });
      return () => {
        live = false;
      };
    }, []),
  );

  if (!isServerMode() || (rules && !open)) {
    return (
      <Screen>
        <TopAppBar title="Mes gains" />
        <Content>
          <EmptyState icon={CalendarDays} title="Bientôt sur YA YO" body="Tu pourras bientôt gagner de l’argent en partageant tes produits préférés." />
        </Content>
      </Screen>
    );
  }

  const url = code ? refUrl(code) : '';
  const rate = Number(rules?.affiliate_default_rate ?? 5);
  const days = Number(rules?.affiliate_window_days ?? 7);
  const share = async () => {
    const text = `Achète sur YA YO avec mon lien : tu ne paies le vendeur qu’après la livraison. ${url}`;
    const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;
    await Linking.openURL(Platform.OS === 'web' ? wa : `whatsapp://send?text=${encodeURIComponent(text)}`).catch(() => Linking.openURL(wa).catch(() => undefined));
  };
  const canWithdraw = withdrawalOpen(rules);
  const minFc = withdrawalMin(rules);
  const withdrawn = withdrawals.filter((w) => w.status !== 'failed').reduce((t, w) => t + w.amount, 0);
  const amountFc = Number(amount.replace(/\D/g, '')) || 0;
  const pending = withdrawals.some((w) => w.status === 'requested' || w.status === 'accepted');
  const openSheet = () => {
    setAmount(String(sum?.balance ?? 0));
    setFormError(undefined);
    setSheet(true);
    void readSaved().then((l) => {
      if (l[0]) setPhone((p) => p || formatLocalMsisdn(l[0]!.digits));
    });
  };
  const withdraw = async () => {
    setBusy(true);
    const r = await requestWithdrawal(amountFc, phone);
    setBusy(false);
    if (!r.ok) {
      setFormError(r.message);
      haptic('warning');
      return;
    }
    haptic('success');
    setSheet(false);
    toast(r.value === 'completed' ? 'Retrait versé.' : 'Retrait lancé : tu reçois un message de ton opérateur.', 'success');
    const [w, s2] = await Promise.all([loadWithdrawals(), loadAffiliateSummary()]);
    if (w.ok) setWithdrawals(w.value);
    if (s2.ok) setSum(s2.value);
  };
  const copy = async () => {
    await Clipboard.setStringAsync(url);
    toast('Lien copié.', 'success');
  };

  return (
    <Screen>
      <TopAppBar title="Mes gains" />
      <Content gap={space.lg}>
        {error ? <Alert tone="danger" title="Gains non chargés" body={error} /> : null}
        <Card gap={space.sm} style={styles.hero}>
          <Text variant="labelM" color={color.text.inverse}>
            Gains disponibles
          </Text>
          <Text variant="h2" color={color.text.inverse}>
            {formatFC(sum?.balance ?? 0)}
          </Text>
          <Text variant="bodyS" color={color.text.inverse}>
            Versés quand les commandes sont livrées. Utilise-les pour acheter sur YA YO, ou retire-les.
          </Text>
          <View style={styles.two}>
            <Button label="Acheter avec mes gains" variant="accent" size="M" style={styles.heroBtn} disabled={(sum?.balance ?? 0) <= 0} onPress={() => router.push('/')} />
            <Button label="Retirer" variant="outline" size="M" style={styles.heroBtn} disabled={canWithdraw && ((sum?.balance ?? 0) < minFc || pending)} onPress={() => (canWithdraw ? openSheet() : toast('Le retrait des gains arrive bientôt.'))} />
          </View>
        </Card>
        <View style={styles.two}>
          <View style={{ flex: 1 }}>
            <StatTile icon={ShieldCheck} label="En attente (livraison)" value={formatFC(sum?.pending ?? 0)} />
          </View>
          <View style={{ flex: 1 }}>
            <StatTile icon={CalendarDays} label="Ce mois" value={formatFC(sum?.month ?? 0)} />
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          <Text variant="labelM">Ton lien personnel</Text>
          <View style={styles.url}>
            <Text variant="labelM" numberOfLines={1} style={{ flex: 1 }}>
              {url || 'Chargement…'}
            </Text>
          </View>
          <Text variant="bodyS" color={color.text.secondary}>
            Ou donne ton code {code ?? '…'} : il se saisit au paiement.
          </Text>
          <View style={styles.two}>
            <View style={{ flex: 1 }}>
              <Button label="WhatsApp" leadingIcon={MessageCircle} disabled={!code} onPress={share} fill />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Copier" variant="outline" leadingIcon={Copy} disabled={!code} onPress={copy} fill />
            </View>
          </View>
        </View>

        <Card gap={space.sm}>
          <Text variant="labelS" color={color.text.secondary}>
            COMMENT ÇA MARCHE
          </Text>
          <SummaryRow label="Ta commission" value={`${rate} % des articles en général`} />
          <SummaryRow label="Durée du lien" value={`${days} jours après le clic`} />
          <SummaryRow label="Versement" value="Après la livraison" />
          {sum && sum.available - sum.balance - withdrawn > 0 ? <SummaryRow label="Déjà utilisés pour acheter" value={formatFC(sum.available - sum.balance - withdrawn)} /> : null}
          {withdrawn > 0 ? <SummaryRow label="Déjà retirés" value={formatFC(withdrawn)} /> : null}
          <Divider />
          <SummaryRow label="Commandes via ton lien" value={String(sum?.orders ?? 0)} type="total" />
        </Card>

        {withdrawals.length ? (
          <View style={{ gap: space.sm }}>
            <Text variant="h4">Mes retraits</Text>
            {withdrawals.map((w) => (
              <Card key={w.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text variant="labelM" numberOfLines={1}>
                    {w.operator} · {formatLocalMsisdn(w.msisdn.replace('+243', ''))}
                  </Text>
                  <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                    {WITHDRAWAL_LABEL[w.status]}
                  </Text>
                </View>
                <Text variant="priceS" color={w.status === 'failed' ? color.text.tertiary : color.text.primary}>
                  {formatFC(w.amount)}
                </Text>
              </Card>
            ))}
          </View>
        ) : null}

        <Text variant="h4">Derniers gains</Text>
        {sum && sum.recent.length === 0 ? (
          <Text variant="bodyS" color={color.text.secondary}>
            Partage ton lien : tes gains apparaîtront ici dès qu’un achat est payé.
          </Text>
        ) : null}
        {sum?.recent.map((g) => {
          const Icon = STATE_ICON[g.state];
          return (
            <Card key={g.number} style={styles.row}>
              <Icon size={20} color={g.state === 'cancelled' ? color.icon.secondary : color.icon.primary} />
              <View style={{ flex: 1 }}>
                <Text variant="labelM" numberOfLines={1}>
                  {g.shop} · commande {g.number}
                </Text>
                <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                  {STATE_LABEL[g.state]} · {g.rate} % de {formatFC(g.base)}
                </Text>
              </View>
              <Text variant="priceS" color={g.state === 'cancelled' ? color.text.tertiary : color.text.success}>
                + {formatFC(g.fee)}
              </Text>
            </Card>
          );
        })}
      </Content>

      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Retirer mes gains"
        footer={<Button label="Retirer" haptic="medium" loading={busy} disabled={busy || amountFc < minFc || amountFc > (sum?.balance ?? 0) || phone.replace(/\D/g, '').length !== 9} onPress={() => void withdraw()} fill />}
      >
        <Text variant="bodyM" color={color.text.secondary}>
          Disponible : {formatFC(sum?.balance ?? 0)}. Minimum : {formatFC(minFc)}. L’argent arrive sur ton Mobile Money.
        </Text>
        <TextField label="Montant (FC)" keyboardType="number-pad" value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} maxLength={9} />
        <TextField label="Numéro Mobile Money" prefix="phone-cd" keyboardType="phone-pad" placeholder="81 234 5678" value={phone} maxLength={11} error={formError} onChangeText={(v) => setPhone(formatLocalMsisdn(v))} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.bg.inverse },
  heroBtn: { alignSelf: 'flex-start' },
  two: { flexDirection: 'row', gap: space.md },
  url: { flexDirection: 'row', alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: color.bg.surfaceSunken },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
