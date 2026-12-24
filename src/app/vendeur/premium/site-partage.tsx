import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LIMITS, shortUrl, siteUrl } from '@/domain/minisite';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { ProductImage } from '@/ui/Commerce';
import { TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic } from '@/ui/Pressable';
import { useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** Partage WhatsApp : le titre et l'image de l'aperçu quand on partage le lien du site. */
export default function SiteShare() {
  const e = useSiteEditor();
  const name = e.site.name || e.view.name;
  const [title, setTitle] = useState(e.site.shareTitle ?? `${name} sur YA YO`);
  const gate = premiumGate(e.mine, 'Partage WhatsApp');
  if (gate) return gate;
  return (
    <Screen>
      <TopAppBar title="Partage WhatsApp" />
      <Content gap={space.lg}>
        <Text variant="bodyS" color={color.text.secondary}>
          Voici ce que tes clients voient quand tu partages ton site dans une discussion.
        </Text>
        <View style={styles.bubble}>
          <View style={styles.card}>
            {e.d.banner ? (
              <Image source={e.d.banner} style={styles.img} contentFit="cover" />
            ) : e.items[0] ? (
              <ProductImage product={e.items[0]} rounded={0} style={styles.img} />
            ) : (
              <View style={[styles.img, { backgroundColor: color.bg.surfaceSunken }]} />
            )}
            <View style={{ padding: space.sm, gap: 2 }}>
              <Text variant="labelM" numberOfLines={1}>
                {title || name}
              </Text>
              <Text variant="caption" color={color.text.secondary} numberOfLines={2}>
                {e.d.slogan || 'Ma boutique sur YA YO'}
              </Text>
              <Text variant="caption" color={color.text.tertiary} numberOfLines={1}>
                {e.shop?.shopId ? shortUrl(siteUrl(e.shop.shopId)) : ''}
              </Text>
            </View>
          </View>
        </View>
        <TextField label="Titre de l’aperçu" value={title} maxLength={LIMITS.shareTitle} onChangeText={setTitle} />
        <Text variant="caption" color={color.text.tertiary}>
          L’image est celle de ta grande section. Tu la changes dans « Page d’accueil » → « Grande image ou vidéo ».
        </Text>
      </Content>
      <BottomBar>
        <Button
          label="Enregistrer"
          fill
          onPress={() => {
            e.setSite({ shareTitle: title.trim() || undefined });
            haptic('success');
            router.back();
          }}
        />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  bubble: {
    backgroundColor: color.bg.whatsappBubble,
    borderRadius: radius.lg,
    padding: space.sm,
    width: '78%',
    alignSelf: 'flex-end',
  },
  card: {
    backgroundColor: color.bg.surface,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  img: { width: '100%', aspectRatio: 4 / 5 },
}));
