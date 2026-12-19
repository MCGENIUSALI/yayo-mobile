import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';

/**
 * US-36 · Vidéo lue dans le fil d'accueil (façon Instagram) : muette, lancée quand la publication
 * est la plus visible, en pause sinon. `loop` = sans fin (élément vidéo d'un carrousel) ;
 * sinon elle s'arrête et prévient avec `onEnded`. Changer `replay` la relance du début.
 */
export function FeedVideo({ source, playing, loop = false, onEnded, replay = 0 }: { source: number | string; playing: boolean; loop?: boolean; onEnded?: () => void; replay?: number }) {
  const player = useVideoPlayer(source, (p) => {
    p.muted = true;
    p.loop = loop;
  });
  // useEventListener always calls the latest onEnded.
  useEventListener(player, 'playToEnd', () => onEnded?.());

  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);

  useEffect(() => {
    if (replay > 0) player.replay();
  }, [player, replay]);

  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls={false} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  // Explicit size: on web a <video> does not stretch to left/right/top/bottom insets.
  video: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
});
