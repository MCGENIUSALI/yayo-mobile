import { router } from 'expo-router';
import { FolderOpen, Info, LayoutTemplate, Palette, Share2, Type, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BRAND_COLORS, CORNERS, LAYOUTS, TITLE_FONTS, blocksSummary, shortUrl, siteUrl } from '@/domain/minisite';
import { publishSite } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Alert, useToast } from '@/ui/Feedback';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic, PressableScale } from '@/ui/Pressable';
import { SitePreview, useSiteEditor } from '@/ui/SiteEditor';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/**
 * 1 · Mon site (maquette p. 39) : tout est réuni sur un écran. L'aperçu en haut, les réglages
 * dessous, et « Publier » en bas. Rien n'est en ligne avant.
 */
export default function MySite() {
  const toast = useToast();
  const e = useSiteEditor();
  const [busy, setBusy] = useState(false);
  const noSite = e.mine.status === 'ready' && !e.d.site;
  useEffect(() => {
    if (noSite) router.replace('/vendeur/premium/depart');
  }, [noSite]);
  const gate = premiumGate(e.mine, 'Mon site');
  if (gate) return gate;

  const s = e.site;
  const name = s.name || e.view.name;
  const style = [
    BRAND_COLORS.find((c) => c.key === s.color)?.label,
    TITLE_FONTS.find((f) => f.key === s.font)?.label,
    LAYOUTS.find((l) => l.key === s.layout)?.label,
  ].join(' · ');
  const pending = e.d.pending?.banner || e.d.pending?.logo;
  const publish = async () => {
    setBusy(true);
    const r = await publishSite(e.d);
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      return toast(r.message, 'danger');
    }
    haptic('success');
    router.push('/vendeur/premium/publie');
  };

  const rows: { icon: LucideIcon; title: string; sub: string; to: string }[] = [
    {
      icon: Type,
      title: 'Identité',
      sub: 'Logo, nom, phrase d’accroche',
      to: '/vendeur/premium/site-identite',
    },
    {
      icon: Palette,
      title: 'Couleur et style',
      sub: `${style} · ${CORNERS.find((c) => c.key === s.corners)?.label}`,
      to: '/vendeur/premium/site-style',
    },
    {
      icon: LayoutTemplate,
      title: 'Page d’accueil',
      sub: blocksSummary(s.blocks),
      to: '/vendeur/premium/site-accueil',
    },
    {
      icon: FolderOpen,
      title: 'Collections et menu',
      sub: e.collections.length
        ? e.collections
            .map((c) => c.name)
            .slice(0, 3)
            .join(', ')
        : 'Range tes produits en dossiers',
      to: '/vendeur/collections',
    },
    {
      icon: Info,
      title: 'À propos',
      sub: 'Histoire, retrait, horaires',
      to: '/vendeur/premium/site-apropos',
    },
    {
      icon: Share2,
      title: 'Partage WhatsApp',
      sub: 'Titre et image de l’aperçu',
      to: '/vendeur/premium/site-partage',
    },
  ];

  return (
    <Screen>
      <TopAppBar title="Mon site" />
      <Content gap={space.lg}>
        <View style={styles.status}>
          <Badge label={e.dirty ? 'Brouillon' : 'Publié'} tone={e.dirty ? 'accent' : 'success'} />
          <PressableScale onPress={() => router.push('/vendeur/premium/depart')} accessibilityLabel="Changer de modèle" haptic="selection">
            <Text variant="labelS" color={color.text.accent}>
              Changer de modèle
            </Text>
          </PressableScale>
        </View>
        <SitePreview e={e} />
        <View style={styles.host}>
          <Text variant="bodyS" color={color.text.secondary} numberOfLines={1} style={{ flex: 1 }}>
            {e.shop?.shopId ? shortUrl(siteUrl(e.shop.shopId)) : name}
          </Text>
          <PressableScale onPress={() => router.push('/vendeur/premium/site-apercu')} accessibilityLabel="Aperçu plein écran" haptic="selection">
            <Text variant="labelS" color={color.text.accent}>
              Aperçu plein écran
            </Text>
          </PressableScale>
        </View>
        {pending ? (
          <Alert tone="info" title="Images en vérification" body="YA YO vérifie tes nouvelles images. Les clients voient les anciennes en attendant." />
        ) : null}
        <View style={styles.list}>
          {rows.map((r, i) => (
            <PressableScale
              key={r.title}
              onPress={() => router.push(r.to as never)}
              accessibilityRole="button"
              accessibilityLabel={`${r.title}, ${r.sub}`}
              haptic="selection"
              scaleTo={pressScale.card}
            >
              <View style={[styles.row, i ? styles.rowLine : null]}>
                <View style={styles.rowIcon}>
                  <r.icon size={18} color={color.icon.primary} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="labelM">{r.title}</Text>
                  <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                    {r.sub}
                  </Text>
                </View>
                <Text variant="labelM" color={color.text.tertiary}>
                  ›
                </Text>
              </View>
            </PressableScale>
          ))}
        </View>
      </Content>
      <BottomBar>
        <Button label="Publier les changements" fill loading={busy} onPress={() => void publish()} />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  host: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -space.sm,
  },
  list: {
    backgroundColor: color.bg.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  rowLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border.subtle,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: color.bg.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
