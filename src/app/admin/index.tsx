import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { currentAccount } from '@/domain/auth';
import { isServerMode } from '@/lib/supabase';
import { useStore } from '@/store/AppStore';
import { decideCourier, decideShop, loadReviewQueue, mediaUrl, reviewLook, signedDocs, type QueueCourier, type QueueLook, type QueueShop, type ReviewQueue } from '@/store/serverAdmin';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Alert, useToast } from '@/ui/Feedback';
import { Segmented, TextField } from '@/ui/Form';
import { Card, Content, Screen } from '@/ui/Layout';
import { PressableScale, haptic } from '@/ui/Pressable';
import { EmptyState } from '@/ui/Seller';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

type Tab = 'shops' | 'couriers' | 'looks';

const LOOK_LABEL: Record<string, string> = { banner_path: 'Couverture', logo_path: 'Logo', story_photo_path: 'Photo de l’histoire' };

/** Console YA YO : valider les boutiques, les livreurs et les images Premium (réservé aux comptes admin). */
export default function AdminConsole() {
  const { state } = useStore();
  const toast = useToast();
  const isAdmin = !!currentAccount(state.auth)?.roles.includes('admin');
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [docs, setDocs] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<Tab>('shops');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await loadReviewQueue();
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setError(null);
    setQueue(r.value);
    setDocs(await signedDocs([...r.value.shops.flatMap((s) => [s.id_document_path, s.selfie_path]), ...r.value.couriers.flatMap((c) => [c.id_document_path, c.license_path])]));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isServerMode() && isAdmin) void load();
    }, [isAdmin, load]),
  );

  if (!isServerMode() || !isAdmin) {
    return (
      <Screen>
        <TopAppBar title="Console YA YO" />
        <Content>
          <EmptyState icon={ShieldCheck} title="Réservé à YA YO" body="Cette console est réservée aux comptes administrateur." />
        </Content>
      </Screen>
    );
  }

  const run = async (key: string, action: () => Promise<{ ok: true } | { ok: false; message: string }>, done: string) => {
    if (busy) return;
    setBusy(key);
    const r = await action();
    setBusy(null);
    if (!r.ok) {
      haptic('warning');
      toast(r.message, 'danger');
      return;
    }
    haptic('success');
    toast(done, 'success');
    await load();
  };

  const counts = { shops: queue?.shops.length ?? 0, couriers: queue?.couriers.length ?? 0, looks: queue?.looks.length ?? 0 };

  return (
    <Screen>
      <TopAppBar title="Console YA YO" />
      <Content gap={space.lg}>
        <Segmented
          fit
          value={tab}
          onChange={setTab}
          options={[
            { value: 'shops', label: `Boutiques ${counts.shops}` },
            { value: 'couriers', label: `Livreurs ${counts.couriers}` },
            { value: 'looks', label: `Images ${counts.looks}` },
          ]}
        />
        {error ? <Alert tone="danger" title="File non chargée" body={error} /> : null}
        {queue && counts[tab] === 0 ? <EmptyState icon={ShieldCheck} title="Rien à valider" body="Tout est à jour pour cette liste." /> : null}

        {tab === 'shops'
          ? queue?.shops.map((s: QueueShop) => (
              <Card key={s.id} gap={space.sm}>
                <Text variant="h4">{s.name}</Text>
                <Text variant="bodyS" color={color.text.secondary}>
                  @{s.handle} · {s.category} · {s.commune}
                </Text>
                <Text variant="bodyS">
                  {s.owner}
                  {s.phone ? ` · ${s.phone}` : ''}
                  {s.email ? ` · ${s.email}` : ''}
                </Text>
                {s.id_document_path ? (
                  <Pieces items={[{ label: 'Pièce d’identité', url: docs[s.id_document_path] }, { label: 'Selfie', url: s.selfie_path ? docs[s.selfie_path] : undefined }]} />
                ) : (
                  <Text variant="bodyS" color={color.text.warning}>
                    Pièces pas encore envoyées.
                  </Text>
                )}
                <TextField label="Note pour le vendeur (facultative)" value={notes[s.id] ?? ''} maxLength={200} muted onChangeText={(v) => setNotes((n) => ({ ...n, [s.id]: v }))} />
                <View style={styles.two}>
                  <View style={{ flex: 1 }}>
                    <Button label="Refuser" variant="outline" loading={busy === `r${s.id}`} fill onPress={() => void run(`r${s.id}`, () => decideShop(s.id, 'rejected', notes[s.id]), 'Boutique refusée.')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button label="Valider" loading={busy === `a${s.id}`} fill haptic="medium" disabled={!s.id_document_path} onPress={() => void run(`a${s.id}`, () => decideShop(s.id, 'approved', notes[s.id]), 'Boutique validée.')} />
                  </View>
                </View>
              </Card>
            ))
          : null}

        {tab === 'couriers'
          ? queue?.couriers.map((c: QueueCourier) => (
              <Card key={c.user_id} gap={space.sm}>
                <Text variant="h4">{c.name}</Text>
                <Text variant="bodyS" color={color.text.secondary}>
                  {c.transport}
                  {c.plate ? ` · ${c.plate}` : ''} · {c.zone}
                </Text>
                <Text variant="bodyS">
                  {c.phone ?? ''}
                  {c.email ? ` · ${c.email}` : ''}
                </Text>
                <Pieces items={[{ label: 'Pièce d’identité', url: c.id_document_path ? docs[c.id_document_path] : undefined }, { label: 'Permis', url: c.license_path ? docs[c.license_path] : undefined }]} />
                <View style={styles.two}>
                  <View style={{ flex: 1 }}>
                    <Button label="Refuser" variant="outline" loading={busy === `r${c.user_id}`} fill onPress={() => void run(`r${c.user_id}`, () => decideCourier(c.user_id, 'rejected'), 'Livreur refusé.')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button label="Valider" loading={busy === `a${c.user_id}`} fill haptic="medium" disabled={!c.id_document_path} onPress={() => void run(`a${c.user_id}`, () => decideCourier(c.user_id, 'approved'), 'Livreur validé.')} />
                  </View>
                </View>
              </Card>
            ))
          : null}

        {tab === 'looks'
          ? queue?.looks.map((l: QueueLook) => (
              <Card key={l.shop_id} gap={space.sm}>
                <Text variant="h4">{l.shop_name}</Text>
                <Pieces items={Object.entries(l.pending).map(([k, path]) => ({ label: LOOK_LABEL[k] ?? k, url: mediaUrl(path) }))} />
                <View style={styles.two}>
                  <View style={{ flex: 1 }}>
                    <Button label="Refuser" variant="outline" loading={busy === `r${l.shop_id}`} fill onPress={() => void run(`r${l.shop_id}`, () => reviewLook(l.shop_id, false), 'Images refusées.')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button label="Valider" loading={busy === `a${l.shop_id}`} fill haptic="medium" onPress={() => void run(`a${l.shop_id}`, () => reviewLook(l.shop_id, true), 'Images validées.')} />
                  </View>
                </View>
              </Card>
            ))
          : null}
      </Content>
    </Screen>
  );
}

/** Aperçus des pièces ; toucher une image l'ouvre en grand (lien temporaire). */
function Pieces({ items }: { items: { label: string; url?: string }[] }) {
  return (
    <View style={styles.two}>
      {items.map((p) => (
        <PressableScale key={p.label} accessibilityRole="button" accessibilityLabel={`Ouvrir ${p.label}`} disabled={!p.url} onPress={() => p.url && void Linking.openURL(p.url)} style={styles.piece}>
          {p.url ? <Image source={{ uri: p.url }} style={styles.pieceImg} contentFit="cover" /> : <View style={styles.pieceImg} />}
          <Text variant="caption" color={color.text.secondary}>
            {p.label}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  two: { flexDirection: 'row', gap: space.md },
  piece: { flex: 1, gap: space.xs },
  pieceImg: { height: 110, borderRadius: radius.md, backgroundColor: color.bg.surfaceSunken },
}));
