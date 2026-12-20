import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ChevronRight, Copy, Link2, MessageCircle, Share2, Wallet, X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Modal, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { productShareText, productShareUrl, shareGain } from '@/domain/affiliate';
import { shops } from '@/domain/catalog';
import { formatFC } from '@/domain/money';
import type { Product } from '@/domain/types';
import { isServerMode } from '@/lib/supabase';
import { useStore } from '@/store/AppStore';
import { activeSellerSpace } from '@/domain/state';
import { affiliationOpen, myRefCode } from '@/store/serverAffiliate';
import { useServerRules } from '@/store/serverRules';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from './Button';
import { useToast } from './Feedback';
import { haptic, PressableScale } from './Pressable';
import { Text } from './Text';

/**
 * « Partager et gagner » (maquettes p. 20 à 22) : l'affiliation se déclenche quand l'acheteur
 * partage un produit. La première fois, trois écrans expliquent comment on gagne ; ensuite le
 * partage s'ouvre directement, avec ce que le partage rapporte. Le lien est celui de la fiche
 * produit : WhatsApp affiche sa photo, son nom et son prix.
 */

const INTRO_SEEN = 'yayo.share-earn.intro-seen';
const WA_GREEN = '#25D366';

export interface ShareTarget {
  product: Product;
}

/** Qui gagne quoi en partageant ce produit. */
export function useShareGain(product: Product | undefined) {
  const { state } = useStore();
  const rules = useServerRules();
  const shop = product ? shops[product.shopId] : undefined;
  const mine = activeSellerSpace(state);
  // Réservé aux acheteurs : on ne gagne pas sur les produits de sa propre boutique.
  const own = !!product && mine?.status === 'verified' && mine.shopId === product.shopId;
  const open = isServerMode() && affiliationOpen(rules);
  const gain = product && open && !own ? shareGain(product.price, shop?.affiliateRate ?? null) : null;
  const rate = shop?.affiliateRate ?? null;
  const days = Number(rules?.affiliate_window_days ?? 7);
  return { gain, rate, days, signedIn: !!state.auth.session, shop };
}

export function ShareEarnDialog({ product, visible, onClose }: { product: Product | null; visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible && !!product} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {product ? <DialogBody key={product.id} product={product} onClose={onClose} /> : null}
    </Modal>
  );
}

function DialogBody({ product, onClose }: { product: Product; onClose: () => void }) {
  const toast = useToast();
  const { gain, rate, days, signedIn, shop } = useShareGain(product);
  const [step, setStep] = useState<number | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const earns = gain != null && gain > 0;

  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(INTRO_SEEN).then((seen) => {
      if (live) setStep(earns && signedIn && !seen ? 0 : 3);
    });
    if (earns && signedIn) void myRefCode().then((r) => live && r.ok && setCode(r.value));
    return () => {
      live = false;
    };
  }, [earns, signedIn]);

  const url = productShareUrl(product.id, earns && signedIn ? code : null);
  const text = productShareText({ name: product.name, price: formatFC(product.price), shop: shop?.name ?? 'YA YO' }, url);
  const done = () => {
    void AsyncStorage.setItem(INTRO_SEEN, '1');
  };
  const whatsapp = async () => {
    haptic('light');
    const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;
    await Linking.openURL(Platform.OS === 'web' ? wa : `whatsapp://send?text=${encodeURIComponent(text)}`).catch(() => Linking.openURL(wa).catch(() => undefined));
    onClose();
  };
  const others = async () => {
    await Share.share(Platform.OS === 'ios' ? { message: text.split('\n')[0], url } : { message: text }).catch(() => undefined);
    onClose();
  };
  const copy = async () => {
    await Clipboard.setStringAsync(url);
    haptic('success');
    toast('Lien copié : colle-le où tu veux.', 'success');
    onClose();
  };
  const gainLabel = earns ? `${formatFC(gain)}` : null;

  if (step === null) return <Backdrop onClose={onClose} />;

  const intro = [
    {
      title: 'Partage un produit, gagne de l’argent',
      body: 'Rien à activer : en partageant ce produit, ton lien personnel est créé tout seul.',
      art: <Art product={product} chip="Ton lien personnel" side={['whatsapp', 'link']} />,
    },
    {
      title: 'Quelqu’un achète avec ton lien',
      body: `Pendant ${days} jours après son clic, tu reçois ${rate ?? 5} % du prix des articles. C’est le vendeur qui paie, pas ton ami.`,
      art: <Art product={product} chip={gainLabel ? `+ ${gainLabel} pour toi` : 'Ton gain'} side={['coin', 'whatsapp']} />,
    },
    {
      title: 'Utilise ou retire tes gains',
      body: 'Après la livraison, tes gains paient tes achats sur YA YO, ou partent sur ton Mobile Money.',
      art: <Art product={product} chip="Mes gains" side={['coin', 'wallet']} />,
    },
  ];

  if (step < 3) {
    const s = intro[step]!;
    return (
      <Backdrop onClose={onClose}>
        <Card onClose={onClose} art={s.art}>
          <Text variant="h4">{s.title}</Text>
          <Text variant="bodyM" color={color.text.secondary}>
            {s.body}
          </Text>
          <LinkRow
            label="En savoir plus sur Mes gains"
            onPress={() => {
              onClose();
              router.push('/compte/gains');
            }}
          />
          <View style={styles.footer}>
            {step > 0 ? <Button label="Précédent" variant="outline" size="M" onPress={() => setStep(step - 1)} /> : <Button label="Plus tard" variant="outline" size="M" onPress={onClose} />}
            <Dots count={3} index={step} />
            <Button
              label={step < 2 ? 'Continuer' : 'Partager'}
              variant="accent"
              size="M"
              onPress={() => {
                if (step === 2) done();
                setStep(step + 1);
              }}
            />
          </View>
        </Card>
      </Backdrop>
    );
  }

  return (
    <Backdrop onClose={onClose}>
      <Card onClose={onClose} art={<Art product={product} chip={earns ? `Tu gagnes ${gainLabel}` : product.shortName || product.name} side={['whatsapp', 'link']} />}>
        <Text variant="h4">{earns ? (signedIn ? `Partage et gagne ${gainLabel}` : `Gagne ${gainLabel} en partageant`) : 'Partager ce produit'}</Text>
        <Text variant="bodyM" color={color.text.secondary}>
          {earns
            ? signedIn
              ? `Si quelqu’un achète avec ton lien dans les ${days} jours, tu reçois ${gainLabel} après sa livraison.`
              : `Connecte-toi : ton lien personnel te rapporte ${gainLabel} si quelqu’un achète ce produit.`
            : 'Le lien montre la photo, le prix et la boutique.'}
        </Text>
        {earns && !signedIn ? (
          <LinkRow
            label="Me connecter pour gagner"
            onPress={() => {
              onClose();
              router.push('/auth/connexion');
            }}
          />
        ) : null}
        <PressableScale onPress={() => void whatsapp()} accessibilityRole="button" accessibilityLabel="Partager sur WhatsApp" haptic="light" style={styles.wa}>
          <MessageCircle size={18} color="#FFFFFF" strokeWidth={2.2} />
          <Text variant="labelL" color="#FFFFFF">
            Partager sur WhatsApp
          </Text>
        </PressableScale>
        <View style={styles.two}>
          <View style={{ flex: 1 }}>
            <Button label="Autres applis" variant="outline" size="M" leadingIcon={Share2} fill onPress={() => void others()} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Copier le lien" variant="outline" size="M" leadingIcon={Copy} fill onPress={() => void copy()} />
          </View>
        </View>
      </Card>
    </Backdrop>
  );
}

function Backdrop({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fermer" />
      {children}
    </View>
  );
}

function Card({ art, children, onClose }: { art: ReactNode; children: ReactNode; onClose: () => void }) {
  return (
    <View style={styles.card}>
      <View style={styles.art}>
        {art}
        <PressableScale onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer" style={styles.close} hitSlop={8}>
          <X size={16} color={color.icon.primary} strokeWidth={2.2} />
        </PressableScale>
      </View>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="link" accessibilityLabel={label} haptic="selection" style={styles.linkRow}>
      <Link2 size={16} color={color.text.accent} strokeWidth={2} />
      <Text variant="labelM" color={color.text.accent} style={{ flex: 1 }}>
        {label}
      </Text>
      <ChevronRight size={16} color={color.text.accent} strokeWidth={2} />
    </PressableScale>
  );
}

function Dots({ count, index }: { count: number; index: number }) {
  return (
    <View style={styles.dots}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.dot, i === index ? styles.dotOn : null]} />
      ))}
    </View>
  );
}

type Side = 'whatsapp' | 'link' | 'coin' | 'wallet';

/** Illustration du haut : le produit au centre, en tuile flottante, entouré de petites tuiles. */
function Art({ product, chip, side }: { product: Product; chip: string; side: [Side, Side] }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFB547" />
            <Stop offset="0.55" stopColor="#FB7800" />
            <Stop offset="1" stopColor="#5BB8F5" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#g)" />
      </Svg>
      <View style={styles.tiles}>
        <SmallTile kind={side[0]} />
        <View style={styles.bigTile}>
          {product.image ? <Image source={product.image} style={styles.bigImg} contentFit="cover" /> : <View style={[styles.bigImg, { backgroundColor: product.tint }]} />}
        </View>
        <SmallTile kind={side[1]} />
      </View>
      <View style={styles.chip}>
        <Text variant="labelS" color="#FFFFFF" numberOfLines={1}>
          {chip}
        </Text>
      </View>
    </View>
  );
}

function SmallTile({ kind }: { kind: Side }) {
  const inner =
    kind === 'whatsapp' ? (
      <View style={[styles.round, { backgroundColor: WA_GREEN }]}>
        <MessageCircle size={20} color="#FFFFFF" strokeWidth={2.2} />
      </View>
    ) : kind === 'coin' ? (
      <View style={[styles.round, { backgroundColor: '#FB7800' }]}>
        <Text variant="labelS" color="#FFFFFF">
          FC
        </Text>
      </View>
    ) : kind === 'wallet' ? (
      <View style={[styles.round, { backgroundColor: '#0A0A0B' }]}>
        <Wallet size={18} color="#FFFFFF" strokeWidth={2} />
      </View>
    ) : (
      <View style={[styles.round, { backgroundColor: '#1F7AE0' }]}>
        <Link2 size={18} color="#FFFFFF" strokeWidth={2.2} />
      </View>
    );
  return <View style={styles.smallTile}>{inner}</View>;
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,10,11,0.55)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  card: { width: '100%', maxWidth: 400, borderRadius: 28, backgroundColor: color.bg.surface, overflow: 'hidden', padding: 8 },
  art: { height: 176, borderRadius: 22, overflow: 'hidden' },
  close: { position: 'absolute', top: 10, right: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  tiles: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 18 },
  smallTile: { width: 62, height: 62, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  bigTile: { width: 96, height: 96, borderRadius: 22, backgroundColor: '#FFFFFF', padding: 6, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  bigImg: { flex: 1, borderRadius: 16 },
  round: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { position: 'absolute', bottom: 14, alignSelf: 'center', backgroundColor: 'rgba(10,10,11,0.88)', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 5, maxWidth: '80%' },
  body: { paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.md, gap: space.md },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.bg.surfaceMuted, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border.subtle, paddingTop: space.md, marginTop: space.xs },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.border.default },
  dotOn: { backgroundColor: color.text.primary },
  wa: { height: 52, borderRadius: radius.full, backgroundColor: WA_GREEN, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  two: { flexDirection: 'row', gap: space.sm },
}));

/** Profil · « Mes gains » (maquette p. 20-21) : carte orange en pointillés avant la première vente, noire avec le montant ensuite. */
export function GainsCard({ available, sales, onPress }: { available: number | null; sales: number; onPress: () => void }) {
  const has = (available ?? 0) > 0 || sales > 0;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={has ? `Mes gains, ${formatFC(available ?? 0)} disponibles` : 'Mes gains, partage un produit, gagne sur chaque vente'} haptic="selection" style={[gainStyles.card, has ? gainStyles.dark : gainStyles.light]}>
      <View style={gainStyles.fc}>
        <Text variant="labelM" color="#FFFFFF">
          FC
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="labelL" color={has ? '#FFFFFF' : color.text.primary}>
          Mes gains
        </Text>
        <Text variant="bodyS" color={has ? 'rgba(255,255,255,0.75)' : color.text.secondary} numberOfLines={2}>
          {has ? `${sales} vente${sales > 1 ? 's' : ''} grâce à tes liens` : 'Partage un produit, gagne sur chaque vente'}
        </Text>
      </View>
      {has ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="labelL" color="#FFFFFF">
            {formatFC(available ?? 0)}
          </Text>
          <Text variant="caption" color="#FB7800">
            disponible
          </Text>
        </View>
      ) : (
        <ChevronRight size={18} color={color.icon.primary} strokeWidth={2} />
      )}
    </PressableScale>
  );
}

const gainStyles = themed(() => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  light: { backgroundColor: color.bg.earn, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.border.earn },
  dark: { backgroundColor: '#0A0A0B' },
  fc: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FB7800', alignItems: 'center', justifyContent: 'center' },
}));
