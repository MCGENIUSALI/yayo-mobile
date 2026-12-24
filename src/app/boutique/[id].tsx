import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, Plus, Share2, ShieldCheck, Store, Truck } from 'lucide-react-native';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resolveTheme } from '@/domain/shopTemplates';
import { siteTheme, type SiteSettings } from '@/domain/minisite';
import { shopShareText, shopShareUrl } from '@/domain/affiliate';
import { parseRefCode, trackRef } from '@/store/serverAffiliate';
import { products, shops } from '@/domain/catalog';
import { statusAt } from '@/domain/content';
import { formatDay } from '@/domain/format';
import { isServerMode } from '@/lib/supabase';
import { filterShopTab, shopProducts, shopRating, shopTabs } from '@/domain/search';
import type { Shop } from '@/domain/types';
import { useStore } from '@/store/AppStore';
import { accentHex, loadShopLook, type ShopLook } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { ProductGrid, StarsS } from '@/ui/Catalog';
import { HeroIcon } from '@/ui/Feedback';
import { Screen } from '@/ui/Layout';
import { PressableScale } from '@/ui/Pressable';
import { ShopBanner } from '@/ui/ShopLook';
import { ShopTemplateView } from '@/ui/ShopTemplate';
import { MiniSiteView } from '@/ui/MiniSite';
import { QuickBuySheet } from '@/ui/QuickBuySheet';
import { useTemplateFonts } from '@/ui/templateFonts';
import { useFollow, ShopAvatar } from '@/ui/Social';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** B5 · Boutique vendeur: identity, trust signals, follow, catalogue by family. B5b when the shop is Premium (US-33). */
export default function ShopScreen() {
  const { id, ref } = useLocalSearchParams<{ id: string; ref?: string }>();
  // Arrivée par le lien d'un acheteur (« /boutique/ID?ref=CODE ») : le clic est gardé par la base.
  const refCode = typeof ref === 'string' ? parseRefCode(ref) : null;
  useEffect(() => {
    if (refCode && isServerMode()) void trackRef(refCode);
  }, [refCode]);
  // Re-renders when the server catalogue arrives (opened from a link before it was loaded).
  useStore();
  const shop = id ? shops[id] : undefined;
  if (!shop) return <MissingShop />;
  return <ShopPage key={shop.id} shop={shop} />;
}

function ShopPage({ shop }: { shop: Shop }) {
  const { width } = useWindowDimensions();
  const items = shopProducts(shop.id);
  const { state } = useStore();
  // Published collections of the shop (SV12), limited to products the buyer app can open.
  const collections = useMemo(
    () =>
      Object.values(state.content.collections)
        .filter((c) => c.shopId === shop.id && c.status === 'published')
        .sort((a, b) => a.position - b.position)
        .map((c) => ({ ...c, productIds: c.productIds.filter((pid) => !!products[pid]) }))
        .filter((c) => c.productIds.length > 0),
    [state.content.collections, shop.id],
  );
  const story = Object.values(state.content.items).find((i) => i.shopId === shop.id && i.kind === 'story' && statusAt(i, new Date().toISOString()) === 'published');
  // B5b : apparence Premium publiée (bannière, accent, slogan, vedettes, ordre des sections). null = page standard.
  const [look, setLook] = useState<ShopLook | null>(null);
  useEffect(() => {
    if (!isServerMode()) return;
    let live = true;
    void loadShopLook(shop.id).then((l) => {
      if (live) setLook(l);
    });
    return () => {
      live = false;
    };
  }, [shop.id]);
  const featured = look ? look.featured.filter((pid) => products[pid]) : [];
  const collectionTabs = collections.map((c) => ({ id: `col:${c.id}`, label: c.name, count: c.productIds.length }));
  const tabs = look
    ? [
        ...look.sections.flatMap((k) =>
          k === 'featured'
            ? featured.length
              ? [{ id: 'featured', label: 'Vedettes', count: featured.length }]
              : []
            : k === 'collections'
              ? collectionTabs
              : k === 'reviews' && look.reviews.length
                ? [{ id: 'reviews', label: 'Avis', count: look.reviews.length }]
                : [],
        ),
        { id: 'all', label: 'Tous', count: items.length },
      ]
    : [...shopTabs(items), ...collectionTabs];
  const [picked, setPicked] = useState<string | null>(null);
  const tab = picked && tabs.some((t) => t.id === picked) ? picked : (tabs[0]?.id ?? 'all');
  const setTab = setPicked;
  const accent = look ? accentHex(look.accent) : undefined;
  const { following, toggle } = useFollow(shop.id);
  const rating = shopRating(shop);
  const collection = tab.startsWith('col:') ? collections.find((c) => `col:${c.id}` === tab) : undefined;
  const visible =
    tab === 'featured'
      ? featured.map((pid) => products[pid]!)
      : collection
        ? items.filter((p) => collection.productIds.includes(p.id))
        : filterShopTab(items, tab);

  if (look?.site) {
    return <MiniSitePage shop={shop} look={look} site={look.site} items={items} collections={collections} following={following} onFollow={toggle} />;
  }

  if (look?.template) {
    return (
      <TemplatePage
        shop={shop}
        look={look}
        items={items}
        collections={collections}
        following={following}
        onFollow={toggle}
        onShare={() => Share.share({ message: shopShareText({ name: shop.name, slogan: shop.tagline ?? undefined }, shopShareUrl(shop.id)) }).catch(() => undefined)}
      />
    );
  }

  return (
    <Screen>
      <TopAppBar
        title={shop.name}
        action={{
          icon: Share2,
          label: 'Partager la boutique',
          onPress: () => Share.share({ message: shopShareText({ name: shop.name, slogan: shop.tagline ?? undefined }, shopShareUrl(shop.id)) }).catch(() => undefined),
        }}
        background={color.bg.canvas}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {look?.banner ? (
          <View style={styles.banner}>
            <ShopBanner uri={look.banner} />
          </View>
        ) : null}
        <View style={[styles.card, look?.banner ? { marginTop: space.lg } : null]}>
          <View style={styles.identity}>
            <ShopAvatar shop={shop} size={64} />
            <View style={styles.flex}>
              <Text variant="h3" numberOfLines={1} accessibilityRole="header">
                {shop.name}
              </Text>
              {rating.reviews ? (
                <View style={styles.ratingRow}>
                  <StarsS value={rating.value} />
                  <Text variant="bodyS" color={color.text.tertiary}>
                    ({rating.reviews} avis)
                  </Text>
                </View>
              ) : null}
              <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                {shop.tagline ?? shop.category ?? 'Boutique'} · {shop.area}
              </Text>
              {look?.slogan ? (
                <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                  {look.slogan}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.badges}>
            {shop.verified ? <Badge label="Vendeur vérifié" icon={ShieldCheck} tone="success" /> : <Badge label="Vérification en cours" icon={ShieldCheck} tone="neutral" />}
            <Badge label={`Livraison ${shop.deliveryLead}`} icon={Truck} tone="neutral" />
          </View>
          <Button
            label={following ? 'Abonné à la boutique' : 'Suivre la boutique'}
            leadingIcon={following ? Check : Plus}
            variant={following ? 'outline' : 'primary'}
            size="M"
            fill
            haptic={following ? 'selection' : 'success'}
            onPress={toggle}
            style={accent && !following ? { backgroundColor: accent } : undefined}
            accessibilityHint={following ? `Ne plus suivre ${shop.name}` : 'Ses vidéos apparaîtront dans l’onglet Abonnements'}
          />
        </View>

        {story ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Story de ${shop.name}${story.caption ? ` : ${story.caption}` : ''}`}
            onPress={() => (story.productIds[0] && products[story.productIds[0]] ? router.push({ pathname: '/produit/[id]', params: { id: story.productIds[0] } }) : undefined)}
            scaleTo={pressScale.card}
            style={styles.story}
          >
            <View style={styles.storyRing}>{story.media[0] ? <Image source={story.media[0]} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
            <View style={styles.flex}>
              <Text variant="labelL">Story · 24 h</Text>
              <Text variant="bodyS" color={color.text.secondary} numberOfLines={2}>
                {story.caption || 'Nouveauté de la boutique'}
              </Text>
            </View>
          </PressableScale>
        ) : null}

        <Text variant="bodyS" color={color.text.secondary} style={styles.note}>
          Une question ? Passe par le support YA YO : pas d’échange direct avec le vendeur.
        </Text>

        {items.length ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsBar} accessibilityRole="tablist">
              {tabs.map((t) => {
                const selected = t.id === tab;
                return (
                  <PressableScale
                    key={t.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${t.label}, ${t.count}`}
                    onPress={() => setTab(t.id)}
                    haptic="selection"
                    scaleTo={pressScale.icon}
                    style={[styles.chip, selected ? [styles.chipOn, accent ? { backgroundColor: accent } : null] : styles.chipOff]}
                  >
                    <Text variant="labelM" color={selected ? color.text.inverse : color.text.primary}>
                      {t.id === 'all' ? `${t.label} (${t.count})` : t.label}
                    </Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
            <View style={styles.gridWrap}>
              {tab === 'reviews' && look ? (
                <View style={{ gap: space.md }}>
                  {look.reviews.map((r, i) => (
                    <View key={i} style={styles.review}>
                      <View style={styles.ratingRow}>
                        <StarsS value={r.rating} />
                        <Text variant="bodyS" color={color.text.tertiary}>
                          {formatDay(r.at)}
                        </Text>
                      </View>
                      {r.comment ? <Text variant="bodyM">{r.comment}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : (
                <ProductGrid key={tab} items={visible} width={width} />
              )}
            </View>
          </>
        ) : (
          <View style={styles.emptyShop}>
            <Text variant="h4" align="center">
              Aucun produit pour le moment
            </Text>
            <Text variant="bodyM" color={color.text.secondary} align="center">
              Suis la boutique pour voir ses nouveautés dans ton fil.
            </Text>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

/** B5b avec un template Premium (US-33b). */
function TemplatePage({
  shop,
  look,
  items,
  collections,
  following,
  onFollow,
  onShare,
}: {
  shop: Shop;
  look: ShopLook;
  items: ReturnType<typeof shopProducts>;
  collections: { id: string; name: string; productIds: string[] }[];
  following: boolean;
  onFollow: () => void;
  onShare: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  useTemplateFonts();
  const th = resolveTheme(look);
  const rating = shopRating(shop);
  return (
    <Screen background={th.palette.bg}>
      <StatusBar style={th.dark ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }} showsVerticalScrollIndicator={false}>
        <ShopTemplateView
          shop={{ name: shop.name, initials: shop.initials, logo: shop.avatar, rating: rating.reviews ? rating.value : undefined, followers: look.followers }}
          look={look}
          items={items}
          collections={collections}
          width={width}
          following={following}
          onFollow={onFollow}
          onShare={onShare}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          topInset={insets.top}
          footer={
            <Text variant="bodyS" color={th.palette.mute} style={{ paddingTop: space.xl }}>
              Une question ? Passe par le support YA YO : pas d’échange direct avec le vendeur.
            </Text>
          }
        />
      </ScrollView>
    </Screen>
  );
}

/** B5c · Mini-site Premium (maquettes p. 29 à 40) : la boutique telle que le vendeur l'a réglée dans « Mon site ». */
function MiniSitePage({
  shop,
  look,
  site,
  items,
  collections,
  following,
  onFollow,
}: {
  shop: Shop;
  look: ShopLook;
  site: SiteSettings;
  items: ReturnType<typeof shopProducts>;
  collections: { id: string; name: string; productIds: string[] }[];
  following: boolean;
  onFollow: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { state } = useStore();
  useTemplateFonts();
  const t = siteTheme(site);
  const rating = shopRating(shop);
  const [adding, setAdding] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const videos = useMemo(
    () =>
      Object.values(state.content.items)
        .filter((i) => i.shopId === shop.id && i.kind === 'video' && statusAt(i, new Date().toISOString()) === 'published')
        .slice(0, 8)
        .map((i) => ({ id: i.id, poster: i.poster ?? i.media[0], caption: i.caption })),
    [state.content.items, shop.id],
  );
  const open = collections.find((c) => c.id === folder);
  // Un dossier ouvert : ses produits, sous son nom, dans la même mise en page.
  const shown: SiteSettings = open ? { ...site, blocks: [{ id: 'dossier', kind: 'produits', on: true, source: 'selection', heading: open.name, productIds: open.productIds }] } : site;
  const share = () =>
    Share.share({ message: `${site.shareTitle || `${site.name || shop.name} sur YA YO`}\n${look.slogan ? `${look.slogan}\n` : ''}${shopShareUrl(shop.id)}` }).catch(() => undefined);
  const chrome = t.bg.dark ? '#1F1F1F' : '#F2F2F2';
  return (
    <Screen background={t.bg.bg}>
      <StatusBar style={t.bg.dark ? 'light' : 'dark'} />
      <View style={[miniStyles.bar, { paddingTop: insets.top + space.xs }]}>
        <PressableScale
          onPress={() => (open ? setFolder(null) : router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Retour à l’accueil de la boutique' : 'Retour'}
          style={[miniStyles.round, { backgroundColor: chrome }]}
        >
          <ArrowLeft size={18} color={t.bg.ink} strokeWidth={2} />
        </PressableScale>
        <View style={{ flex: 1 }} />
        <PressableScale
          onPress={onFollow}
          accessibilityRole="button"
          accessibilityLabel={following ? 'Ne plus suivre' : 'Suivre la boutique'}
          style={[miniStyles.follow, { backgroundColor: following ? chrome : t.brand, borderRadius: t.pill }]}
        >
          <Text variant="labelS" color={following ? t.bg.ink : t.onBrand}>
            {following ? 'Abonné' : 'Suivre'}
          </Text>
        </PressableScale>
        <PressableScale onPress={share} accessibilityRole="button" accessibilityLabel="Partager la boutique" style={[miniStyles.round, { backgroundColor: chrome }]}>
          <Share2 size={18} color={t.bg.ink} strokeWidth={2} />
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }} showsVerticalScrollIndicator={false}>
        <MiniSiteView
          site={shown}
          shop={{ name: shop.name, initials: shop.initials, logo: shop.avatar, rating: rating.reviews ? rating.value : undefined, reviews: rating.reviews || undefined, slogan: look.slogan }}
          heroImage={look.banner}
          items={items}
          collections={collections}
          videos={videos}
          reviews={look.reviews}
          about={open ? undefined : { story: look.story?.text, hours: look.hours }}
          width={width}
          onProduct={(id) => router.push({ pathname: '/produit/[id]', params: { id } })}
          onAdd={setAdding}
          onCollection={setFolder}
          onHero={(target) => setFolder(target && target !== 'all' && collections.some((c) => c.id === target) ? target : null)}
          onVideo={(id) => router.push({ pathname: '/fil', params: { post: id } })}
        />
      </ScrollView>
      <QuickBuySheet productId={adding} onClose={() => setAdding(null)} />
    </Screen>
  );
}

const miniStyles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.xs },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  follow: { height: 38, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
});

function MissingShop() {
  return (
    <Screen>
      <TopAppBar title="Boutique" />
      <View style={styles.missing}>
        <HeroIcon icon={Store} bg={color.bg.surfaceSunken} fg={color.icon.secondary} animate={false} />
        <Text variant="h4" align="center">
          Boutique introuvable
        </Text>
        <Text variant="bodyM" color={color.text.secondary} align="center">
          Elle a peut-être fermé ou changé de nom.
        </Text>
        <Button label="Voir les produits" onPress={() => router.replace('/explorer')} />
      </View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  story: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.bg.surface, borderRadius: radius.lg, padding: space.md, marginHorizontal: space.screen, marginTop: space.md },
  storyRing: { width: 56, height: 56, borderRadius: 28, overflow: 'hidden', borderWidth: 2, borderColor: color.bg.accent, backgroundColor: color.bg.surfaceSunken },
  flex: { flex: 1, minWidth: 0, gap: space.xs },
  content: { paddingBottom: space.screen },
  banner: { marginHorizontal: space.screen, marginTop: space.xs },
  review: { backgroundColor: color.bg.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  card: {
    marginHorizontal: space.screen,
    marginTop: space.xs,
    backgroundColor: color.bg.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.lg,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  note: { paddingHorizontal: space.screen, paddingTop: space.lg },
  chipsBar: { flexGrow: 0, marginTop: space.lg },
  chips: { paddingHorizontal: space.screen, gap: space.sm },
  chip: { height: 40, paddingHorizontal: space.md, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: color.bg.brand },
  chipOff: { backgroundColor: color.bg.surface, borderWidth: 1, borderColor: color.border.default },
  gridWrap: { paddingHorizontal: space.screen, paddingTop: space.lg },
  emptyShop: { padding: space.screen, gap: space.sm },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.screen },
}));
