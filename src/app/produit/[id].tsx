import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Gift, Share2, ShoppingCart } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getShop, products } from '@/domain/catalog';
import { formatFC } from '@/domain/money';
import { addToCartError } from '@/domain/state';
import { isServerMode } from '@/lib/supabase';
import { useStore } from '@/store/AppStore';
import { parseRefCode, trackRef } from '@/store/serverAffiliate';
import { useRequireAccount } from '@/store/useRequireAccount';
import { pressScale } from '@/theme/motion';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { EscrowBanner, PriceBlock, ProductImage, QuantityStepper, Rating, VendorHeader } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { PageIndicator } from '@/ui/Form';
import { BottomBar, Screen } from '@/ui/Layout';
import { haptic, PressableScale } from '@/ui/Pressable';
import { WishlistButton } from '@/ui/Catalog';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/TopAppBar';
import { ShareEarnDialog, useShareGain } from '@/ui/ShareEarn';

/** B4 · Fiche produit (+ E6 · Produit en rupture). */
export default function ProductScreen() {
  const { id, added, ref } = useLocalSearchParams<{ id: string; added?: string; ref?: string }>();
  const product = id ? products[id] : undefined;
  const insets = useSafeAreaInsets();
  const { state } = useStore();
  const toast = useToast();
  const requireAccount = useRequireAccount();
  // Affiliation acheteur : le partage ouvre « Partager et gagner » (lien personnel créé tout seul).
  const [sharing, setSharing] = useState(false);
  const { gain } = useShareGain(product);
  // Arrivée par le lien d'un ami (« /produit/ID?ref=CODE ») : le clic est gardé 7 jours par la base.
  const refCode = typeof ref === 'string' ? parseRefCode(ref) : null;
  useEffect(() => {
    if (refCode && id && isServerMode()) void trackRef(refCode, id);
  }, [refCode, id]);
  // Back from A9 sign-in: the product was just added (A9 « tu reprends exactement où tu en étais »).
  useEffect(() => {
    if (added) toast('Ajouté au panier', 'success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [picked, setColorName] = useState(product?.colors[0]?.name ?? '');
  // Server mode: the product can arrive after the screen opened; its first color is then preselected.
  const colorName = picked || product?.colors[0]?.name || '';
  const [qty, setQty] = useState(1);

  if (!product) {
    return (
      <Screen>
        <View style={[styles.missing, { paddingTop: insets.top + space.screen }]}>
          <Text variant="h4">Produit introuvable</Text>
          <Button label="Retour à l’accueil" onPress={() => router.replace('/')} />
        </View>
      </Screen>
    );
  }

  const shop = getShop(product.shopId);
  const out = product.stock <= 0;
  const discount = product.compareAt ? Math.round((1 - product.price / product.compareAt) * 100) : 0;

  const add = (then: 'stay' | 'cart') => {
    const error = addToCartError(state, product.id, colorName, qty);
    if (error) {
      haptic('warning');
      toast(error, 'danger');
      return;
    }
    const signedIn = !!state.auth.session;
    requireAccount({ kind: 'addToCart', productId: product.id, color: colorName, qty, then });
    if (!signedIn) return;
    haptic('success');
    if (then === 'stay') toast('Ajouté au panier', 'success');
  };

  return (
    <Screen background={color.bg.canvas}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.lg }}>
        <View style={{ paddingTop: insets.top, backgroundColor: product.tint }}>
          <View style={styles.gallery}>
            <ProductImage product={product} rounded={0} style={StyleSheet.absoluteFill} />
            <View style={styles.galleryTop}>
              <IconButton icon={ArrowLeft} label="Retour" onPress={() => router.back()} />
              <View style={styles.row}>
                <IconButton
                  icon={Share2}
                  label="Partager"
                  onPress={() => setSharing(true)}
                />
                <WishlistButton productId={product.id} name={product.shortName} size={44} tone="bar" />
              </View>
            </View>
            {discount > 0 ? (
              <View style={styles.discount}>
                <Badge label={`-${discount} %`} tone="accent" />
              </View>
            ) : null}
            <View style={styles.pager}>
              <PageIndicator count={3} index={0} />
            </View>
          </View>
        </View>

        <View style={styles.content}>
          <PressableScale
            accessibilityRole="link"
            accessibilityLabel={`Voir la boutique ${shop.name}`}
            onPress={() => router.push({ pathname: '/boutique/[id]', params: { id: shop.id } })}
            scaleTo={pressScale.card}
          >
            <VendorHeader shop={shop} showDelivery={false} />
          </PressableScale>
          <Text variant="h3">{product.name}</Text>
          <Rating value={product.rating} count={product.reviews} />
          <View style={styles.priceRow}>
            <PriceBlock amount={product.price} size="L" note="prix indicatif" />
            {product.compareAt ? (
              <Text variant="priceStrike" color={color.text.tertiary} style={styles.strike}>
                {formatFC(product.compareAt)}
              </Text>
            ) : null}
          </View>

          {out ? (
            <Alert tone="danger" title="Produit en rupture de stock" body="Le vendeur n’a plus ce produit. Reviens bientôt ou découvre sa boutique." />
          ) : (
            <View style={styles.options}>
              <View style={{ gap: space.sm }}>
                <Text variant="labelM">Couleur : {colorName}</Text>
                <View style={styles.row} accessibilityRole="radiogroup">
                  {product.colors.map((c) => {
                    const selected = c.name === colorName;
                    return (
                      <PressableScale
                        key={c.name}
                        accessibilityRole="radio"
                        accessibilityLabel={c.name}
                        accessibilityState={{ selected }}
                        haptic="selection"
                        scaleTo={pressScale.icon}
                        onPress={() => setColorName(c.name)}
                        style={[styles.swatchRing, { borderColor: selected ? color.border.focus : 'transparent' }]}
                      >
                        <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                      </PressableScale>
                    );
                  })}
                </View>
              </View>
              <View style={{ gap: space.sm, alignItems: 'flex-end' }}>
                <Text variant="labelM">Quantité · {product.stock} en stock</Text>
                <QuantityStepper value={qty} max={product.stock} onChange={setQty} size="M" label={product.shortName} />
              </View>
            </View>
          )}

          {gain ? (
            <PressableScale onPress={() => setSharing(true)} accessibilityRole="button" accessibilityLabel={`Partager et gagner ${formatFC(gain)}`} haptic="selection" scaleTo={pressScale.card} style={styles.earn}>
              <View style={styles.earnIcon}>
                <Gift size={18} color={color.text.inverse} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="labelM">Partage et gagne {formatFC(gain)}</Text>
                <Text variant="bodyS" color={color.text.secondary}>
                  Si quelqu’un l’achète avec ton lien, après la livraison.
                </Text>
              </View>
              <Share2 size={18} color={color.icon.primary} strokeWidth={2} />
            </PressableScale>
          ) : null}

          <EscrowBanner variant="compact" />

          <View style={{ gap: space.xs }}>
            <Text variant="labelL">Description</Text>
            <Text variant="bodyM" color={color.text.secondary}>
              {product.description}
            </Text>
          </View>
        </View>
      </ScrollView>

      <BottomBar direction="row">
        {out ? (
          <Button label="Produit indisponible" disabled fill style={{ flex: 1 }} />
        ) : (
          <>
            {/* Tighter side padding: both labels fit whole on a phone width. */}
            <Button label="Au panier" variant="outline" leadingIcon={ShoppingCart} onPress={() => add('stay')} haptic="none" style={{ paddingHorizontal: space.lg }} />
            <Button
              label="Acheter maintenant"
              onPress={() => add('cart')}
              haptic="none"
              style={{ flex: 1, paddingHorizontal: space.md }}
            />
          </>
        )}
      </BottomBar>
      <ShareEarnDialog product={sharing ? product : null} visible={sharing} onClose={() => setSharing(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  earn: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: '#FDBA74', backgroundColor: '#FFF7ED' },
  earnIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#FB7800', alignItems: 'center', justifyContent: 'center' },
  missing: { padding: space.screen, gap: space.lg },
  gallery: { height: 340, overflow: 'hidden' },
  galleryTop: {
    position: 'absolute',
    top: space.md,
    left: space.lg,
    right: space.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  discount: { position: 'absolute', left: space.lg, bottom: 16 },
  pager: { position: 'absolute', bottom: 24, left: 0, right: 0, alignItems: 'center' },
  content: { paddingHorizontal: space.screen, paddingTop: space.xl, gap: space.lg },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  strike: { textDecorationLine: 'line-through', marginBottom: space['2xs'] },
  options: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md },
  swatchRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 30, height: 30, borderRadius: 15 },
});
