import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BLOCK_INFO, LIMITS, SOURCE_LABEL, type ProductSource, type SiteBlock } from '@/domain/minisite';
import { formatFC } from '@/domain/money';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { ProductImage } from '@/ui/Commerce';
import { useToast } from '@/ui/Feedback';
import { Chip, Segmented, TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic, PressableScale } from '@/ui/Pressable';
import { PICK_ERROR, pickPhoto } from '@/ui/pickPhoto';
import { Group, SitePreview, useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** 4 · Modifier un bloc (maquette p. 39) : peu de champs, tous en français simple. */
export default function SiteBlockEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const e = useSiteEditor();
  const found = e.site.blocks.find((b) => b.id === id);
  const [b, setB] = useState<SiteBlock | undefined>(found);
  const [banner, setBanner] = useState(e.d.banner);
  const gate = premiumGate(e.mine, 'Modifier un bloc');
  if (gate) return gate;
  if (!b) {
    return (
      <Screen>
        <TopAppBar title="Bloc" />
        <Content>
          <Text variant="bodyM">Ce bloc n’existe plus.</Text>
        </Content>
      </Screen>
    );
  }
  const patch = (p: Partial<SiteBlock>) => setB({ ...b, ...p });
  const save = () => {
    e.update({
      site: {
        ...e.site,
        blocks: e.site.blocks.map((x) => (x.id === b.id ? b : x)),
      },
      ...(banner !== e.d.banner ? { banner, coverMode: 'photo' as const } : {}),
    });
    haptic('success');
    router.back();
  };
  const remove = () => {
    e.setSite({ blocks: e.site.blocks.filter((x) => x.id !== b.id) });
    router.back();
  };
  const pick = async (source: 'library' | 'camera') => {
    const r = await pickPhoto(source);
    if (!r.ok) {
      if (PICK_ERROR[r.reason]) toast(PICK_ERROR[r.reason]!, 'danger');
      return;
    }
    setBanner(r.uri);
  };
  const extra = b.id !== b.kind;
  const info = BLOCK_INFO[b.kind];
  const toggleProduct = (pid: string) => {
    const list = b.productIds ?? [];
    if (list.includes(pid)) return patch({ productIds: list.filter((x) => x !== pid) });
    if (list.length >= LIMITS.selection) return toast(`${LIMITS.selection} produits au maximum dans une sélection.`, 'danger');
    patch({ productIds: [...list, pid] });
  };

  return (
    <Screen>
      <TopAppBar title={info.label} />
      <Content gap={space.lg}>
        {b.kind === 'hero' ? (
          <>
            <View style={styles.media}>
              {banner ? (
                <SitePreviewImage uri={banner} />
              ) : e.items[0] ? (
                <ProductImage product={e.items[0]} rounded={radius.lg} style={styles.mediaFill} />
              ) : (
                <View style={[styles.mediaFill, { backgroundColor: color.bg.surfaceSunken }]} />
              )}
            </View>
            <View style={styles.two}>
              <Button label="Changer la photo" variant="outline" size="S" onPress={() => void pick('library')} />
              <Button label="Appareil photo" variant="outline" size="S" onPress={() => void pick('camera')} />
            </View>
            {banner !== e.d.banner ? (
              <Text variant="caption" color={color.text.tertiary}>
                YA YO vérifie chaque nouvelle image avant que les clients la voient.
              </Text>
            ) : null}
            <TextField
              label="Petit titre (facultatif)"
              value={b.kicker ?? ''}
              maxLength={LIMITS.kicker}
              placeholder="Collection saison des pluies"
              onChangeText={(v) => patch({ kicker: v })}
            />
            <TextField
              label="Titre"
              value={b.title ?? ''}
              maxLength={LIMITS.title}
              placeholder="Le son qui résiste à l’averse."
              onChangeText={(v) => patch({ title: v })}
            />
            <TextField label="Texte du bouton" value={b.cta ?? ''} maxLength={LIMITS.cta} placeholder="Découvrir" onChangeText={(v) => patch({ cta: v })} />
            <Group title="Le bouton mène à">
              <View style={styles.chips}>
                <Chip label="Tous les produits" selected={!b.target || b.target === 'all'} onPress={() => patch({ target: 'all' })} />
                {e.collections.map((c) => (
                  <Chip key={c.id} label={`Collection « ${c.name} »`} selected={b.target === c.id} onPress={() => patch({ target: c.id })} />
                ))}
              </View>
            </Group>
          </>
        ) : null}

        {b.kind === 'annonce' ? (
          <TextField
            label="Texte du bandeau"
            value={b.text ?? ''}
            maxLength={LIMITS.announce}
            placeholder="Livraison partout à Kinshasa"
            onChangeText={(v) => patch({ text: v })}
          />
        ) : null}

        {b.kind === 'produits' ? (
          <>
            <Segmented<ProductSource>
              options={(['nouveautes', 'meilleures', 'selection'] as ProductSource[]).map((v) => ({
                value: v,
                label: v === 'selection' ? 'Sélection' : SOURCE_LABEL[v],
              }))}
              value={b.source ?? 'nouveautes'}
              onChange={(v) =>
                patch({
                  source: v,
                  productIds: v === 'selection' ? (b.productIds ?? []) : undefined,
                })
              }
            />
            {b.source === 'selection' ? (
              <Group title="Choisis les produits" note={`${b.productIds?.length ?? 0} / ${LIMITS.selection}`}>
                {e.items.map((p) => {
                  const on = b.productIds?.includes(p.id) ?? false;
                  return (
                    <PressableScale
                      key={p.id}
                      onPress={() => toggleProduct(p.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={p.name}
                      scaleTo={pressScale.card}
                    >
                      <View style={styles.pick}>
                        <ProductImage product={p} size={44} rounded={radius.sm} />
                        <View style={{ flex: 1 }}>
                          <Text variant="labelM" numberOfLines={1}>
                            {p.name}
                          </Text>
                          <Text variant="caption" color={color.text.secondary}>
                            {formatFC(p.price)}
                          </Text>
                        </View>
                        <View style={[styles.box, on ? styles.boxOn : null]}>{on ? <Check size={14} color={color.text.inverse} strokeWidth={3} /> : null}</View>
                      </View>
                    </PressableScale>
                  );
                })}
              </Group>
            ) : (
              <Text variant="bodyS" color={color.text.secondary}>
                {b.source === 'meilleures'
                  ? 'Tes produits les plus notés d’abord. La liste se remplit toute seule.'
                  : 'Tes derniers produits en ligne. La liste se remplit toute seule.'}
              </Text>
            )}
          </>
        ) : null}

        {b.kind === 'collections' || b.kind === 'videos' || b.kind === 'avis' ? (
          <Text variant="bodyM" color={color.text.secondary}>
            {b.kind === 'collections'
              ? 'Les tuiles montrent tes dossiers publiés. Gère-les dans « Collections et menu ».'
              : b.kind === 'videos'
                ? 'Les vidéos que ta boutique a publiées dans le feed, les plus récentes d’abord.'
                : 'Uniquement des avis vérifiés : ceux des clients qui ont reçu leur commande.'}
          </Text>
        ) : null}

        <SitePreview
          e={{
            ...e,
            site: {
              ...e.site,
              blocks: e.site.blocks.map((x) => (x.id === b.id ? { ...b, on: true } : x)),
            },
            d: { ...e.d, banner },
          }}
          highlight={b.id}
          height={200}
        />
        {extra ? <Button label="Supprimer ce bloc" variant="ghost" onPress={remove} /> : null}
      </Content>
      <BottomBar>
        <Button label="Enregistrer le bloc" fill onPress={save} />
      </BottomBar>
    </Screen>
  );
}

function SitePreviewImage({ uri }: { uri: string }) {
  return <Image source={uri} style={styles.mediaFill} contentFit="cover" />;
}

const styles = themed(() => StyleSheet.create({
  media: {
    height: 180,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: color.bg.surfaceSunken,
  },
  mediaFill: { width: '100%', height: '100%' },
  two: { flexDirection: 'row', gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: color.border.default,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.bg.brand, borderColor: color.bg.brand },
}));
