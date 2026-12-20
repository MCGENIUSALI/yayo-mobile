import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { CalendarDays, Copy, MessageCircle, Tag } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { bestToShare } from '@/domain/affiliate';
import { products, shops } from '@/domain/catalog';
import { formatDay } from '@/domain/format';
import { formatFC } from '@/domain/money';
import { formatLocalMsisdn } from '@/domain/paymentProvider';
import { isServerMode } from '@/lib/supabase';
import { readSaved } from '@/store/savedWallet';
import {
  affiliationOpen,
  loadAffiliateSummary,
  loadWithdrawals,
  myRefCode,
  requestWithdrawal,
  sendWithdrawal,
  withdrawalMin,
  withdrawalOpen,
  WITHDRAWAL_LABEL,
  type AffiliateSummary,
  type Withdrawal,
} from '@/store/serverAffiliate';
import { useServerRules } from '@/store/serverRules';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { ProductImage } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { TextField } from '@/ui/Form';
import { Content, Screen } from '@/ui/Layout';
import { haptic, PressableScale } from '@/ui/Pressable';
import { EmptyState } from '@/ui/Seller';
import { ShareEarnDialog } from '@/ui/ShareEarn';
import { Badge } from '@/ui/Status';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const STATE_LABEL = { available: 'Disponible', pending: 'En livraison', cancelled: 'Annulée' } as const;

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
  const [sharing, setSharing] = useState<string | null>(null);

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

  const rate = Number(rules?.affiliate_default_rate ?? 5);
  const days = Number(rules?.affiliate_window_days ?? 7);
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
    if (!code) return;
    await Clipboard.setStringAsync(code);
    toast('Code copié.', 'success');
  };
  const has = !!sum && (sum.orders > 0 || sum.available > 0 || sum.pending > 0);
  const toShare = bestToShare(Object.values(products), (shopId) => shops[shopId]?.affiliateRate ?? null, 4);

  return (
    <Screen>
      <TopAppBar title="Mes gains" />
      <Content gap={space.lg}>
        {error ? <Alert tone="danger" title="Gains non chargés" body={error} /> : null}
        <View style={styles.hero}>
          <Text variant="caption" color="rgba(255,255,255,0.7)">
            {has ? 'Disponible' : 'Tes gains'}
          </Text>
          <Text variant="h1" color="#FFFFFF">
            {formatFC(sum?.balance ?? 0)}
          </Text>
          <Text variant="bodyS" color="rgba(255,255,255,0.8)">
            {has ? (
              <>
                En attente de livraison : <Text variant="labelS" color="#FFFFFF">{formatFC(sum?.pending ?? 0)}</Text>
              </>
            ) : (
              'Ta première vente t’attend'
            )}
          </Text>
          {has ? (
            <View style={{ gap: space.sm, marginTop: space.sm }}>
              <Button
                label={canWithdraw ? 'Retirer sur Mobile Money' : 'Retrait sur Mobile Money bientôt'}
                variant="accent"
                fill
                disabled={!canWithdraw || (sum?.balance ?? 0) < minFc || pending}
                onPress={openSheet}
              />
              <PressableScale onPress={() => router.push('/')} disabled={(sum?.balance ?? 0) <= 0} accessibilityRole="button" accessibilityLabel="Payer mes achats avec mes gains" style={{ alignSelf: 'center' }}>
                <Text variant="labelS" color="#FFFFFF">
                  Ou paie tes achats avec tes gains ›
                </Text>
              </PressableScale>
            </View>
          ) : null}
        </View>

        {has ? (
          <View style={styles.stats}>
            <Stat value={String(sum?.orders ?? 0)} label="ventes" />
            <Stat value={formatFC(sum?.month ?? 0)} label="ce mois" />
            <Stat value={formatFC((sum?.available ?? 0) + (sum?.pending ?? 0))} label="gagnés" />
          </View>
        ) : (
          <View style={{ gap: space.md }}>
            <Text variant="caption" color={color.text.tertiary} style={styles.kicker}>
              COMMENT ÇA MARCHE
            </Text>
            {[
              { t: 'Partage un produit', b: 'Bouton « Partager » sur n’importe quel produit : ton lien personnel est créé tout seul.' },
              { t: 'Quelqu’un achète par ton lien', b: `Tu gagnes jusqu’à ${rate} % du prix, payé par le vendeur, pendant ${days} jours après son clic.` },
              { t: 'Utilise ou retire tes gains', b: 'Après la livraison : paie tes achats sur YA YO, ou retire sur M-Pesa, Orange, Airtel ou Afrimoney.' },
            ].map((x, i) => (
              <View key={x.t} style={styles.step}>
                <View style={styles.num}>
                  <Text variant="labelS" color="#C2410C">
                    {i + 1}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="labelM">{x.t}</Text>
                  <Text variant="bodyS" color={color.text.secondary}>
                    {x.b}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {toShare.length ? (
          <View style={{ gap: space.sm }}>
            <Text variant="caption" color={color.text.tertiary} style={styles.kicker}>
              À PARTAGER AUJOURD’HUI
            </Text>
            {toShare.map((p) => (
              <View key={p.id} style={styles.shareRow}>
                <ProductImage product={p} size={48} rounded={radius.md} />
                <PressableScale onPress={() => router.push({ pathname: '/produit/[id]', params: { id: p.id } })} accessibilityRole="link" accessibilityLabel={p.name} style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="labelM" numberOfLines={1}>
                    {p.shortName || p.name}
                  </Text>
                  <Text variant="labelS" color="#C2410C">
                    Tu gagnes {formatFC(p.gain)}
                  </Text>
                </PressableScale>
                <PressableScale onPress={() => setSharing(p.id)} accessibilityRole="button" accessibilityLabel={`Partager ${p.name}`} haptic="light" style={styles.wa}>
                  <MessageCircle size={14} color="#FFFFFF" strokeWidth={2.2} />
                  <Text variant="labelS" color="#FFFFFF">
                    Partager
                  </Text>
                </PressableScale>
              </View>
            ))}
          </View>
        ) : null}

        {sum?.recent.length ? (
          <View style={{ gap: space.sm }}>
            <Text variant="caption" color={color.text.tertiary} style={styles.kicker}>
              DERNIÈRES VENTES
            </Text>
            {sum.recent.map((g) => (
              <View key={g.number} style={styles.sale}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="labelM" numberOfLines={1}>
                    {g.shop} · commande {g.number}
                  </Text>
                  <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                    {formatDay(g.at)} · {g.rate} % de {formatFC(g.base)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text variant="labelM" color={g.state === 'cancelled' ? color.text.tertiary : color.text.success} style={g.state === 'cancelled' ? styles.strike : null}>
                    + {formatFC(g.fee)}
                  </Text>
                  <Badge label={STATE_LABEL[g.state]} tone={g.state === 'available' ? 'success' : g.state === 'pending' ? 'info' : 'danger'} />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {code ? (
          <PressableScale onPress={() => void copy()} accessibilityRole="button" accessibilityLabel={`Ton code personnel ${code}, copier`} haptic="selection" style={styles.code}>
            <Tag size={18} color={color.icon.accent} strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text variant="labelM">Ton code : {code}</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                Facile à dire à l’oral : il se tape au paiement.
              </Text>
            </View>
            <Copy size={16} color={color.icon.secondary} strokeWidth={2} />
          </PressableScale>
        ) : null}

        {withdrawals.length ? (
          <View style={{ gap: space.sm }}>
            <Text variant="caption" color={color.text.tertiary} style={styles.kicker}>
              MES RETRAITS
            </Text>
            {withdrawals.map((w) => (
              <View key={w.id} style={styles.sale}>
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
              </View>
            ))}
          </View>
        ) : null}
        {sum && sum.available - sum.balance - withdrawn > 0 ? (
          <Text variant="bodyS" color={color.text.tertiary}>
            Déjà utilisés pour acheter : {formatFC(sum.available - sum.balance - withdrawn)}
          </Text>
        ) : null}
      </Content>

      <ShareEarnDialog product={sharing ? (products[sharing] ?? null) : null} visible={!!sharing} onClose={() => setSharing(null)} />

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

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="labelL" numberOfLines={1}>
        {value}
      </Text>
      <Text variant="caption" color={color.text.tertiary}>
        {label}
      </Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  hero: { backgroundColor: '#0A0A0B', borderRadius: 20, padding: space.lg, gap: 4 },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, backgroundColor: color.bg.surface, borderRadius: radius.md, paddingVertical: space.md, alignItems: 'center', gap: 2 },
  kicker: { letterSpacing: 0.8 },
  step: { flexDirection: 'row', gap: space.md },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: color.bg.accentSoft, alignItems: 'center', justifyContent: 'center' },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  wa: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#25D366', borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.sm },
  sale: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.bg.surface, borderRadius: radius.md, padding: space.md },
  strike: { textDecorationLine: 'line-through' },
  code: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.bg.surface, borderRadius: radius.md, padding: space.md },
}));
