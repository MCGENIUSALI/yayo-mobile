import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Pencil, Sparkles } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { shops } from '@/domain/catalog';
import { SLOGAN_MAX, useLookDraft } from '@/store/serverLook';
import { useSeller } from '@/store/useSeller';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Alert, useToast } from '@/ui/Feedback';
import { Section, TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { EmptyState } from '@/ui/Seller';
import { AccentSwatches, ShopBanner } from '@/ui/ShopLook';
import { PICK_ERROR, pickPhoto } from '@/ui/pickPhoto';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** SV21 · Personnaliser l'apparence (US-33) : bannière, logo, une couleur YA YO, slogan. */
export default function LookAppearance() {
  const toast = useToast();
  const { shop } = useSeller();
  const [mine, d, update] = useLookDraft();
  const publicShop = shop ? shops[shop.shopId] : undefined;

  if (mine.status !== 'ready' || !mine.mine.active) {
    return (
      <Screen>
        <TopAppBar title="Apparence de la boutique" />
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

  const pick = async (field: 'banner' | 'logo') => {
    const r = await pickPhoto('library');
    if (r.ok) update({ [field]: r.uri });
    else if (PICK_ERROR[r.reason]) toast(PICK_ERROR[r.reason]!, 'danger');
  };
  const logo = d.logo ?? (typeof publicShop?.avatar === 'string' ? publicShop.avatar : undefined);
  const tooLong = d.slogan.length > SLOGAN_MAX;

  return (
    <Screen>
      <TopAppBar title="Apparence de la boutique" />
      <Content gap={space.xl}>
        <View style={{ gap: space.md }}>
          <View style={styles.row}>
            <Text variant="labelL" style={{ flex: 1 }}>
              Bannière
            </Text>
            <Button label="Changer" variant="ghost" size="S" leadingIcon={Pencil} onPress={() => pick('banner')} />
          </View>
          <ShopBanner uri={d.banner} height={112} onPress={() => pick('banner')} />
          <View style={styles.row}>
            <View style={styles.logo}>
              {logo ? (
                <Image source={logo} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Text variant="labelL" color={color.text.accent}>
                  {publicShop?.initials ?? shop?.profile.name.slice(0, 2).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="labelL">Logo</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                Carré, net, sans texte trop petit
              </Text>
            </View>
            <Button label="Changer" variant="outline" size="S" onPress={() => pick('logo')} />
          </View>
        </View>
        <Section title="Couleur d’accent">
          <AccentSwatches value={d.accent} onChange={(accent) => update({ accent })} />
          <Text variant="bodyS" color={color.text.secondary}>
            Elle colore tes boutons et tes onglets sur ta page. Le panier et le paiement gardent les couleurs YA YO.
          </Text>
        </Section>
        <View style={{ gap: space.xs }}>
          <TextField
            label="Slogan"
            value={d.slogan}
            onChangeText={(slogan) => update({ slogan })}
            placeholder="Le wax de Kinshasa, taillé pour toi"
            maxLength={SLOGAN_MAX}
            error={tooLong ? `${SLOGAN_MAX} caractères maximum.` : undefined}
          />
          <Text variant="bodyS" color={color.text.tertiary}>
            {SLOGAN_MAX} caractères maximum · vérifié par la modération
          </Text>
        </View>
      </Content>
      <BottomBar>
        <Button label="Voir l’aperçu" fill disabled={tooLong} onPress={() => router.push('/vendeur/premium/apercu')} />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logo: { width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: color.bg.accentSubtle, alignItems: 'center', justifyContent: 'center' },
});
