import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';

export interface LatLng {
  lat: number;
  lng: number;
}

/** Zoom de départ : quelques rues autour du point (~600 m de large). */
const DELTA = 0.006;

/**
 * Carte où l'acheteur place son point (C2b « Point placé sur la carte ») : la carte
 * bouge sous l'épingle fixée au centre (dessinée par l'écran). Apple Plans sur
 * iPhone, Google Maps sur Android (react-native-maps, inclus dans Expo Go).
 * `focus` recentre la carte (bouton « Ma position ») ; chaque nouvel objet relance.
 */
export function MapPicker({ initial, focus, onMove }: { initial: LatLng; focus?: LatLng; onMove: (c: LatLng) => void }) {
  const map = useRef<MapView>(null);
  useEffect(() => {
    if (focus)
      map.current?.animateToRegion(
        {
          latitude: focus.lat,
          longitude: focus.lng,
          latitudeDelta: DELTA,
          longitudeDelta: DELTA,
        },
        400,
      );
  }, [focus]);
  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: initial.lat,
          longitude: initial.lng,
          latitudeDelta: DELTA,
          longitudeDelta: DELTA,
        }}
        onRegionChangeComplete={(r: Region) => onMove({ lat: r.latitude, lng: r.longitude })}
        showsUserLocation
        showsMyLocationButton={false}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      />
    </View>
  );
}
