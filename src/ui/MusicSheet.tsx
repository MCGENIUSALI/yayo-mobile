import { Music, Pause, Play } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { clampStart, EXTRACT_SECONDS, extractLabel, getTrack, MOOD_LABEL, MOODS, searchTracks, waveform, type MusicMood, type MusicTrack, type PostMusic } from '@/domain/music';
import { pressScale } from '@/theme/motion';
import { color, fixed, radius, space } from '@/theme/tokens';
import { Button } from './Button';
import { MusicPlayer } from './FeedMusic';
import { Chip } from './Form';
import { PressableScale } from './Pressable';
import { SearchField } from './Search';
import { Sheet } from './Sheet';
import { Text } from './Text';

function Cover({ track, size }: { track: MusicTrack; size: number }) {
  return (
    <View style={[styles.cover, { width: size, height: size, backgroundColor: track.colors[0], borderColor: track.colors[1] }]}>
      <Music size={size * 0.45} color={fixed.white} strokeWidth={2} />
    </View>
  );
}

/**
 * US-40 · SV27 Choisir une musique (bibliothèque YA YO) puis SV28 Choisir l'extrait de 15 s.
 * ▶ écoute un morceau ; toucher la ligne le choisit et ouvre l'extrait.
 */
export function MusicSheet({ visible, value, onClose, onChange }: { visible: boolean; value?: PostMusic; onClose: () => void; onChange: (m: PostMusic | undefined) => void }) {
  const [query, setQuery] = useState('');
  const [mood, setMood] = useState<MusicMood | 'all'>('all');
  const [listening, setListening] = useState<string | null>(null);
  const [picked, setPicked] = useState<PostMusic | null>(null);
  const waveWidth = useRef(0);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    // À l'ouverture : la musique déjà choisie s'ouvre sur son extrait, sinon la liste.
    setPicked(visible && value ? value : null);
    setListening(null);
  }
  const close = () => {
    setListening(null);
    onClose();
  };
  const track = picked ? getTrack(picked.trackId) : undefined;

  if (picked && track) {
    const bars = waveform(track.id);
    const from = picked.start / track.duration;
    const to = (picked.start + EXTRACT_SECONDS) / track.duration;
    return (
      <Sheet
        visible={visible}
        onClose={close}
        title="Choisir l’extrait"
        footer={
          <View style={styles.footer}>
            <Button
              label="Retirer"
              variant="outline"
              style={styles.flex}
              onPress={() => {
                onChange(undefined);
                close();
              }}
            />
            <Button
              label="Terminé"
              style={styles.flex}
              onPress={() => {
                onChange(picked);
                close();
              }}
            />
          </View>
        }
      >
        <View style={styles.body}>
          <MusicPlayer key={`${track.id}-${picked.start}`} trackId={track.id} start={picked.start} playing muted={false} />
          <View style={styles.row}>
            <Cover track={track} size={56} />
            <View style={styles.flex}>
              <Text variant="h4">{track.title}</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                {track.artist}
              </Text>
            </View>
            <PressableScale accessibilityRole="button" onPress={() => setPicked(null)} hitSlop={8} scaleTo={pressScale.icon}>
              <Text variant="labelM" color={color.text.accent}>
                Changer
              </Text>
            </PressableScale>
          </View>
          <Text variant="bodyS" color={color.text.secondary}>
            Touche l’onde pour choisir les 15 secondes jouées sur ta publication.
          </Text>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel={`Extrait ${extractLabel(picked.start)}`}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => setPicked({ ...picked, start: clampStart(track, picked.start + (e.nativeEvent.actionName === 'increment' ? 1 : -1)) })}
            onPress={(e) => {
              const w = waveWidth.current || 1;
              // Web : locationX peut manquer ; offsetX donne la même position dans l'onde.
              const n = e.nativeEvent as { locationX?: number; offsetX?: number };
              const x = Number.isFinite(n.locationX) ? n.locationX! : (n.offsetX ?? 0);
              const at = (x / w) * track.duration - EXTRACT_SECONDS / 2;
              setPicked({ ...picked, start: clampStart(track, at) });
            }}
            onLayout={(e) => (waveWidth.current = e.nativeEvent.layout.width)}
            style={styles.wave}
          >
            <View pointerEvents="none" style={[styles.window, { left: `${from * 100}%`, width: `${(to - from) * 100}%` }]} />
            <View pointerEvents="none" style={styles.bars}>
              {bars.map((h, i) => {
                const x = (i + 0.5) / bars.length;
                return <View key={i} style={[styles.bar, { height: 8 + h * 52, backgroundColor: x >= from && x <= to ? color.bg.accent : color.border.strong }]} />;
              })}
            </View>
          </Pressable>
          <Text variant="labelL" align="center">
            {extractLabel(picked.start)}
          </Text>
        </View>
      </Sheet>
    );
  }

  const list = searchTracks(query, mood);
  return (
    <Sheet visible={visible} onClose={close} title="Musique">
      <View style={styles.body}>
        {listening ? <MusicPlayer key={listening} trackId={listening} start={0} playing muted={false} /> : null}
        <View style={styles.searchRow}>
          <SearchField value={query} onChangeText={setQuery} placeholder="Rechercher une musique" accessibilityLabel="Rechercher une musique" />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {MOODS.map((m) => (
            <Chip key={m.id} label={m.label} selected={mood === m.id} onPress={() => setMood(m.id)} />
          ))}
        </ScrollView>
        <View style={{ gap: space.xs }}>
          {list.map((t) => {
            const on = listening === t.id;
            return (
              <PressableScale
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={`${t.title}, ${MOOD_LABEL[t.mood]}, choisir`}
                onPress={() => {
                  setListening(null);
                  setPicked({ trackId: t.id, start: value?.trackId === t.id ? value.start : 0 });
                }}
                haptic="selection"
                scaleTo={pressScale.card}
                style={[styles.track, on && styles.trackOn]}
              >
                <Cover track={t} size={48} />
                <View style={styles.flex}>
                  <Text variant="labelL" numberOfLines={1}>
                    {t.title}
                  </Text>
                  <Text variant="bodyS" color={color.text.secondary}>
                    {`${t.artist} · ${MOOD_LABEL[t.mood]} · 0:${String(t.duration).padStart(2, '0')}`}
                  </Text>
                </View>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={on ? `Arrêter ${t.title}` : `Écouter ${t.title}`}
                  onPress={() => setListening(on ? null : t.id)}
                  hitSlop={8}
                  scaleTo={pressScale.icon}
                  style={[styles.play, on && styles.playOn]}
                >
                  {on ? <Pause size={18} color={fixed.white} strokeWidth={2} /> : <Play size={18} color={color.icon.primary} strokeWidth={2} />}
                </PressableScale>
              </PressableScale>
            );
          })}
          {list.length === 0 ? (
            <Text variant="bodyM" color={color.text.secondary}>
              Aucun morceau ne correspond.
            </Text>
          ) : null}
        </View>
        <Text variant="caption" color={color.text.tertiary}>
          Morceaux libres de droits, choisis par YA YO. ▶ pour écouter, touche le morceau pour le choisir.
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  body: { gap: space.md, paddingBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  chips: { gap: space.sm },
  cover: { borderRadius: radius.sm, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center' },
  track: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md },
  trackOn: { backgroundColor: color.bg.accentSubtle },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.bg.surfaceSunken, alignItems: 'center', justifyContent: 'center' },
  playOn: { backgroundColor: color.bg.accent },
  wave: { height: 72, justifyContent: 'center' },
  window: { position: 'absolute', top: 0, bottom: 0, borderRadius: radius.md, borderWidth: 2, borderColor: color.bg.accent, backgroundColor: color.bg.accentSubtle },
  bars: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  bar: { width: 4, borderRadius: 2 },
  footer: { flex: 1, flexDirection: 'row', gap: space.md },
  searchRow: { flexDirection: 'row' },
});
