import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { LocateFixed, MapPin } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { communeCenter, inKinshasa } from '@/domain/kinshasa';
import { buyerAddresses } from '@/domain/state';
import { useStore } from '@/store/AppStore';
import { useAddressActions } from '@/store/useAddresses';
import { color, elevation, radius, space, themed, fixed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { MapPicker, type LatLng } from '@/ui/MapPicker';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** Distance en mètres entre deux points proches (assez précis à l'échelle d'une rue). */
function metres(a: LatLng, b: LatLng): number {
  const k = 111_320;
  const dx = (a.lng - b.lng) * k * Math.cos((a.lat * Math.PI) / 180);
  const dy = (a.lat - b.lat) * k;
  return Math.hypot(dx, dy);
}

/**
 * C2b · « Point placé sur la carte · Toucher pour déplacer ». L'acheteur déplace la
 * carte sous l'épingle, ou prend sa position (GPS) ; le point est gardé sur
 * l'adresse : le livreur le voit et le prix à la distance part de là.
 */
export default function MapPointScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state } = useStore();
  const actions = useAddressActions();
  const toast = useToast();
  const address = useMemo(() => buyerAddresses(state).find((a) => a.id === id), [state, id]);
  const start = useMemo<LatLng>(() => address?.point ?? communeCenter(address?.commune), [address]);
  const [center, setCenter] = useState<LatLng>(start);
  const [gps, setGps] = useState<{ at: LatLng; accuracy: number } | null>(
    address?.point?.accuracy != null ? { at: address.point, accuracy: address.point.accuracy } : null,
  );
  const [focus, setFocus] = useState<LatLng | undefined>();
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!address) {
    return (
      <Screen>
        <TopAppBar title="Point sur la carte" />
        <Content>
          <Text variant="bodyM" color={color.text.secondary}>
            Cette adresse n’existe plus.
          </Text>
        </Content>
      </Screen>
    );
  }

  // Encore sur la position GPS (à quelques mètres près) : on garde sa précision.
  const accuracy = gps && metres(gps.at, center) <= Math.max(10, gps.accuracy) ? gps.accuracy : undefined;
  const outside = !inKinshasa(center.lat, center.lng);

  const locate = async () => {
    if (locating) return;
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        toast('Autorise la localisation pour YA YO, ou déplace la carte toi-même.', 'danger');
        return;
      }
      const p = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const at = { lat: p.coords.latitude, lng: p.coords.longitude };
      if (!inKinshasa(at.lat, at.lng)) {
        toast('Tu n’es pas à Kinshasa : place le point de livraison à la main.', 'danger');
        return;
      }
      setGps({ at, accuracy: p.coords.accuracy ?? 30 });
      setCenter(at);
      setFocus({ ...at });
    } catch {
      toast('Position introuvable. Vérifie que la localisation est activée.', 'danger');
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    if (saving || outside) return;
    setSaving(true);
    const r = await actions.setPoint(address.id, {
      lat: center.lat,
      lng: center.lng,
      accuracy,
    });
    setSaving(false);
    if (!r.ok) {
      toast(r.message, 'danger');
      return;
    }
    toast('Point enregistré.', 'success');
    router.back();
  };

  return (
    <Screen>
      <TopAppBar title="Point sur la carte" />
      <View style={styles.map}>
        <MapPicker initial={start} focus={focus} onMove={setCenter} />
        {/* Épingle fixe : la pointe est au centre exact de la carte. */}
        <View pointerEvents="none" style={styles.pinWrap}>
          <View style={styles.pin}>
            <MapPin size={40} color={fixed.white} fill={color.bg.accent} strokeWidth={1.75} />
          </View>
          <View style={styles.pinDot} />
        </View>
        <View style={styles.locate}>
          <Button
            label={locating ? 'Localisation…' : 'Ma position'}
            variant="secondary"
            size="S"
            leadingIcon={LocateFixed}
            loading={locating}
            onPress={locate}
            style={elevation[2]}
          />
        </View>
      </View>
      <BottomBar>
        <View style={styles.footerText}>
          <Text variant="labelM" numberOfLines={1}>
            {address.label} · {address.commune ?? 'Kinshasa'}
          </Text>
          <Text variant="bodyS" color={outside ? color.text.danger : color.text.secondary}>
            {outside
              ? 'YA YO livre seulement à Kinshasa pour l’instant.'
              : accuracy != null
                ? `Ta position, précise à ${Math.max(5, Math.round(accuracy))} m. Ajuste l’épingle sur ta porte si besoin.`
                : 'Déplace la carte pour mettre l’épingle sur ta porte.'}
          </Text>
        </View>
        <Button label="Valider ce point" haptic="medium" loading={saving} disabled={outside} onPress={save} fill />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  map: { flex: 1, overflow: 'hidden', backgroundColor: color.bg.surfaceSunken },
  pinWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The pin's tip sits on the centre: lift it by its height.
  pin: { marginBottom: 40 },
  pinDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: color.bg.brand,
    borderWidth: 2,
    borderColor: color.bg.surface,
  },
  locate: { position: 'absolute', right: space.lg, bottom: space.lg },
  footerText: { gap: 2 },
}));
