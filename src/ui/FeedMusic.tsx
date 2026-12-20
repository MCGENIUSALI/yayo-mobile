import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { Music, Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { EXTRACT_SECONDS, getTrack } from '@/domain/music';
import { fixed, radius, space } from '@/theme/tokens';
import { TRACK_SOURCES } from './musicAssets';
import { haptic, PressableScale } from './Pressable';
import { Text } from './Text';

/* US-40 · Son du fil : coupé par défaut (les navigateurs et beaucoup de téléphones refusent un son
   lancé sans geste) ; le haut-parleur l'active pour toute la session, comme sur Instagram. */
let soundOn = false;
const listeners = new Set<() => void>();
export function setFeedSound(on: boolean) {
  soundOn = on;
  listeners.forEach((l) => l());
}
export function useFeedSound(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => soundOn,
    () => soundOn,
  );
}

// Réglages du lecteur hors du composant : le React Compiler interdit de modifier une valeur de hook dans le rendu ou un effet.
const applyMuted = (p: VideoPlayer, muted: boolean) => {
  p.muted = muted;
};

/**
 * Lecteur d'un extrait de 15 s (boucle sur l'extrait). Invisible : un VideoView de 1 px porte le son
 * (expo-video lit aussi l'audio, sur téléphone comme sur le web).
 */
export function MusicPlayer({ trackId, start, playing, muted }: { trackId: string; start: number; playing: boolean; muted: boolean }) {
  const source = TRACK_SOURCES[trackId];
  const player = useVideoPlayer(source ?? null, (p) => {
    p.loop = false;
    p.muted = muted;
    p.timeUpdateEventInterval = 0.5;
    p.currentTime = start;
  });
  // Fin de l'extrait (ou du morceau) : retour au début de l'extrait.
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (currentTime >= start + EXTRACT_SECONDS || currentTime < start - 1) player.seekBy(start - currentTime);
  });
  useEventListener(player, 'playToEnd', () => {
    player.seekBy(start - player.currentTime);
    player.play();
  });
  useEffect(() => {
    applyMuted(player, muted);
  }, [player, muted]);
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);
  if (!source) return null;
  return <VideoView player={player} style={styles.hidden} nativeControls={false} pointerEvents="none" />;
}

/** « ♪ Titre · YA YO Sons », en haut à gauche de la photo (US-40). */
export function MusicPill({ trackId }: { trackId: string }) {
  const track = getTrack(trackId);
  if (!track) return null;
  return (
    <View style={styles.pill} pointerEvents="none" accessibilityLabel={`Musique : ${track.title}, ${track.artist}`}>
      <Music size={14} color={fixed.white} strokeWidth={2} />
      <Text variant="labelS" color={fixed.white} numberOfLines={1} style={styles.pillText}>
        {`${track.title} · ${track.artist}`}
      </Text>
    </View>
  );
}

/** Haut-parleur en bas à droite de la photo : active ou coupe le son du fil. */
export function SoundButton() {
  const on = useFeedSound();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={on ? 'Couper le son' : 'Activer le son'}
      onPress={() => {
        haptic('selection');
        setFeedSound(!on);
      }}
      hitSlop={10}
      scaleTo={0.9}
      style={styles.sound}
    >
      {on ? <Volume2 size={16} color={fixed.white} strokeWidth={2} /> : <VolumeX size={16} color={fixed.white} strokeWidth={2} />}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: 0, top: 0 },
  pill: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    maxWidth: '75%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: space.md,
    borderRadius: radius.full,
    backgroundColor: 'rgba(10,10,11,0.55)',
  },
  pillText: { flexShrink: 1 },
  sound: {
    position: 'absolute',
    right: space.md,
    bottom: space.md,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(10,10,11,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
