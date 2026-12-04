import { Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { formatLocalMsisdn } from '@/domain/paymentProvider';
import { addSaved, MAX_SAVED, removeSaved, useSavedNumbers } from '@/store/savedWallet';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { TextField } from '@/ui/Form';
import { Content, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { EmptyState, MenuGroup, MenuRow } from '@/ui/Seller';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** Moyens de paiement : numéros Mobile Money gardés sur cet appareil, le premier est proposé à la commande. */
export default function PaymentMethods() {
  const toast = useToast();
  const { list, reload } = useSavedNumbers();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();

  const add = async () => {
    const err = await addSaved(value);
    if (err) {
      setError(err);
      haptic('warning');
      return;
    }
    setValue('');
    setError(undefined);
    haptic('success');
    reload();
    toast('Numéro enregistré.', 'success');
  };

  return (
    <Screen>
      <TopAppBar title="Moyens de paiement" />
      <Content gap={space.lg}>
        {list.length === 0 ? (
          <EmptyState icon={Smartphone} title="Aucun numéro enregistré" body="Ajoute ton numéro Mobile Money : il sera proposé à chaque commande." />
        ) : (
          <MenuGroup title="Mobile Money">
            {list.map((n, i) => (
              <MenuRow
                key={n.digits}
                icon={Smartphone}
                title={`${n.operator} · ${formatLocalMsisdn(n.digits)}`}
                subtitle={i === 0 ? 'Proposé à la commande' : undefined}
                onPress={() => {
                  void removeSaved(n.digits).then(reload);
                  toast('Numéro retiré.');
                }}
                value="Retirer"
              />
            ))}
          </MenuGroup>
        )}
        {list.length < MAX_SAVED ? (
          <>
            <TextField
              label="Ajouter un numéro"
              prefix="phone-cd"
              keyboardType="phone-pad"
              placeholder="81 234 5678"
              value={value}
              maxLength={11}
              error={error}
              onChangeText={(v) => {
                setValue(formatLocalMsisdn(v));
                setError(undefined);
              }}
            />
            <Button label="Enregistrer" haptic="medium" onPress={() => void add()} disabled={value.replace(/\D/g, '').length !== 9} fill />
          </>
        ) : (
          <Text variant="bodyS" color={color.text.secondary} style={styles.note}>
            Tu peux garder {MAX_SAVED} numéros. Touche-en un pour le retirer.
          </Text>
        )}
        <Text variant="bodyS" color={color.text.secondary}>
          Les numéros restent sur ton téléphone. Tu peux toujours en saisir un autre au moment de payer.
        </Text>
      </Content>
    </Screen>
  );
}

const styles = StyleSheet.create({ note: { textAlign: 'center' } });
