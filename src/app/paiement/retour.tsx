import { Redirect, router } from 'expo-router';
import { Clock } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { useStore } from '@/store/AppStore';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { HeroIcon } from '@/ui/Feedback';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { Text } from '@/ui/Text';

/**
 * Adresse de retour donnée à Makuta (Redirect URL) : la page où revient le client après
 * une étape chez Makuta. Rien n'y est cru : le paiement en attente est relu par C4
 * (validation), qui interroge le serveur, lui-même relisant le statut chez Makuta.
 */
export default function PaymentReturn() {
  const { state } = useStore();
  const ck = state.activeCheckoutId ? state.checkouts[state.activeCheckoutId] : undefined;
  if (ck?.status === 'pending') return <Redirect href="/achat/validation" />;
  return (
    <Screen>
      <Content topInset top={56} gap={space.xl} style={styles.content}>
        <HeroIcon icon={Clock} bg={color.bg.infoSubtle} fg={color.icon.info} />
        <Text variant="h2" align="center" accessibilityRole="header">
          Retour sur YA YO
        </Text>
        <Text variant="bodyM" color={color.text.secondary} align="center">
          Ton paiement est vérifié par YA YO. Tu trouveras son statut dans le suivi de tes commandes.
        </Text>
      </Content>
      <BottomBar background={color.bg.canvas} bordered={false}>
        <Button label="Voir mes commandes" onPress={() => router.replace('/commandes')} fill />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({ content: { alignItems: 'center' } });
