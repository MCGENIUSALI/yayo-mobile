import { router } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import type { MyLookState } from '@/store/serverLook';
import { Button } from './Button';
import { Alert } from './Feedback';
import { Content, Screen } from './Layout';
import { EmptyState } from './Seller';
import { TopAppBar } from './TopAppBar';

/** P1–P5 : tant que Premium n'est pas actif (ou pas encore lu), l'écran explique pourquoi. null = l'écran peut s'afficher. */
export function premiumGate(mine: MyLookState, title: string) {
  if (mine.status === 'ready' && mine.mine.active) return null;
  return (
    <Screen>
      <TopAppBar title={title} />
      <Content>
        {mine.status === 'error' ? <Alert tone="danger" title="Apparence non chargée" body={mine.message} /> : null}
        {mine.status === 'ready' ? (
          <EmptyState
            icon={Sparkles}
            title="Réservé aux boutiques Premium"
            body="Ton abonnement Premium n’est pas actif."
            action={<Button label="Découvrir Premium" onPress={() => router.replace('/vendeur/premium')} />}
          />
        ) : null}
      </Content>
    </Screen>
  );
}
