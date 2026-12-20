import { ArrowLeft, ChevronDown, ChevronUp, Lock, Navigation, Phone, Share2, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getShop } from '@/domain/catalog';
import { formatTime } from '@/domain/format';
import { liveEta, liveLabel, type LiveMapData } from '@/domain/liveTracking';
import { buildTimeline, etaLabel, showReceiptCode, type StepState } from '@/domain/tracking';
import type { Order } from '@/domain/types';
import { duration } from '@/theme/motion';
import { color, elevation, radius, space, themed } from '@/theme/tokens';
import { Avatar } from './Commerce';
import { useToast } from './Feedback';
import { LiveMap } from './LiveMap';
import { PressableScale } from './Pressable';
import { DeliveryStatusBadge } from './Status';
import { Text } from './Text';
import { IconButton } from './TopAppBar';
import { useNow } from './TrackingMap';

/** D2 v2 / v2b : pendant la mission (livreur vers la boutique, puis vers le client). */
export const showLiveTracking = (order: Order, live: LiveMapData | null | undefined): live is LiveMapData =>
  !!live && !order.cancellation && (order.delivery === 'picking_up' || order.delivery === 'delivering');

/**
 * D2 v2 · Suivi en direct (Figma 1375:2) et D2 v2b · Suivi détaillé ouvert (1376:25) :
 * carte plein écran, boutons flottants, feuille du bas. « Voir le suivi détaillé »
 * fait monter la feuille avec la frise et les actions (`details`).
 */
export function LiveTrackingView({
  order,
  live,
  onBack,
  onShare,
  details,
}: {
  order: Order;
  live: LiveMapData;
  onBack: () => void;
  onShare: () => void;
  /** Contenu de la feuille ouverte : frise, Signaler un problème. */
  details: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const toast = useToast();
  const reduced = useReducedMotion();
  const now = useNow(5000);
  const [open, setOpen] = useState(false);
  const [sheetH, setSheetH] = useState(360);
  const [recenter, setRecenter] = useState(0);

  const shop = getShop(order.shopId);
  const fix = live.courier;
  const eta = order.milestones.arrivedAt ? null : liveEta(live, order.delivery, now);
  const chip = fix ? liveLabel(fix.updatedAt, now) : null;
  const steps = buildTimeline(order, new Date(now));
  const courierName = order.courier?.name ?? 'Ton livreur';
  const fallback = etaLabel(order);

  const title = order.milestones.arrivedAt ? `${courierName} est arrivé` : eta ? `Arrive dans ${eta.minutes} min` : fallback.value;
  const subtitle = order.milestones.arrivedAt
    ? 'Vérifie ton colis, puis donne ton code.'
    : eta
      ? `Vers ${formatTime(eta.arrival.toISOString())} · encore ${eta.km.toLocaleString('fr-FR')} km`
      : fallback.caption;
  const progressText =
    order.delivery === 'picking_up'
      ? `${courierName} va chercher ton colis chez ${shop.name}`
      : order.milestones.pickedUpAt
        ? `Colis collecté à ${formatTime(order.milestones.pickedUpAt)} · en route vers toi`
        : 'En route vers toi';
  const vehicle = [
    order.courier?.vehicle ?? live.transport,
    live.plate,
    order.courier?.rating ? `${order.courier.rating.toLocaleString('fr-FR')} ★` : 'nouveau',
    'vérifié',
  ]
    .filter(Boolean)
    .join(' · ');
  const commune = order.buyer?.commune;
  const top = insets.top + space.sm;
  const maxOpen = height - (insets.top + 240);

  return (
    <View style={styles.root}>
      <LiveMap
        shop={live.shop}
        dropoff={live.dropoff}
        courier={fix}
        delivery={order.delivery}
        etaLabel={eta ? `${eta.minutes} min` : undefined}
        dropoffLabel={commune ? `Toi · ${commune}` : 'Toi'}
        inset={{ top: top + 44 + space.xl + 32, bottom: sheetH + space.xl }}
        recenter={recenter}
      />

      <View style={[styles.topBar, { top }]} pointerEvents="box-none">
        <RoundButton icon={ArrowLeft} label="Retour" onPress={onBack} />
        {chip ? (
          <View style={styles.chip} accessibilityLiveRegion="polite">
            <View style={[styles.dot, { backgroundColor: chip.fresh ? color.bg.success : color.icon.disabled }]} />
            <Text variant="labelS">{chip.label}</Text>
          </View>
        ) : (
          <View />
        )}
        <RoundButton icon={Share2} label="Partager le suivi" onPress={onShare} />
      </View>

      <View style={[styles.recenter, { bottom: sheetH + space.lg }]} pointerEvents="box-none">
        <RoundButton icon={Navigation} label="Recentrer la carte" onPress={() => setRecenter((n) => n + 1)} />
      </View>

      <Animated.View
        layout={reduced ? undefined : LinearTransition.duration(duration.base)}
        style={[styles.sheet, { paddingBottom: insets.bottom + space.sm }, open && { maxHeight: maxOpen }]}
        onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}
      >
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={open ? 'Réduire le suivi' : 'Voir le suivi détaillé'}
          onPress={() => setOpen((v) => !v)}
          style={styles.handleHit}
          scaleTo={1}
        >
          <View style={styles.handle} />
        </PressableScale>
        <ScrollView
          scrollEnabled={open}
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.sheetContent}
          bounces={false}
        >
          <View style={styles.etaRow}>
            <View style={styles.flex}>
              <Text variant="h2" accessibilityRole="header">
                {title}
              </Text>
              <Text variant="bodyM" color={color.text.secondary}>
                {subtitle}
              </Text>
            </View>
            <DeliveryStatusBadge status={order.delivery} />
          </View>

          <View style={styles.progress}>
            <View style={styles.bars} accessibilityLabel={`Étape ${steps.findIndex((s) => s.state === 'current') + 1} sur ${steps.length}`}>
              {steps.map((s) => (
                <ProgressBar key={s.key} state={s.state} />
              ))}
            </View>
            <Text variant="labelS" color={color.text.secondary}>
              {progressText}
            </Text>
          </View>

          <View style={styles.divider} />

          {order.courier ? (
            <View style={styles.courierRow}>
              <Avatar initials={order.courier.initials} verified />
              <View style={styles.flex}>
                <Text variant="labelL">{courierName}</Text>
                <Text variant="labelS" color={color.text.secondary} numberOfLines={1}>
                  {vehicle}
                </Text>
              </View>
              <IconButton icon={Phone} label="Appeler le livreur" onPress={() => toast('Appel via YA YO : numéro masqué (simulation).')} />
            </View>
          ) : null}

          {showReceiptCode(order) && order.receiptCode ? (
            <View style={styles.code} accessibilityLabel={`Code à donner au livreur : ${order.receiptCode.split('').join(' ')}`}>
              <Lock size={18} color={color.icon.accent} strokeWidth={2} />
              <Text variant="labelM" color={color.text.accent} style={styles.flex}>
                Code à donner au livreur
              </Text>
              <Text variant="h2" style={styles.codeDigits}>
                {order.receiptCode}
              </Text>
            </View>
          ) : null}

          {open ? (
            <View style={styles.details}>
              <Text variant="h4" accessibilityRole="header">
                Suivi
              </Text>
              {details}
            </View>
          ) : null}

          <PressableScale accessibilityRole="button" onPress={() => setOpen((v) => !v)} style={styles.more} haptic="selection">
            <Text variant="labelM">{open ? 'Réduire le suivi' : 'Voir le suivi détaillé'}</Text>
            {open ? <ChevronDown size={18} color={color.icon.primary} strokeWidth={2} /> : <ChevronUp size={18} color={color.icon.primary} strokeWidth={2} />}
          </PressableScale>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function RoundButton({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} haptic="selection" style={styles.round}>
      <Icon size={20} color={color.icon.primary} strokeWidth={2} />
    </PressableScale>
  );
}

/** Une des 5 étapes de la frise : pleine (faite), à moitié (en cours), vide (à venir). */
function ProgressBar({ state }: { state: StepState }) {
  return (
    <View style={styles.bar}>
      {state !== 'upcoming' ? <View style={[styles.barFill, { width: state === 'done' ? '100%' : '55%' }]} /> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg.surfaceSunken },
  flex: { flex: 1, minWidth: 0 },
  topBar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 1000 },
  round: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: color.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation[2],
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: space.md,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: color.bg.surface,
    ...elevation[1],
  },
  dot: { width: 8, height: 8, borderRadius: radius.full },
  recenter: { position: 'absolute', right: space.lg, zIndex: 1000 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1001,
    backgroundColor: color.bg.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    ...elevation[2],
  },
  handleHit: { alignItems: 'center', paddingTop: 10, paddingBottom: space.sm },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: color.border.strong },
  scroll: { flexGrow: 0, flexShrink: 1 },
  sheetContent: { paddingHorizontal: space.screen, gap: space.lg },
  etaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  progress: { gap: space.sm },
  bars: { flexDirection: 'row', gap: space.xs },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.border.default, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: color.bg.accent },
  divider: { height: 1, backgroundColor: color.border.default },
  courierRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  code: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: space.md,
    paddingLeft: 14,
    paddingRight: space.lg,
    borderRadius: radius.md,
    backgroundColor: color.bg.accentSubtle,
  },
  codeDigits: { letterSpacing: 6 },
  details: { gap: space.lg },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.xs },
}));
