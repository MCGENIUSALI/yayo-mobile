import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Clock, Copy, MessageCircle } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatTime } from '@/domain/format';
import { formatFC } from '@/domain/money';
import { linkUrl, STATUS_LABEL, STATUS_TONE, timeLeft, type PayLink } from '@/domain/payLinks';
import { extendLink, loadLinkEvents, loadMyLinks, type LinkEvent } from '@/store/serverPayLinks';
import { color, radius, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Alert, useToast } from '@/ui/Feedback';
import { BottomBar, Card, Content, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { shareLink } from '@/ui/shareLink';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const EVENT_LABEL: Record<LinkEvent['type'], string> = {
  created: 'Lien créé',
  opened: 'Ouvert par le client',
  payment_started: 'Commande lancée',
  payment_failed: 'Paiement pas validé',
  paid: 'Payé',
  extended: 'Prolongé',
};
const METHOD: Record<string, string> = { cash: 'cash à la livraison', mobile_money: 'Mobile Money', card: 'carte' };

/** Détail d'un lien (maquette p. 47) : son historique, le partager à nouveau, le prolonger. */
export default function PayLinkDetail() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const toast = useToast();
  const [link, setLink] = useState<PayLink | null>(null);
  const [events, setEvents] = useState<LinkEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await loadMyLinks();
    if (!r.ok) {
      setError(r.message);
      return;
    }
    const l = r.value.find((x) => x.code === code) ?? null;
    setLink(l);
    setError(l ? null : 'Ce lien n’est pas à ta boutique.');
    if (l) {
      const e = await loadLinkEvents(l.id);
      if (e.ok) setEvents(e.value);
    }
  }, [code]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!link) {
    return (
      <Screen>
        <TopAppBar title={`Lien ${code ?? ''}`} />
        <Content>{error ? <Alert tone="danger" title="Lien introuvable" body={error} /> : <Text variant="bodyM" color={color.text.secondary}>Chargement…</Text>}</Content>
      </Screen>
    );
  }

  const now = new Date().toISOString();
  const extend = async () => {
    if (busy) return;
    setBusy(true);
    const r = await extendLink(link.code);
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      toast(r.message, 'danger');
      return;
    }
    haptic('success');
    toast('Lien prolongé.', 'success');
    void load();
  };

  return (
    <Screen>
      <TopAppBar title={`Lien ${link.code}`} />
      <Content gap={space.lg}>
        <Card gap={space.sm}>
          <View style={styles.head}>
            <Text variant="labelL" style={{ flex: 1 }} numberOfLines={2}>
              {link.qty > 1 ? `${link.qty} × ${link.productName}` : link.productName}
            </Text>
            <Badge label={STATUS_LABEL[link.status]} tone={STATUS_TONE[link.status]} />
          </View>
          <Text variant="bodyM" color={color.text.secondary}>
            {formatFC(link.paidTotal ?? link.price * link.qty)}
            {link.recipient ? ` · pour ${link.recipient}` : ''}
          </Text>
          <View style={styles.url}>
            <Text variant="bodyS" numberOfLines={1} style={{ flex: 1 }}>
              {linkUrl(link.code)}
            </Text>
          </View>
          {link.status !== 'paid' ? (
            <Text variant="bodyS" color={link.status === 'expired' ? color.text.danger : color.text.secondary}>
              {link.status === 'expired' ? 'Expiré : prolonge-le pour que le client puisse payer.' : `Expire dans ${timeLeft(link.expiresAt, now)}`}
            </Text>
          ) : null}
        </Card>

        <Text variant="h4">Historique</Text>
        <View style={{ gap: space.md }}>
          {events.map((e, i) => (
            <View key={i} style={styles.event}>
              <View style={[styles.dot, { backgroundColor: e.type === 'paid' ? color.icon.success : e.type === 'payment_failed' ? color.icon.danger : color.icon.secondary }]} />
              <View style={{ flex: 1 }}>
                <Text variant="labelM">{EVENT_LABEL[e.type]}</Text>
                <Text variant="bodyS" color={color.text.secondary}>
                  {new Date(e.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, {formatTime(e.at)}
                  {e.detail && METHOD[e.detail] ? ` · ${METHOD[e.detail]}` : ''}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <Text variant="bodyS" color={color.text.secondary}>
          YA YO n’envoie jamais de message au client à ta place : relance-le dans la discussion où tu as partagé le lien.
        </Text>
      </Content>
      {link.status !== 'paid' ? (
        <BottomBar>
          <View style={styles.two}>
            <View style={{ flex: 1 }}>
              <Button label="Relancer" leadingIcon={MessageCircle} onPress={() => shareLink(link, 'whatsapp').catch(() => undefined)} fill />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Prolonger 24 h" variant="outline" leadingIcon={Clock} loading={busy} onPress={extend} fill />
            </View>
          </View>
          <Button
            label="Copier le lien"
            variant="ghost"
            leadingIcon={Copy}
            onPress={async () => {
              await shareLink(link, 'copy').catch(() => undefined);
              toast('Lien copié.', 'success');
            }}
            fill
          />
        </BottomBar>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  url: { padding: space.sm, borderRadius: radius.sm, backgroundColor: color.bg.surfaceSunken },
  event: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
  two: { flexDirection: 'row', gap: space.md },
});
