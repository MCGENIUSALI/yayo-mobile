import { Tabs } from 'expo-router/tabs';
import { Bell, House, Package, ShoppingBag, User } from 'lucide-react-native';
import { useMemo } from 'react';
import { buyerNotices, unreadNotices } from '@/domain/notices';
import { useStore } from '@/store/AppStore';
import { color } from '@/theme/tokens';
import { BottomNavigation, type TabSpec } from '@/ui/BottomNav';

/** Buyer: Accueil, Produits (écran Explorer, route /explorer), Commandes, Alertes, Profil. */
const TABS: TabSpec = {
  index: { label: 'Accueil', icon: House },
  explorer: { label: 'Produits', icon: ShoppingBag },
  commandes: { label: 'Commandes', icon: Package },
  alertes: { label: 'Alertes', icon: Bell },
  profil: { label: 'Profil', icon: User },
};

/** D6: alerts received since the Alertes tab was last opened (kept live by the real-time reloads). */
function useUnreadAlerts(): number {
  const { state } = useStore();
  const accountId = state.auth.session?.accountId;
  const seenAt = accountId ? state.alertsSeen?.[accountId] : undefined;
  return useMemo(
    () => (accountId ? unreadNotices(buyerNotices(state, accountId), seenAt, new Date().toISOString()) : 0),
    // Only the journal, orders and checkouts move alerts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.events, state.orders, state.checkouts, accountId, seenAt],
  );
}

export default function TabsLayout() {
  const unread = useUnreadAlerts();
  const badges = useMemo(() => ({ alertes: unread }), [unread]);
  return (
    <Tabs
      tabBar={(props) => <BottomNavigation {...props} tabs={TABS} badges={badges} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg.canvas }, animation: 'shift' }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="explorer" />
      <Tabs.Screen name="commandes" />
      <Tabs.Screen name="alertes" />
      <Tabs.Screen name="profil" />
    </Tabs>
  );
}
