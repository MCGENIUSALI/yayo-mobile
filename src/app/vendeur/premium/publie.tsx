import { router } from 'expo-router';
import { Check, MessageCircle } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { formatDay } from '@/domain/format';
import { shortUrl, siteUrl } from '@/domain/minisite';
import { restoreSite, useLookDraft } from '@/store/serverLook';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { HeroIcon, useToast } from '@/ui/Feedback';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { haptic, PressableScale } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { useLookShop } from '@/ui/useLookShop';

/** 5 · Publié (maquette p. 39) : confirmation, retour possible à la version précédente, partage WhatsApp. */
export default function SitePublished() {
  const toast = useToast();
  const [mine, d] = useLookDraft();
  const { shop, view } = useLookShop(d);
  const [busy, setBusy] = useState(false);
  const url = shop?.shopId ? siteUrl(shop.shopId) : '';
  const at = mine.status === 'ready' ? mine.mine.sitePublishedAt : undefined;
  const hasPrev = mine.status === 'ready' && mine.mine.hasPreviousSite;
  const name = d.site?.name || view.name;
  const share = async () => {
    const text = `${d.site?.shareTitle || `${name} sur YA YO`}\n${d.slogan ? `${d.slogan}\n` : ''}${url}`;
    const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;
    await Linking.openURL(Platform.OS === 'web' ? wa : `whatsapp://send?text=${encodeURIComponent(text)}`).catch(() =>
      Linking.openURL(wa).catch(() => undefined),
    );
  };
  const restore = async () => {
    setBusy(true);
    const r = await restoreSite();
    setBusy(false);
    if (!r.ok) return toast(r.message, 'danger');
    haptic('success');
    toast('La version précédente est de nouveau en ligne.', 'success');
    router.replace('/vendeur/premium/site');
  };
  return (
    <Screen>
      <Content gap={space.lg} topInset style={{ justifyContent: 'center', flexGrow: 1 }}>
        <View style={{ alignItems: 'center', gap: space.md }}>
          <HeroIcon icon={Check} bg={color.bg.successSubtle} fg={color.icon.success} />
          <Text variant="h3" align="center">
            Ton site est à jour
          </Text>
          <Text variant="bodyM" color={color.text.secondary} align="center">
            Les clients voient la nouvelle version sur{' '}
            <Text variant="bodyM" style={{ fontFamily: 'Inter_600SemiBold' }}>
              {shortUrl(url)}
            </Text>{' '}
            et ton profil dans l’app a pris tes nouvelles couleurs.
          </Text>
        </View>
        <View style={styles.card}>
          <View style={styles.line}>
            <Text variant="bodyS" color={color.text.secondary}>
              Publié
            </Text>
            <Text variant="labelS">{at ? formatDay(at) : 'à l’instant'}</Text>
          </View>
          {hasPrev ? (
            <View style={styles.line}>
              <Text variant="bodyS" color={color.text.secondary}>
                Version précédente
              </Text>
              <PressableScale
                onPress={() => void restore()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Restaurer la version précédente"
                haptic="selection"
              >
                <Text variant="labelS" color={color.text.accent}>
                  {busy ? 'Restauration…' : 'Restaurer'}
                </Text>
              </PressableScale>
            </View>
          ) : null}
        </View>
      </Content>
      <BottomBar>
        <View style={{ gap: space.sm, width: '100%' }}>
          <PressableScale
            onPress={() => void share()}
            accessibilityRole="button"
            accessibilityLabel="Partager mon site sur WhatsApp"
            haptic="light"
            style={styles.wa}
          >
            <MessageCircle size={18} color="#FFFFFF" strokeWidth={2} />
            <Text variant="labelL" color="#FFFFFF">
              Partager mon site sur WhatsApp
            </Text>
          </PressableScale>
          <Button
            label="Voir mon site"
            variant="outline"
            fill
            onPress={() =>
              shop?.shopId
                ? router.replace({
                    pathname: '/boutique/[id]',
                    params: { id: shop.shopId },
                  })
                : router.back()
            }
          />
        </View>
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    backgroundColor: color.bg.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wa: {
    height: 52,
    borderRadius: radius.full,
    backgroundColor: '#25D366',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
}));
