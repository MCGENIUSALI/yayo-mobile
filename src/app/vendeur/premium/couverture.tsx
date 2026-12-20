import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Camera, Hand, ImagePlus, Info, LayoutGrid, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { useLookDraft, type LookDraft } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { ProductImage } from '@/ui/Commerce';
import { premiumGate } from '@/ui/PremiumGate';
import { PressableScale } from '@/ui/Pressable';
import { LookSteps } from '@/ui/ShopLook';
import { PICK_ERROR, pickPhoto } from '@/ui/pickPhoto';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';
import { useLookShop } from '@/ui/useLookShop';

const COVER_H = 200;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** P2 · Couverture et photo (US-33b) : couverture façon Facebook, recadrée en la glissant, et photo de profil. */
export default function LookCover() {
  const toast = useToast();
  const [mine, d, update] = useLookDraft();
  const { view, items } = useLookShop(d);
  const gate = premiumGate(mine, 'Couverture et photo');
  if (gate) return gate;

  const pick = async (field: 'banner' | 'logo', source: 'library' | 'camera') => {
    const r = await pickPhoto(source);
    if (!r.ok) {
      if (PICK_ERROR[r.reason]) toast(PICK_ERROR[r.reason]!, 'danger');
      return;
    }
    update(field === 'banner' ? { banner: r.uri, coverMode: 'photo', coverFocus: 0.5, coverZoom: 1 } : { logo: r.uri });
  };
  const mosaic = d.featured.length ? d.featured : items.slice(0, 3).map((p) => p.id);
  const pending = d.pending?.banner || d.pending?.logo;

  return (
    <Screen>
      <TopAppBar title="Couverture et photo" />
      <LookSteps step={2} />
      <Content gap={space.lg} top={0} style={{ paddingHorizontal: 0 }}>
        <View>
          <CoverEditor d={d} update={update} mosaic={mosaic} />
          <View style={styles.coverButton}>
            <Button label="Modifier la couverture" variant="outline" size="S" leadingIcon={Camera} onPress={() => pick('banner', 'library')} />
          </View>
          <PressableScale accessibilityRole="button" accessibilityLabel="Changer la photo de profil" onPress={() => pick('logo', 'library')} scaleTo={pressScale.icon} style={styles.avatarRing}>
            <View style={styles.avatar}>{view.logo ? <Image source={view.logo} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text variant="h3">{view.initials}</Text>}</View>
            <View style={styles.badge}>
              <Camera size={16} color={color.icon.primary} strokeWidth={2} />
            </View>
          </PressableScale>
        </View>

        <View style={styles.pad}>
          {d.coverMode === 'photo' && d.banner ? <ZoomSlider value={d.coverZoom} onChange={(coverZoom) => update({ coverZoom })} /> : null}
          <Text variant="labelL">Choisir l’image de couverture</Text>
          <Option icon={ImagePlus} title="Importer une photo" body="Depuis ta galerie" on={d.coverMode === 'photo' && !!d.banner} onPress={() => pick('banner', 'library')} />
          <Option icon={Camera} title="Prendre une photo" body="Avec l’appareil photo" onPress={() => pick('banner', 'camera')} />
          <Option
            icon={LayoutGrid}
            title="Composer avec mes produits"
            body={mosaic.length ? `Mosaïque de ${Math.min(3, mosaic.length)} produits en ligne` : 'Mets d’abord un produit en ligne'}
            on={d.coverMode === 'mosaic'}
            disabled={!mosaic.length}
            onPress={() => update({ coverMode: 'mosaic' })}
          />
          <View style={styles.note}>
            <Info size={14} color={color.icon.secondary} strokeWidth={2} />
            <Text variant="bodyS" color={color.text.secondary} style={{ flex: 1 }}>
              {pending
                ? 'Une image attend la vérification YA YO. Les acheteurs la verront une fois vérifiée.'
                : d.rejectedAt
                  ? 'YA YO a refusé tes dernières images. Choisis-en d’autres.'
                  : 'Image vérifiée par YA YO avant d’être visible. Pas de numéro, de lien ni de logo d’une autre marque.'}
            </Text>
          </View>
        </View>
      </Content>
      <BottomBar>
        <View style={styles.actions}>
          <Button label="Continuer" fill haptic="medium" onPress={() => router.push('/vendeur/premium/apparence')} style={{ flex: 1 }} />
          <Button label="Passer" variant="outline" onPress={() => router.push('/vendeur/premium/apparence')} />
        </View>
      </BottomBar>
    </Screen>
  );
}

/** Couverture : glisser vers le haut ou le bas change le recadrage. */
function CoverEditor({ d, update, mosaic }: { d: LookDraft; update: (p: Partial<LookDraft>) => void; mosaic: string[] }) {
  const start = useRef(d.coverFocus);
  const focus = useRef(d.coverFocus);
  const onChange = useRef(update);
  useEffect(() => {
    focus.current = d.coverFocus;
    onChange.current = update;
  });
  const [dragging, setDragging] = useState(false);
  // Les refs ne sont lues que dans les gestes, jamais pendant le rendu.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderGrant: () => {
        start.current = focus.current;
        setDragging(true);
      },
      onPanResponderMove: (_, g) =>
        onChange.current({
          coverFocus: clamp(start.current - g.dy / COVER_H, 0, 1),
        }),
      onPanResponderRelease: () => setDragging(false),
      onPanResponderTerminate: () => setDragging(false),
    }),
  );
  const { items } = useLookShop(d);
  const byId = new Map(items.map((p) => [p.id, p]));

  if (d.coverMode === 'mosaic') {
    return (
      <View style={[styles.cover, { flexDirection: 'row', gap: 2 }]} accessibilityLabel="Couverture : mosaïque de produits">
        {mosaic.slice(0, 3).map((id) => (byId.get(id) ? <ProductImage key={id} product={byId.get(id)!} rounded={0} style={{ flex: 1, height: COVER_H }} /> : null))}
      </View>
    );
  }
  if (!d.banner) {
    return (
      <View style={[styles.cover, styles.empty]}>
        <ImagePlus size={28} color={color.icon.secondary} strokeWidth={2} />
        <Text variant="bodyS" color={color.text.secondary}>
          Ajoute une photo de couverture
        </Text>
      </View>
    );
  }
  return (
    <View
      style={styles.cover}
      {...pan.panHandlers}
      accessible
      accessibilityLabel="Couverture"
      accessibilityHint="Glisse vers le haut ou le bas pour recadrer"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        update({
          coverFocus: clamp(d.coverFocus + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1), 0, 1),
        })
      }
    >
      <Image
        source={d.banner}
        style={[StyleSheet.absoluteFill, { transform: [{ scale: d.coverZoom }] }]}
        contentFit="cover"
        contentPosition={{
          left: '50%',
          top: `${Math.round(d.coverFocus * 100)}%`,
        }}
      />
      {dragging ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {[1, 2].map((i) => (
            <View key={`v${i}`} style={[styles.gridV, { left: `${(i * 100) / 3}%` }]} />
          ))}
          {[1, 2].map((i) => (
            <View key={`h${i}`} style={[styles.gridH, { top: `${(i * 100) / 3}%` }]} />
          ))}
        </View>
      ) : null}
      <View style={styles.hint} pointerEvents="none">
        <Hand size={14} color="#FFFFFF" strokeWidth={2} />
        <Text variant="labelS" color="#FFFFFF">
          Glisse pour recadrer
        </Text>
      </View>
    </View>
  );
}

/** « Taille » : agrandit la photo de couverture (1× à 2×). */
function ZoomSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [w, setW] = useState(1);
  const set = (x: number) => onChange(Math.round(clamp(1 + x / w, 1, 2) * 100) / 100);
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => set(e.nativeEvent.locationX),
    onPanResponderMove: (e) => set(e.nativeEvent.locationX),
  });
  const pos = (value - 1) * w;
  return (
    <View style={styles.zoomRow}>
      <Text variant="labelM">Taille</Text>
      <View
        style={styles.track}
        onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Taille de la couverture"
        accessibilityValue={{
          min: 100,
          max: 200,
          now: Math.round(value * 100),
          text: `${Math.round(value * 100)} %`,
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(clamp(value + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1), 1, 2))}
      >
        <View style={styles.rail} pointerEvents="none" />
        <View style={[styles.fill, { width: pos }]} pointerEvents="none" />
        <View style={[styles.knob, { left: pos - 10 }]} pointerEvents="none" />
      </View>
    </View>
  );
}

function Option({ icon: Icon, title, body, on, disabled, onPress }: { icon: LucideIcon; title: string; body: string; on?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      accessibilityLabel={`${title}. ${body}`}
      disabled={disabled}
      onPress={onPress}
      scaleTo={pressScale.card}
      style={[styles.option, on && styles.optionOn, disabled && { opacity: 0.5 }]}
    >
      <Icon size={22} color={on ? color.icon.accent : color.icon.primary} strokeWidth={2} />
      <View style={{ flex: 1 }}>
        <Text variant="labelM">{title}</Text>
        <Text variant="bodyS" color={color.text.secondary}>
          {body}
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = themed(() => StyleSheet.create({
  pad: { paddingHorizontal: space.screen, gap: space.md, paddingTop: 72 },
  cover: {
    height: COVER_H,
    overflow: 'hidden',
    backgroundColor: color.bg.surfaceSunken,
  },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.xs },
  coverButton: { position: 'absolute', right: space.screen, top: COVER_H - 46 },
  avatarRing: {
    position: 'absolute',
    left: 12,
    top: COVER_H - 56,
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: color.bg.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    overflow: 'hidden',
    backgroundColor: color.bg.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: 4,
    bottom: 6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: color.bg.surfaceSunken,
    borderWidth: 3,
    borderColor: color.bg.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    top: COVER_H / 2 - 16,
    height: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0,0,0,0.6)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gridV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  gridH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  zoomRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  track: { flex: 1, height: 32, justifyContent: 'center' },
  rail: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.border.default,
  },
  fill: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.bg.brand,
  },
  knob: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: color.bg.surface,
    borderWidth: 2,
    borderColor: color.bg.brand,
  },
  note: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  actions: { flexDirection: 'row', gap: space.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionOn: {
    borderColor: color.bg.brand,
    backgroundColor: color.bg.accentSubtle,
  },
}));
