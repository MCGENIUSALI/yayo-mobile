import type { BottomTabBarProps } from 'expo-router/tabs';
import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { duration } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { PressableScale } from './Pressable';
import { emitTabReselect } from './tabReselect';
import { Text } from './Text';

export type TabSpec = Record<string, { label: string; icon: LucideIcon }>;

function TabItem({ focused, label, Icon, badge, onPress }: { focused: boolean; label: string; Icon: LucideIcon; badge?: number; onPress: () => void }) {
  const reduced = useReducedMotion();
  const pill = useAnimatedStyle(() => ({
    backgroundColor: color.bg.accentSubtle,
    opacity: reduced ? (focused ? 1 : 0) : withTiming(focused ? 1 : 0, { duration: duration.fast }),
    transform: [{ scaleX: reduced ? 1 : withTiming(focused ? 1 : 0.6, { duration: duration.base }) }],
  }));
  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={badge ? `${label}, ${badge} non lue${badge > 1 ? 's' : ''}` : label}
      onPress={onPress}
      haptic="selection"
      scaleTo={0.94}
      style={styles.item}
    >
      <View style={styles.indicator}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.pill, pill]} />
        {/* Above the pill: on web the transformed pill would otherwise paint over the icon. */}
        <View style={styles.icon}>
          <Icon size={22} strokeWidth={2} color={focused ? color.icon.accent : color.icon.secondary} />
        </View>
        {/* Same counter as the seller's bell (V1). */}
        {badge ? (
          <View style={styles.badge}>
            <Text variant="caption" color={color.text.onAccent}>
              {badge > 9 ? '9+' : badge}
            </Text>
          </View>
        ) : null}
      </View>
      {/* US-36 : icônes seules, sans libellé ; le nom reste lu par le lecteur d'écran (accessibilityLabel). */}
    </PressableScale>
  );
}

/** Bottom Navigation (Figma 998:437), shared by the buyer, seller and courier apps. US-36 : sans libellés. */
export function BottomNavigation({ state, navigateToTab, tabs, badges }: BottomTabBarProps & { tabs: TabSpec; badges?: Record<string, number> }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {state.routes.map((route, index) => {
        const tab = tabs[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        return (
          <TabItem
            key={route.key}
            focused={focused}
            label={tab.label}
            Icon={tab.icon}
            badge={badges?.[route.name]}
            onPress={() => {
              if (!focused) navigateToTab(route.key);
              // US-39 : l'onglet déjà ouvert remonte et recharge (la maison recharge le fil).
              else emitTabReselect(route.name);
            }}
          />
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: space.sm,
    paddingHorizontal: space.sm,
    backgroundColor: color.bg.surface,
    borderTopWidth: 1,
    borderTopColor: color.border.subtle,
  },
  item: { flex: 1, minWidth: 0, height: 56, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  indicator: { width: 52, height: 30, alignItems: 'center', justifyContent: 'center' },
  icon: { zIndex: 1 },
  pill: { borderRadius: radius.full },
  badge: {
    position: 'absolute',
    zIndex: 2,
    top: -4,
    left: 28,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: color.bg.accent,
    borderWidth: 1.5,
    borderColor: color.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
