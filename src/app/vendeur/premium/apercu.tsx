import { router } from 'expo-router';
import { Check, Hourglass, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { moderateText } from '@/domain/content';
import { FEATURED_MAX, forgetMyLook, publishLook, useLookDraft } from '@/store/serverLook';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { BottomBar, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic } from '@/ui/Pressable';
import { TemplateThumb, draftToTemplateLook } from '@/ui/ShopLook';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';
import { useTemplateFonts } from '@/ui/templateFonts';
import { useLookShop } from '@/ui/useLookShop';

const isLocal = (uri?: string) => !!uri && !/^https?:/.test(uri);

/** P5 · Aperçu acheteur (US-33b) : la vraie page avec le template, puis « Publier mon style ». Rien n'est visible avant. */
export default function LookPreview() {
  useTemplateFonts();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const [mine, d] = useLookDraft();
  const { view, items, collections } = useLookShop(d);
  const [busy, setBusy] = useState(false);
  const gate = premiumGate(mine, 'Aperçu acheteur');
  if (gate) return gate;

  const featured = d.featured.filter((id) => items.some((p) => p.id === id));
  const sloganOk = !d.slogan.trim() || moderateText(d.slogan).violations.length === 0;
  const images = [
    (isLocal(d.banner) && d.coverMode === 'photo') || d.pending?.banner ? 'Couverture' : null,
    isLocal(d.logo) || d.pending?.logo ? 'Photo de profil' : null,
    (isLocal(d.storyPhoto) || d.pending?.storyPhoto) && !d.hidden.includes('story') ? 'Photo de « Notre histoire »' : null,
  ].filter(Boolean);
  type CheckRow = { icon: LucideIcon; tone: string; text: string };
  const rows: (CheckRow | null)[] = [
    d.slogan.trim()
      ? sloganOk
        ? {
            icon: Check,
            tone: color.icon.success,
            text: 'Slogan sans numéro ni lien',
          }
        : {
            icon: TriangleAlert,
            tone: color.icon.danger,
            text: 'Retire le numéro ou le lien du slogan',
          }
      : null,
    {
      icon: Check,
      tone: color.icon.success,
      text: `${featured.length}/${FEATURED_MAX} vedette${featured.length > 1 ? 's' : ''} en ligne`,
    },
    images.length
      ? {
          icon: Hourglass,
          tone: color.icon.accent,
          text: `${images.join(', ')} : vérification YA YO avant d’être visible`,
        }
      : null,
  ];
  const checks = rows.filter((x): x is CheckRow => !!x);
  const scale = Math.min(0.72, (width - 2 * space.screen) / 390);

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
    toast(images.length ? 'Ton style est publié. Les nouvelles images seront visibles après vérification.' : 'Ton style est publié.', 'success');
    router.dismissTo('/vendeur/boutique');
  };

  return (
    <Screen background={color.bg.surfaceSunken}>
      <TopAppBar title="Aperçu acheteur" background={color.bg.surfaceSunken} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.phone}>
          <TemplateThumb scale={scale} height={900} shop={view} look={draftToTemplateLook(d)} items={items} collections={collections} />
        </View>
        <View style={{ gap: space.sm }}>
          {checks.map((c) => {
            const Icon = c.icon;
            return (
              <View key={c.text} style={styles.check}>
                <Icon size={16} color={c.tone} strokeWidth={2.5} />
                <Text variant="bodyM" style={{ flex: 1 }}>
                  {c.text}
                </Text>
              </View>
            );
          })}
        </View>
        <Text variant="bodyS" color={color.text.secondary}>
          Tu peux revenir à l’apparence standard à tout moment depuis Ma boutique.
        </Text>
      </ScrollView>
      <BottomBar>
        <View style={styles.actions}>
          <Button label="Publier mon style" loading={busy} haptic="medium" disabled={!sloganOk} onPress={publish} style={{ flex: 1 }} />
          <Button label="Modifier" variant="outline" onPress={() => router.dismissTo('/vendeur/premium/style')} />
        </View>
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.screen, gap: space.lg },
  phone: { alignItems: 'center' },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
});
