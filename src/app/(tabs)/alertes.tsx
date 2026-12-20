import { router, useIsFocused } from 'expo-router';
import { Ban, Bell, CircleX, PackageCheck, Scale, ShieldCheck, Store, TriangleAlert, Truck, Undo2, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { formatDayTime } from '@/domain/format';
import { buyerNotices, type NoticeKind } from '@/domain/notices';
import { useStore } from '@/store/AppStore';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { HeroIcon } from '@/ui/Feedback';
import { PressableScale } from '@/ui/Pressable';
import { GuestPrompt } from '@/ui/Guest';
import { Text } from '@/ui/Text';
import { LargeTitleBar } from '@/ui/TopAppBar';

const LOOK: Record<NoticeKind, { icon: LucideIcon; tint: string }> = themed(() => ({
  secured: { icon: ShieldCheck, tint: color.icon.success },
  payment_failed: { icon: CircleX, tint: color.icon.danger },
  ready: { icon: Store, tint: color.icon.accent },
  on_the_way: { icon: Truck, tint: color.icon.info },
  cancelled: { icon: Ban, tint: color.icon.secondary },
  dispute: { icon: TriangleAlert, tint: color.icon.danger },
  dispute_decided: { icon: Scale, tint: color.icon.info },
  refund: { icon: Undo2, tint: color.icon.success },
  delivered: { icon: PackageCheck, tint: color.icon.success },
}));

export default function AlertsTab() {
  const { state } = useStore();
  if (!state.auth.session)
    return (
      <View style={styles.screen}>
        <LargeTitleBar title="Alertes" />
        <GuestPrompt icon={Bell} title="Reste informé de tes commandes" body="Connecte-toi pour recevoir le suivi de tes paiements et de tes livraisons." />
      </View>
    );
  return <AlertsScreen />;
}

function AlertsScreen() {
  const { state, dispatch } = useStore();
  const accountId = state.auth.session?.accountId;
  const list = useMemo(() => buyerNotices(state, accountId), [state, accountId]);
  const focused = useIsFocused();
  const newest = list[0]?.at;
  // Opened, or on screen while a new alert arrives in real time: everything shown is read.
  useEffect(() => {
    if (focused && accountId) dispatch({ type: 'alerts/seen', accountId, at: newest && newest > new Date().toISOString() ? newest : new Date().toISOString() });
  }, [focused, accountId, newest, dispatch]);
  return (
    <View style={styles.screen}>
      <LargeTitleBar title="Alertes" />
      <FlatList
        data={list}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <HeroIcon icon={Bell} bg={color.bg.surfaceSunken} fg={color.icon.secondary} animate={false} />
            <Text variant="h4">Aucune alerte</Text>
            <Text variant="bodyM" color={color.text.secondary} align="center">
              Le suivi de tes commandes et de tes paiements s’affichera ici.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <PressableScale
            disabled={!item.orderId}
            scaleTo={pressScale.card}
            accessibilityRole={item.orderId ? 'link' : 'text'}
            onPress={() => item.orderId && router.push({ pathname: '/suivi/[id]', params: { id: item.orderId } })}
            style={styles.row}
          >
            <View style={styles.icon}>
              <NoticeIcon kind={item.kind} />
            </View>
            <View style={styles.flex}>
              <Text variant="labelM">{item.title}</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                {item.body}
              </Text>
              <Text variant="caption" color={color.text.tertiary}>
                {formatDayTime(item.at)}
              </Text>
            </View>
          </PressableScale>
        )}
      />
    </View>
  );
}

function NoticeIcon({ kind }: { kind: NoticeKind }) {
  const { icon: Icon, tint } = LOOK[kind];
  return <Icon size={20} color={tint} strokeWidth={2} />;
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg.canvas },
  list: { padding: space.screen, gap: space.md },
  row: { flexDirection: 'row', gap: space.md, backgroundColor: color.bg.surface, borderRadius: radius.lg, padding: space.lg },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.bg.surfaceSunken, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  empty: { alignItems: 'center', gap: space.md, paddingTop: space.screen * 2 },
}));
