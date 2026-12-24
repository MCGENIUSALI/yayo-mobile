import { Bike, MapPin, Store } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { routeLines, type LivePoint } from '@/domain/liveTracking';
import { color, elevation, font, radius, themed } from '@/theme/tokens';
import { Text } from './Text';

export interface LiveMapProps {
  shop: LivePoint;
  dropoff: LivePoint;
  courier: (LivePoint & { heading?: number | null }) | null;
  /** Étape de la livraison : décide du trajet gris (fait) et orange (à faire). */
  delivery: string;
  /** Bulle sur la moto, ex. « 8 min » (D2 v2). */
  etaLabel?: string;
  /** Étiquette du point de livraison, ex. « Toi · Lingwala » (D2 v2). */
  dropoffLabel?: string;
  /** Place à laisser en bas (feuille D2 v2) et en haut (boutons) quand la carte cadre le trajet. */
  inset?: { top: number; bottom: number };
  /** Chaque nouvelle valeur recadre la carte (bouton « Recentrer »). */
  recenter?: number;
}

const ll = (p: LivePoint) => ({ latitude: p.lat, longitude: p.lng });

/**
 * Carte D2 / L5 / L6 en direct (Apple Plans sur iPhone, Google Maps sur Android,
 * via react-native-maps inclus dans Expo Go). Figma « D2 v2 · Suivi en direct » :
 * boutique (noir), point de livraison (orange + étiquette), moto (blanc, flèche
 * dans le sens de la marche, bulle du temps restant).
 */
export function LiveMap({ shop, dropoff, courier, delivery, etaLabel, dropoffLabel, inset = { top: 56, bottom: 32 }, recenter = 0 }: LiveMapProps) {
  const map = useRef<MapView>(null);
  const hasCourier = !!courier;
  // Cadre la boutique, le client et le livreur : au départ, quand le livreur apparaît
  // et sur « Recentrer » ; pas à chaque position, pour laisser l'acheteur déplacer la carte.
  useEffect(() => {
    const pts = [shop, dropoff, ...(courier ? [courier] : [])].map(ll);
    const t = setTimeout(
      () => map.current?.fitToCoordinates(pts, { edgePadding: { top: inset.top, right: 48, bottom: inset.bottom, left: 48 }, animated: true }),
      300,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop.lat, shop.lng, dropoff.lat, dropoff.lng, hasCourier, recenter, inset.top, inset.bottom]);

  const r = routeLines(shop, dropoff, courier, delivery);
  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: (shop.lat + dropoff.lat) / 2, longitude: (shop.lng + dropoff.lng) / 2, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        showsPointsOfInterests={false}
      >
        {r.planned.length ? <Polyline coordinates={r.planned.map(ll)} strokeColor={color.bg.accent} strokeWidth={4} lineDashPattern={[8, 6]} /> : null}
        {r.done.length ? <Polyline coordinates={r.done.map(ll)} strokeColor={color.icon.disabled} strokeWidth={5} /> : null}
        {r.todo.length ? <Polyline coordinates={r.todo.map(ll)} strokeColor={color.bg.accent} strokeWidth={6} /> : null}
        <Marker coordinate={ll(shop)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel="Boutique">
          <View style={[styles.pin, { backgroundColor: color.bg.inverse }]}>
            <Store size={16} color={color.icon.inverse} strokeWidth={2} />
          </View>
        </Marker>
        <Marker coordinate={ll(dropoff)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel="Point de livraison">
          <View style={styles.dropWrap}>
            <View style={[styles.drop, { backgroundColor: color.bg.accent }]}>
              <MapPin size={20} color={color.icon.onAccent} strokeWidth={2} />
            </View>
            {dropoffLabel ? (
              <View style={styles.dropLabel}>
                <Text variant="labelS" numberOfLines={1}>
                  {dropoffLabel}
                </Text>
              </View>
            ) : null}
          </View>
        </Marker>
        {courier ? (
          <Marker coordinate={ll(courier)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel={etaLabel ? `Livreur, ${etaLabel}` : 'Livreur'}>
            <View style={styles.courierWrap}>
              <View style={styles.halo} />
              {courier.heading !== null && courier.heading !== undefined ? (
                <View style={[styles.arrowRing, { transform: [{ rotate: `${courier.heading}deg` }] }]}>
                  <View style={styles.arrow} />
                </View>
              ) : null}
              <View style={styles.courier}>
                <Bike size={22} color={color.icon.accent} strokeWidth={2} />
              </View>
              {etaLabel ? (
                <View style={styles.eta}>
                  <Text variant="labelS" color={color.text.inverse} style={styles.etaText}>
                    {etaLabel}
                  </Text>
                </View>
              ) : null}
            </View>
          </Marker>
        ) : null}
      </MapView>
    </View>
  );
}

const C = 120; // marqueur du livreur : la moto au centre, la bulle à droite.
const styles = themed(() => StyleSheet.create({
  pin: { width: 32, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  // La pastille au-dessus de l'épingle, l'épingle au centre (ancre du marqueur).
  dropWrap: { width: 200, height: 112, alignItems: 'center', justifyContent: 'center' },
  drop: { width: 40, height: 40, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', ...elevation[2] },
  dropLabel: {
    position: 'absolute',
    top: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: color.bg.surface,
    ...elevation[1],
  },
  courierWrap: { width: C, height: 72, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 64, height: 64, borderRadius: radius.full, backgroundColor: color.bg.accent, opacity: 0.18 },
  arrowRing: { position: 'absolute', width: 64, height: 64, alignItems: 'center' },
  arrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: color.bg.accent,
  },
  courier: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.border.accent,
    backgroundColor: color.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation[2],
  },
  eta: { position: 'absolute', left: C / 2 + 26, top: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, backgroundColor: color.bg.inverse },
  etaText: { fontFamily: font.semibold },
}));
