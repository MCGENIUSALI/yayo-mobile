import { Check, type LucideIcon } from 'lucide-react-native';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { statusAt } from '@/domain/content';
import { blankSite, BRAND_COLORS, type SiteSettings } from '@/domain/minisite';
import { useStore } from '@/store/AppStore';
import { useLookDraft, type LookDraft } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { MiniSiteView, type MiniSiteVideo } from './MiniSite';
import { PressableScale } from './Pressable';
import { Text } from './Text';
import { useTemplateFonts } from './templateFonts';
import { useLookShop } from './useLookShop';

/** Brouillon de « Mon site », partagé par tous les écrans de l'éditeur. */
export function useSiteEditor() {
  useTemplateFonts();
  const [mine, d, update] = useLookDraft();
  // Retour sur un écran : il reprend le brouillon modifié par l'écran suivant.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => update({}), []));
  const shopData = useLookShop(d);
  const { state } = useStore();
  const shopId = shopData.shop?.shopId;
  const videos: MiniSiteVideo[] = useMemo(
    () =>
      Object.values(state.content.items)
        .filter((i) => i.shopId === shopId && i.kind === 'video' && statusAt(i, new Date().toISOString()) === 'published')
        .slice(0, 8)
        .map((i) => ({
          id: i.id,
          poster: i.poster ?? i.media[0],
          caption: i.caption,
        })),
    [state.content.items, shopId],
  );
  const site: SiteSettings = d.site ?? blankSite(shopData.view.name);
  const setSite = (patch: Partial<SiteSettings>) => update({ site: { ...site, ...patch } });
  const published = mine.status === 'ready' ? mine.mine.look : null;
  const dirty = !(mine.status === 'ready' && sameDraft(d, published));
  return { mine, d, update, site, setSite, videos, dirty, ...shopData };
}

function sameDraft(a: LookDraft, b: LookDraft | null): boolean {
  if (!b) return false;
  return (
    JSON.stringify(a.site ?? null) === JSON.stringify(b.site ?? null) &&
    a.slogan === b.slogan &&
    a.banner === b.banner &&
    (a.logo ?? null) === (b.logo ?? null) &&
    a.storyText === b.storyText &&
    a.hoursText === b.hoursText
  );
}

/** Aperçu en haut des écrans de l'éditeur : le haut du mini-site, mis à jour à chaque choix. */
export type SiteEditor = ReturnType<typeof useSiteEditor>;

export function SitePreview({ e, height = 190, highlight }: { e: SiteEditor; height?: number; highlight?: string }) {
  const { width } = useWindowDimensions();
  const w = width - space.screen * 2;
  return (
    <View style={[styles.preview, { height }]} pointerEvents="none">
      <MiniSiteView
        compact
        site={e.site}
        shop={{
          name: e.view.name,
          initials: e.view.initials,
          logo: e.d.logo ?? e.view.logo,
          rating: e.view.rating,
        }}
        heroImage={e.d.banner}
        items={e.items}
        collections={e.collections}
        videos={e.videos}
        width={w}
        highlight={highlight}
      />
    </View>
  );
}

export function ColorDots({ value, onChange, size = 30 }: { value: string; onChange: (k: SiteSettings['color']) => void; size?: number }) {
  return (
    <View style={styles.dots}>
      {BRAND_COLORS.map((c) => {
        const on = c.key === value;
        return (
          <PressableScale
            key={c.key}
            onPress={() => onChange(c.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={c.label}
            haptic="selection"
            scaleTo={pressScale.icon}
          >
            <View
              style={[
                styles.dotRing,
                {
                  width: size + 8,
                  height: size + 8,
                  borderRadius: (size + 8) / 2,
                  borderColor: on ? color.text.primary : 'transparent',
                },
              ]}
            >
              <View
                style={{
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  backgroundColor: c.hex,
                }}
              />
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Tuile de choix (« Aa Moderne », « ▦ Grille ») : bordure noire quand elle est choisie. */
export function OptionTile({
  label,
  sub,
  selected,
  onPress,
  children,
  width,
}: {
  label: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
  children?: ReactNode;
  width?: number | `${number}%`;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      haptic="selection"
      scaleTo={pressScale.card}
      style={{ width: width ?? '31%' }}
    >
      <View style={[styles.tile, selected ? styles.tileOn : null]}>
        {children}
        <Text variant="caption" color={selected ? color.text.primary : color.text.secondary} align="center" numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text variant="caption" color={color.text.tertiary} align="center" numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

export function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.groupHead}>
        <Text variant="labelM">{title}</Text>
        {note ? (
          <Text variant="caption" color={color.text.tertiary}>
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <View style={styles.tiles}>{children}</View>;
}

/** Étapes de « Partir de zéro » : 1 · 2 · 3. */
export function StepDots({ step, total = 3 }: { step: number; total?: number }) {
  return (
    <View style={styles.steps}>
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={[
            styles.step,
            {
              backgroundColor: i < step ? color.bg.brand : color.bg.surfaceSunken,
            },
          ]}
        >
          {i < step - 1 ? <Check size={10} color={color.text.inverse} strokeWidth={3} /> : null}
        </View>
      ))}
    </View>
  );
}

export function IconBox({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <View style={styles.iconBox}>
      <Icon size={18} color={color.icon.primary} strokeWidth={2} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  preview: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: color.border.subtle,
    backgroundColor: color.bg.surface,
  },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  dotRing: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    justifyContent: 'space-between',
  },
  tile: {
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.sm,
    gap: 2,
  },
  tileOn: { borderWidth: 2, borderColor: color.text.primary },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  steps: { flexDirection: 'row', gap: space.xs, justifyContent: 'center' },
  step: {
    width: 28,
    height: 6,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: color.bg.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
