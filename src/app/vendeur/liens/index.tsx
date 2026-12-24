import { router, useFocusEffect } from 'expo-router';
import { Banknote, Link2, Plus, Send } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { formatFC } from '@/domain/money';
import { linkStats, STATUS_LABEL, STATUS_TONE, type PayLink, type Period } from '@/domain/payLinks';
import { isServerMode } from '@/lib/supabase';
import { loadMyLinks } from '@/store/serverPayLinks';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Alert } from '@/ui/Feedback';
import { Segmented } from '@/ui/Form';
import { Screen } from '@/ui/Layout';
import { PressableScale } from '@/ui/Pressable';
import { EmptyState, StatTile } from '@/ui/Seller';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7d', label: '7 jours' },
  { value: '30d', label: '30 jours' },
  { value: '90d', label: '3 mois' },
];

/** Mes liens de paiement (maquette p. 46, vendeur standard) : trois chiffres et la liste des liens. */
export default function MyPayLinks() {
  const [period, setPeriod] = useState<Period>('30d');
  const [links, setLinks] = useState<PayLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const r = await loadMyLinks();
    if (r.ok) {
      setLinks(r.value);
      setError(null);
    } else setError(r.message);
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (isServerMode()) void load();
    }, [load]),
  );

  const stats = useMemo(() => linkStats(links ?? [], period, new Date().toISOString()), [links, period]);
  const create = { icon: Plus, label: 'Nouveau lien', onPress: () => router.push('/vendeur/liens/nouveau') };

  if (!isServerMode()) {
    return (
      <Screen>
        <TopAppBar title="Mes liens de paiement" />
        <View style={styles.pad}>
          <EmptyState icon={Link2} title="Pas encore en démo" body="Les liens de paiement demandent le serveur YA YO : ils ne fonctionnent pas en mode démo." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopAppBar title="Mes liens de paiement" action={create} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <Segmented options={PERIODS} value={period} onChange={setPeriod} />
        {error ? <Alert tone="danger" title="Liens non chargés" body={error} /> : null}
        <View style={styles.tiles}>
          <View style={styles.tile}>
            <StatTile icon={Send} label="Liens créés" value={String(stats.created)} />
          </View>
          <View style={styles.tile}>
            <StatTile icon={Link2} label="Payés" value={String(stats.paid)} footer={<Text variant="bodyS" color={color.text.secondary}>sur {stats.created}</Text>} />
          </View>
        </View>
        <View style={styles.collected}>
          <Banknote size={18} color={color.icon.success} strokeWidth={2} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyS" color={color.text.secondary}>
              Encaissé sur la période
            </Text>
            <Text variant="priceL" color={color.text.success}>
              {formatFC(stats.collected)}
            </Text>
            <Text variant="bodyS" color={color.text.secondary}>
              Bloqué jusqu’à la livraison, puis versé dans tes revenus.
            </Text>
          </View>
        </View>

        <Text variant="h4">Derniers liens</Text>
        {links && stats.recent.length === 0 ? (
          <EmptyState
            icon={Link2}
            title="Aucun lien sur la période"
            body="Crée un lien pour un produit et envoie-le sur WhatsApp : ton client paie sans chercher ta boutique."
            action={<Button label="Créer un lien" leadingIcon={Plus} onPress={create.onPress} />}
          />
        ) : null}
        <View style={{ gap: space.sm }}>
          {stats.recent.map((l) => (
            <PressableScale key={l.id} style={styles.row} onPress={() => router.push({ pathname: '/vendeur/liens/[code]', params: { code: l.code } })} accessibilityRole="button">
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="labelM" numberOfLines={1}>
                  {l.qty > 1 ? `${l.qty} × ${l.productName}` : l.productName}
                </Text>
                <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                  {l.recipient ? `Envoyé à ${l.recipient}` : `Lien ${l.code}`}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text variant="priceS">{formatFC(l.paidTotal ?? l.price * l.qty)}</Text>
                <Badge label={STATUS_LABEL[l.status]} tone={STATUS_TONE[l.status]} />
              </View>
            </PressableScale>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  pad: { padding: space.lg },
  scroll: { padding: space.lg, gap: space.lg, paddingBottom: space.xl * 2 },
  tiles: { flexDirection: 'row', gap: space.md },
  tile: { flex: 1 },
  collected: { flexDirection: 'row', gap: space.md, backgroundColor: color.bg.successSubtle, borderRadius: radius.md, padding: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.bg.surface, borderRadius: radius.md, padding: space.md },
}));
