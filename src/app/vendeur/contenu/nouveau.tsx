import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, Film, Image as ImageIcon, Link2, Music, Play, Video } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { draftError, MAX_CAPTION, MAX_CAROUSEL_PHOTOS, MAX_LINKED_PRODUCTS, moderateText, newDraft, type ContentDraft, type ContentKind } from '@/domain/content';
import { products as demoProducts } from '@/domain/catalog';
import { posts } from '@/domain/feed';
import { extractLabel, getTrack } from '@/domain/music';
import type { Photo } from '@/domain/seller';
import { isServerMode } from '@/lib/supabase';
import { useSeller } from '@/store/useSeller';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed, fixed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { LinkedProductRow, ProductPickerSheet, ScheduleSheet, useSellerCatalog } from '@/ui/Content';
import { Alert, useToast } from '@/ui/Feedback';
import { Segmented, TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { PressableScale } from '@/ui/Pressable';
import { MusicSheet } from '@/ui/MusicSheet';
import { AddPhotoTile, MenuRow, PhotoTile, SwitchRow } from '@/ui/Seller';
import { Sheet } from '@/ui/Sheet';
import { PICK_ERROR, pickMedia, pickPhoto, type PickedMedia } from '@/ui/pickPhoto';
import { useRefusal } from '@/ui/SocialSheets';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';
import { videoCover } from '@/ui/videoCover';

/** Demo clips shipped with the app (the feed videos), offered when no camera or gallery is available. */
const DEMO_CLIPS = posts.filter((p) => p.video != null).map((p) => ({ video: p.video!, cover: p.poster ?? p.media[0]! }));

/** One slide of a mixed carousel (US-36): its image, and its clip for a video (null = photo). */
type Slide = { image: Photo; clip: Photo | null };

/** Demo slides offered when no camera or gallery is available: product pictures, then the feed clips. */
const DEMO_SLIDES: Slide[] = [
  ...Object.values(demoProducts)
    .map((p) => p.image)
    .filter((x): x is number => x !== undefined)
    .slice(0, 4)
    .map((image) => ({ image, clip: null })),
  ...DEMO_CLIPS.map((c) => ({ image: c.cover, clip: c.video })),
];

/** Play mark on a video slide's thumbnail. */
function ClipMark() {
  return (
    <View style={styles.clipMark} pointerEvents="none">
      <Play size={14} color={fixed.white} fill={fixed.white} strokeWidth={0} />
    </View>
  );
}

/** SV2 · Nouvelle publication (and its edit), SV3 · Lier des produits, SV5 · Programmer, SV6b · Quitter sans publier. */
export default function NewPublication() {
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const { shop, state, dispatch } = useSeller();
  const { byId, linkable } = useSellerCatalog();
  const toast = useToast();
  const stamp = useRefusal();
  const existing = params.id ? state.content.items[params.id] : undefined;
  const initial = useMemo<ContentDraft>(
    () =>
      existing
        ? {
            kind: existing.kind,
            caption: existing.caption,
            media: existing.media,
            video: existing.video,
            clips: existing.clips,
            music: existing.music,
            productIds: existing.productIds,
            allowComments: existing.allowComments,
            allowShare: existing.allowShare,
            buyButton: existing.buyButton,
          }
        : newDraft(params.kind === 'photos' ? 'photos' : 'video'),
    // Only the first render seeds the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [d, setD] = useState<ContentDraft>(initial);
  const [linking, setLinking] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [videoSheet, setVideoSheet] = useState(false);
  const [carouselSheet, setCarouselSheet] = useState(false);
  const [adding, setAdding] = useState(false);
  const [musicOpen, setMusicOpen] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<ContentDraft>) => {
    setD((x) => ({ ...x, ...p }));
    setError(null);
  };
  const verified = shop?.status === 'verified';
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const allowed = [...linkable, ...(existing?.productIds ?? [])];
  const caption = moderateText(d.caption);
  const isPublished = existing?.status === 'published';

  const save = (mode: 'draft' | 'publish' | 'schedule', scheduledAt?: string) => {
    if (mode !== 'draft') {
      const err = draftError(d, allowed);
      if (err) return setError(err);
    }
    dispatch({ type: 'content/save', id: existing?.id, draft: d, mode, scheduledAt, at: stamp() });
    toast(mode === 'draft' ? 'Gardé dans Brouillons.' : mode === 'schedule' ? 'Publication programmée.' : isPublished ? 'Publication mise à jour.' : 'Publié. Tes abonnés le voient dans leur fil.', 'success');
    router.back();
  };

  const pickVideo = async (source: 'camera' | 'library') => {
    const r = await pickPhoto(source, ['videos']);
    if (r.ok) {
      patch({ video: r.uri });
      setVideoSheet(false);
      setPickError(null);
    } else setPickError(PICK_ERROR[r.reason]);
  };

  /* US-36 · Carrousel mixte : photos et vidéos, choisies d'un coup dans la galerie. */
  const room = MAX_CAROUSEL_PHOTOS - d.media.length;
  const addSlides = (slides: Slide[]) => {
    setD((x) => {
      const keep = slides.slice(0, MAX_CAROUSEL_PHOTOS - x.media.length);
      const clips = [...x.media.map((_, i) => x.clips?.[i] ?? null), ...keep.map((k) => k.clip)];
      return { ...x, media: [...x.media, ...keep.map((k) => k.image)], clips: clips.some((c) => c != null) ? clips : undefined };
    });
    setError(null);
  };
  const removeSlide = (i: number) =>
    setD((x) => {
      const clips = x.media.map((_, j) => x.clips?.[j] ?? null).filter((_, j) => j !== i);
      return { ...x, media: x.media.filter((_, j) => j !== i), clips: clips.some((c) => c != null) ? clips : undefined };
    });
  const pickSlides = async (source: 'library' | 'camera' | 'film') => {
    setAdding(true);
    try {
      const r: { ok: true; items: PickedMedia[] } | { ok: false; reason: keyof typeof PICK_ERROR } =
        source === 'library'
          ? await pickMedia(room)
          : await pickPhoto('camera', source === 'film' ? ['videos'] : ['images']).then((x) => (x.ok ? { ok: true as const, items: [{ uri: x.uri, video: source === 'film' }] } : x));
      if (!r.ok) return setPickError(PICK_ERROR[r.reason]);
      const slides: Slide[] = [];
      let unreadable = 0;
      for (const it of r.items) {
        if (!it.video) slides.push({ image: it.uri, clip: null });
        else {
          // The feed card shows the clip's cover until it plays.
          const cover = await videoCover(it.uri);
          if (cover) slides.push({ image: cover, clip: it.uri });
          else unreadable++;
        }
      }
      addSlides(slides);
      setPickError(unreadable ? 'Une vidéo n’a pas pu être lue : choisis-en une autre.' : null);
      if (!unreadable) setCarouselSheet(false);
    } finally {
      setAdding(false);
    }
  };

  const back = () => (dirty ? setLeaving(true) : router.back());
  const products = d.productIds.map(byId).filter((p) => !!p);

  return (
    <Screen>
      <TopAppBar title={existing ? 'Modifier la publication' : 'Nouvelle publication'} onBack={back} />
      <Content gap={space.xl}>
        {!existing ? (
          <Segmented<ContentKind>
            value={d.kind}
            onChange={(k) => patch({ kind: k, media: [], video: undefined, clips: undefined, music: undefined })}
            options={[
              { value: 'video', label: 'Vidéo' },
              { value: 'photos', label: 'Photo(s)' },
            ]}
          />
        ) : null}

        {d.kind === 'video' ? (
          <View style={styles.videoRow}>
            <View style={styles.preview}>
              {d.media[0] ? <Image source={d.media[0]} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              <View style={styles.previewIcon}>{d.video ? <Play size={28} color={fixed.white} strokeWidth={2} /> : <Film size={28} color={color.icon.secondary} strokeWidth={2} />}</View>
              {!d.video ? (
                <Text variant="caption" color={color.text.secondary} style={styles.previewNote}>
                  Aucune vidéo
                </Text>
              ) : null}
            </View>
            <View style={{ flex: 1, gap: space.sm }}>
              <Button label={d.video ? 'Changer la vidéo' : 'Ajouter une vidéo'} size="S" variant="outline" onPress={() => setVideoSheet(true)} />
              <Text variant="labelM">Couverture</Text>
              <View style={styles.photos}>
                {d.media[0] ? <PhotoTile photo={d.media[0]} size={72} label="Couverture" onRemove={() => patch({ media: [] })} /> : <AddPhotoTile size={72} title="Couverture de la vidéo" onPick={(p) => patch({ media: [p] })} />}
              </View>
            </View>
          </View>
        ) : (
          <View style={{ gap: space.sm }}>
            <Text variant="labelM">{`Photo(s) (${d.media.length}/${MAX_CAROUSEL_PHOTOS})`}</Text>
            <View style={styles.photos}>
              {d.media.map((p, i) => {
                const isClip = d.clips?.[i] != null;
                return (
                  <View key={i}>
                    <PhotoTile photo={p} size={80} label={`${isClip ? 'Vidéo' : 'Photo'} ${i + 1}`} onRemove={() => removeSlide(i)} />
                    {isClip ? <ClipMark /> : null}
                  </View>
                );
              })}
              {room > 0 ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Ajouter des photos ou des vidéos"
                  onPress={() => {
                    setPickError(null);
                    setCarouselSheet(true);
                  }}
                  haptic="selection"
                  scaleTo={pressScale.card}
                  style={styles.addTile}
                >
                  <ImageIcon size={20} color={color.icon.secondary} strokeWidth={2} />
                  <Text variant="caption" color={color.text.secondary}>
                    Ajouter
                  </Text>
                </PressableScale>
              ) : null}
            </View>
            <Text variant="caption" color={color.text.tertiary}>
              Une seule photo, ou plusieurs d’un coup, vidéos comprises. La première sert de couverture.
            </Text>
          </View>
        )}

        <View style={{ gap: space.xs }}>
          <TextField label="Légende" placeholder="Le son 360° de la JBL Pulse en vrai 🔊" value={d.caption} multiline maxLength={MAX_CAPTION} onChangeText={(t) => patch({ caption: t })} />
          <Text variant="caption" color={caption.violations.length ? color.text.danger : color.text.tertiary}>
            {caption.violations.length ? 'Un numéro, un lien ou un paiement hors YA YO sera masqué à la publication.' : 'Pas de numéro ni de lien de paiement : ils seront masqués.'}
          </Text>
        </View>

        <View style={{ gap: space.sm }}>
          <View style={styles.between}>
            <Text variant="h4">{`Produits liés (${d.productIds.length})`}</Text>
            {d.productIds.length < MAX_LINKED_PRODUCTS ? (
              <PressableScale accessibilityRole="button" onPress={() => setLinking(true)} scaleTo={pressScale.icon} style={styles.link}>
                <Link2 size={18} color={color.icon.primary} strokeWidth={2} />
                <Text variant="labelM">Lier un produit</Text>
              </PressableScale>
            ) : null}
          </View>
          {products.map((p) => (
            <LinkedProductRow key={p!.id} product={p!} onRemove={() => patch({ productIds: d.productIds.filter((x) => x !== p!.id) })} />
          ))}
          {products.length === 0 ? (
            <Text variant="bodyS" color={color.text.secondary}>
              Lie au moins un produit : c’est lui que les acheteurs commandent depuis ta publication.
            </Text>
          ) : null}
        </View>

        <View style={{ gap: space.md }}>
          {/* US-40 · SV2 v3 : musique de la bibliothèque YA YO, photos seulement (une vidéo garde son son). */}
          {d.kind === 'photos' ? (
            <MenuRow
              icon={Music}
              title="Musique"
              subtitle={d.music ? `${getTrack(d.music.trackId)?.title ?? 'Morceau'} · YA YO Sons · ${extractLabel(d.music.start)}` : 'Ajouter une musique libre de droits'}
              onPress={() => setMusicOpen(true)}
            />
          ) : null}
          <SwitchRow title="Autoriser les commentaires" subtitle="Modérés automatiquement" value={d.allowComments} onChange={(v) => patch({ allowComments: v })} />
          <SwitchRow title="Autoriser le partage et la republication" subtitle="Partage WhatsApp, republication sur le profil" value={d.allowShare} onChange={(v) => patch({ allowShare: v })} />
          <SwitchRow title={d.kind === 'video' ? 'Bouton « Commander » sur la vidéo' : 'Bouton « Commander » sur les photos'} subtitle="Ouvre l’achat rapide sous séquestre" value={d.buyButton} onChange={(v) => patch({ buyButton: v })} />
        </View>

        {!verified ? <Alert tone="warning" title="Boutique pas encore vérifiée" body="Tu peux préparer ce contenu en brouillon. Tu le publieras une fois ta vérification validée." /> : null}
        {error ? <Alert tone="danger" title="Il manque une information" body={error} /> : null}
        <Text variant="caption" color={color.text.tertiary}>
          Mode démo : les vidéos et les photos restent sur ce téléphone, rien n’est envoyé à un serveur.
        </Text>
      </Content>

      <BottomBar>
        {verified ? (
          <View style={styles.footer}>
            {!isPublished ? <Button label="Programmer" variant="outline" onPress={() => setScheduling(true)} style={{ flex: 1 }} /> : null}
            <Button label={isPublished ? 'Enregistrer' : 'Publier'} haptic="medium" onPress={() => save('publish')} style={{ flex: 1 }} />
          </View>
        ) : (
          <Button label="Garder en brouillon" onPress={() => save('draft')} fill />
        )}
      </BottomBar>

      <MusicSheet visible={musicOpen} value={d.music} onClose={() => setMusicOpen(false)} onChange={(music) => patch({ music })} />
      <ProductPickerSheet
        visible={linking}
        selected={d.productIds}
        onClose={() => setLinking(false)}
        onDone={(ids) => {
          patch({ productIds: ids });
          setLinking(false);
        }}
      />
      <ScheduleSheet
        visible={scheduling}
        onClose={() => setScheduling(false)}
        onConfirm={(iso) => {
          setScheduling(false);
          save('schedule', iso);
        }}
      />

      <Sheet visible={videoSheet} onClose={() => setVideoSheet(false)} title="Vidéo produit">
        <View style={styles.footer}>
          <Button label="Filmer" variant="outline" size="M" onPress={() => pickVideo('camera')} style={{ flex: 1 }} />
          <Button label="Galerie" variant="outline" size="M" onPress={() => pickVideo('library')} style={{ flex: 1 }} />
        </View>
        {pickError ? (
          <Text variant="bodyS" color={color.text.danger}>
            {pickError}
          </Text>
        ) : null}
        <Text variant="bodyS" color={color.text.secondary}>
          Format 9:16 conseillé, 15 à 60 secondes. Ou choisis une vidéo de démo :
        </Text>
        <View style={styles.photos}>
          {DEMO_CLIPS.map((c, i) => (
            <PressableScale
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`Vidéo de démo ${i + 1}`}
              onPress={() => {
                patch({ video: c.video, media: d.media.length ? d.media : [c.cover] });
                setVideoSheet(false);
              }}
              scaleTo={pressScale.card}
            >
              <Image source={c.cover} style={styles.demoClip} contentFit="cover" />
            </PressableScale>
          ))}
        </View>
      </Sheet>

      {/* US-36 · Ajouter au carrousel */}
      <Sheet visible={carouselSheet} onClose={() => setCarouselSheet(false)} title="Ajouter des photos">
        <Button label={adding ? 'Préparation…' : 'Galerie : photos et vidéos'} variant="outline" size="M" leadingIcon={ImageIcon} disabled={adding} onPress={() => pickSlides('library')} fill />
        <View style={styles.footer}>
          <Button label="Photo" variant="outline" size="M" leadingIcon={Camera} disabled={adding} onPress={() => pickSlides('camera')} style={{ flex: 1 }} />
          <Button label="Filmer" variant="outline" size="M" leadingIcon={Video} disabled={adding} onPress={() => pickSlides('film')} style={{ flex: 1 }} />
        </View>
        {pickError ? (
          <Text variant="bodyS" color={color.text.danger}>
            {pickError}
          </Text>
        ) : null}
        {/* Server mode: only real photos and videos from the phone. */}
        {isServerMode() ? null : (
          <>
            <Text variant="bodyS" color={color.text.secondary}>
              Ou ajoute une image ou une vidéo de démo :
            </Text>
            <View style={styles.photos}>
              {DEMO_SLIDES.map((sl, i) => (
                <PressableScale
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={sl.clip ? `Vidéo de démo ${i + 1}` : `Image de démo ${i + 1}`}
                  onPress={() => {
                    addSlides([sl]);
                    setCarouselSheet(false);
                  }}
                  scaleTo={pressScale.card}
                >
                  <Image source={sl.image} style={styles.demoTile} contentFit="cover" />
                  {sl.clip ? <ClipMark /> : null}
                </PressableScale>
              ))}
            </View>
          </>
        )}
      </Sheet>

      {/* SV6b */}
      <Sheet
        visible={leaving}
        onClose={() => setLeaving(false)}
        title="Quitter sans publier ?"
        footer={
          <View style={{ flex: 1, gap: space.sm }}>
            <Button
              label="Garder en brouillon"
              onPress={() => {
                setLeaving(false);
                save('draft');
              }}
              fill
            />
            <Button
              label="Abandonner les modifications"
              variant="ghost"
              onPress={() => {
                setLeaving(false);
                router.back();
              }}
              fill
            />
          </View>
        }
      >
        <Text variant="bodyM" color={color.text.secondary}>
          {`Ta ${d.kind === 'video' ? 'vidéo' : 'sélection de photos'}, ta légende et tes ${d.productIds.length} produit${d.productIds.length > 1 ? 's' : ''} lié${d.productIds.length > 1 ? 's' : ''} seront gardés dans Brouillons.`}
        </Text>
      </Sheet>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  videoRow: { flexDirection: 'row', gap: space.lg },
  preview: { width: 140, height: 200, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.bg.surfaceSunken, alignItems: 'center', justifyContent: 'center' },
  previewIcon: { alignItems: 'center', justifyContent: 'center' },
  previewNote: { marginTop: space.xs },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  footer: { flex: 1, flexDirection: 'row', gap: space.md },
  demoClip: { width: 72, height: 100, borderRadius: radius.md },
  demoTile: { width: 64, height: 64, borderRadius: radius.md },
  addTile: { width: 80, height: 80, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.border.strong, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  clipMark: { position: 'absolute', left: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(10,10,11,0.6)', alignItems: 'center', justifyContent: 'center' },
}));
