import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Eye, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { products, shops } from '@/domain/catalog';
import { accentHex, forgetMyLook, publishLook, useLookDraft } from '@/store/serverLook';
import { useSeller } from '@/store/useSeller';
import { color, radius, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Alert, useToast } from '@/ui/Feedback';
import { BottomBar, Card, Content, Screen } from '@/ui/Layout';
import { haptic } from '@/ui/Pressable';
import { ShopBanner } from '@/ui/ShopLook';
import { ProductImage } from '@/ui/Commerce';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** SV23 · Aperçu avant publication : rien n'est visible des acheteurs avant « Publier les changements ». */
export default function LookPreview() {
  const toast = useToast();
  const { shop } = useSeller();
  const [, d] = useLookDraft();
  const [busy, setBusy] = useState(false);
  const pub = shop ? shops[shop.shopId] : undefined;
  const name = pub?.name ?? shop?.profile.name ?? '';
  const logo = d.logo ?? (typeof pub?.avatar === 'string' ? pub.avatar : undefined);
  const featured = d.featured.filter((id) => products[id]);

  const publish = async () => {
    if (busy) return;
    setBusy(true);
    const r = await publishLook(d);
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      toast(r.message, 'danger');
      return;
    }
    forgetMyLook();
    haptic('success');
    toast('Ta boutique a sa nouvelle apparence.', 'success');
    router.dismissTo('/vendeur/boutique');
  };

  return (
    <Screen>
      <TopAppBar title="Aperçu" />
      <Content gap={space.lg}>
        <Alert tone="info" icon={Eye} title="Voici ce que verront les acheteurs" body="Rien n’est visible avant que tu publies." />
        <Card gap={space.md}>
          <ShopBanner uri={d.banner} />
          <View style={styles.row}>
            <View style={styles.logo}>
              {logo ? <Image source={logo} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text variant="labelL" color={color.text.accent}>{pub?.initials ?? name.slice(0, 2).toUpperCase()}</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="labelL" numberOfLines={1}>
                {name}
              </Text>
              {d.slogan.trim() ? (
                <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                  {d.slogan.trim()}
                </Text>
              ) : null}
            </View>
          </View>
          <Button label="Suivre la boutique" leadingIcon={Plus} size="M" fill style={{ backgroundColor: accentHex(d.accent) }} />
          {featured.length && !d.hidden.includes('featured') ? (
            <>
              <Text variant="labelM">Vedettes</Text>
              <View style={styles.featured}>
                {featured.map((id) => (
                  <View key={id} style={{ flex: 1 }}>
                    <ProductImage product={products[id]!} rounded={radius.md} style={{ width: '100%', aspectRatio: 1 }} />
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </Card>
        <Text variant="bodyS" color={color.text.secondary}>
          Tu peux revenir à l’apparence standard à tout moment depuis Ma boutique.
        </Text>
      </Content>
      <BottomBar>
        <Button label="Publier les changements" loading={busy} haptic="medium" fill onPress={publish} />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logo: { width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: color.bg.accentSubtle, alignItems: 'center', justifyContent: 'center' },
  featured: { flexDirection: 'row', gap: space.sm },
});
