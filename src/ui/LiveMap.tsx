import { Bike, MapPin, Store } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import type { LivePoint } from '@/domain/liveTracking';
import { color, elevation, radius } from '@/theme/tokens';

export interface LiveMapProps {
  shop: LivePoint;
  dropoff: LivePoint;
  courier: LivePoint | null;
  /** Prochain arrêt du livreur : le trait part du livreur vers ce point. */
  next: LivePoint;
}

const ll = (p: LivePoint) => ({ latitude: p.lat, longitude: p.lng });
const PAD = { top: 56, right: 40, bottom: 32, left: 40 };

/**
 * Carte D2 / L5 / L6 en direct (Apple Plans sur iPhone, Google Maps sur Android,
 * via react-native-maps inclus dans Expo Go). Mêmes épingles que le Figma
 * « Map » : boutique (noir), point de livraison (orange), livreur (blanc).
 */
export function LiveMap({ shop, dropoff, courier, next }: LiveMapProps) {
  const map = useRef<MapView>(null);
  const hasCourier = !!courier;
  // Cadre la boutique, le client et le livreur ; une seule fois quand le livreur apparaît,
  // pour ne pas reprendre la main si l'acheteur déplace la carte.
  useEffect(() => {
    const pts = [shop, dropoff, ...(courier ? [courier] : [])].map(ll);
    const t = setTimeout(() => map.current?.fitToCoordinates(pts, { edgePadding: PAD, animated: true }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop.lat, shop.lng, dropoff.lat, dropoff.lng, hasCourier]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: (shop.lat + dropoff.lat) / 2, longitude: (shop.lng + dropoff.lng) / 2, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        <Polyline coordinates={[ll(shop), ll(dropoff)]} strokeColor={color.bg.accent} strokeWidth={4} lineDashPattern={[8, 6]} />
        {courier ? <Polyline coordinates={[ll(courier), ll(next)]} strokeColor={color.bg.accent} strokeWidth={4} /> : null}
        <Marker coordinate={ll(shop)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel="Boutique">
          <View style={[styles.pin, { backgroundColor: color.bg.inverse }]}>
            <Store size={16} color={color.icon.inverse} strokeWidth={2} />
          </View>
        </Marker>
        <Marker coordinate={ll(dropoff)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel="Point de livraison">
          <View style={[styles.pin, { backgroundColor: color.bg.accent }]}>
            <MapPin size={16} color={color.icon.inverse} strokeWidth={2} />
          </View>
        </Marker>
        {courier ? (
          <Marker coordinate={ll(courier)} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel="Livreur">
            <View style={styles.courier}>
              <Bike size={16} color={color.icon.accent} strokeWidth={2} />
            </View>
          </Marker>
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  pin: { width: 32, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  courier: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: color.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation[2],
  },
});
