import { Image } from 'expo-image';
import { Check, ImagePlus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { ACCENTS, type AccentKey, type LookDraft, type SectionKey } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed, fixed } from '@/theme/tokens';
import { PressableScale } from './Pressable';
import { ShopTemplateView, type TemplateLook } from './ShopTemplate';
import { Text } from './Text';

/** Bannière de la boutique (SV21, SV23, B5b). Sans image : un emplacement vide à remplir. */
export function ShopBanner({ uri, height = 96, onPress }: { uri?: string; height?: number; onPress?: () => void }) {
  const body = uri ? (
    <Image source={uri} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
  ) : (
    <View style={styles.empty}>
      <ImagePlus size={24} color={color.icon.secondary} strokeWidth={2} />
      <Text variant="bodyS" color={color.text.secondary}>
        Ajoute une photo de couverture
      </Text>
    </View>
  );
  if (!onPress) return <View style={[styles.banner, { height }]}>{body}</View>;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel="Changer la bannière" onPress={onPress} scaleTo={pressScale.card} style={[styles.banner, { height }]}>
      {body}
    </PressableScale>
  );
}

/** SV21 · Couleur d'accent : 6 couleurs YA YO, pas de couleur libre. */
export function AccentSwatches({ value, onChange }: { value: AccentKey; onChange: (k: AccentKey) => void }) {
  return (
    <View style={styles.swatches} accessibilityRole="radiogroup">
      {ACCENTS.map((a) => {
        const on = a.key === value;
        return (
          <PressableScale
            key={a.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={a.label}
            haptic="selection"
            scaleTo={pressScale.icon}
            onPress={() => onChange(a.key)}
            style={[styles.ring, on && { borderColor: a.hex }]}
          >
            <View style={[styles.dot, { backgroundColor: a.hex }]}>{on ? <Check size={14} color={fixed.white} strokeWidth={3} /> : null}</View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  banner: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.bg.surfaceSunken },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  swatches: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  ring: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
}));

/* ---------- US-33b · Parcours de personnalisation ---------- */

/** P1–P4 : « Étape n / 4 » et la barre de progression du Figma. */
export function LookSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <View style={stepStyles.wrap} accessibilityLabel={`Étape ${step} sur 4`}>
      <View style={stepStyles.bars}>
        {[1, 2, 3, 4].map((i) => (
          <View
            key={i}
            style={[
              stepStyles.bar,
              {
                backgroundColor: i <= step ? color.bg.brand : color.border.default,
              },
            ]}
          />
        ))}
      </View>
      <Text variant="bodyS" color={color.text.secondary}>
        Étape {step} / 4
      </Text>
    </View>
  );
}

/** Brouillon du vendeur → ce que dessine le template (rubriques vides retirées, comme pour l'acheteur). */
export function draftToTemplateLook(d: LookDraft, reviews: TemplateLook['reviews'] = []): TemplateLook {
  const drop = d.dropTitle.trim() && d.dropAt ? { title: d.dropTitle.trim(), at: d.dropAt } : undefined;
  const story = d.storyText.trim() ? { text: d.storyText.trim(), photo: d.storyPhoto } : undefined;
  const filled: Partial<Record<SectionKey, boolean>> = {
    drop: !!drop,
    story: !!story,
    hours: !!d.hoursText.trim(),
  };
  return {
    template: d.template,
    palette: d.palette,
    customAccent: d.customAccent,
    font: d.font,
    buttons: d.buttons,
    banner: d.banner,
    coverMode: d.coverMode,
    coverFocus: d.coverFocus,
    coverZoom: d.coverZoom,
    slogan: d.slogan.trim() || undefined,
    featured: d.featured,
    sections: d.sections.filter((k) => !d.hidden.includes(k) && filled[k] !== false),
    drop,
    story,
    hours: d.hoursText.trim() || undefined,
    reviews,
  };
}

/** Miniature d'un template (P0, P1, P5) : la vraie page, réduite et non cliquable. */
export function TemplateThumb({
  scale,
  height = 874,
  width = 390,
  selected,
  ...view
}: Omit<Parameters<typeof ShopTemplateView>[0], 'width' | 'interactive'> & {
  scale: number;
  height?: number;
  width?: number;
  selected?: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={[
        thumbStyles.frame,
        {
          width: width * scale,
          height: height * scale,
          borderRadius: 22 * scale + 6,
        },
        selected && thumbStyles.selected,
      ]}
    >
      <View
        style={{
          width,
          height,
          position: 'absolute',
          left: (width * scale - width) / 2,
          top: (height * scale - height) / 2,
          transform: [{ scale }],
        }}
      >
        <ShopTemplateView {...view} width={width} interactive={false} />
      </View>
    </View>
  );
}

const stepStyles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.screen,
    paddingBottom: space.sm,
  },
  bars: { flex: 1, flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
});
const thumbStyles = themed(() => StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: color.bg.surface,
    borderWidth: 1,
    borderColor: color.border.default,
  },
  selected: { borderWidth: 3, borderColor: color.bg.brand },
}));
