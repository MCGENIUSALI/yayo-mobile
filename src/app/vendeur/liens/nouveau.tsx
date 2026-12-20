import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Copy, MessageCircle, Package, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatFC } from '@/domain/money';
import { linkUrl } from '@/domain/payLinks';
import { createLink } from '@/store/serverPayLinks';
import { useSeller } from '@/store/useSeller';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { QuantityStepper } from '@/ui/Commerce';
import { Alert, HeroIcon, useToast } from '@/ui/Feedback';
import { Section, TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { haptic, PressableScale } from '@/ui/Pressable';
import { EmptyState } from '@/ui/Seller';
import { shareLink } from '@/ui/shareLink';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/**
 * Créer un lien de paiement : un produit en ligne, une quantité, le prénom du
 * client (facultatif, jamais un numéro), puis partage sur WhatsApp. Le prix
 * reste celui du produit : la base le relit au paiement.
 */
export default function NewPayLink() {
  const { product: preselected } = useLocalSearchParams<{ product?: string }>();
  const { shop } = useSeller();
  const toast = useToast();
  const online = (shop?.products ?? []).filter((p) => p.status === 'online' && p.stock > 0);
  const [productId, setProductId] = useState<string | undefined>(online.find((p) => p.id === preselected)?.id ?? (online.length === 1 ? online[0]?.id : undefined));
  const [qty, setQty] = useState(1);
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const product = online.find((p) => p.id === productId);

  if (!shop || shop.status !== 'verified') {
    return (
      <Screen>
        <TopAppBar title="Nouveau lien" />
        <Content>
          <EmptyState icon={Package} title="Boutique pas encore validée" body="Tu pourras créer des liens de paiement dès que YA YO aura validé ta boutique." />
        </Content>
      </Screen>
    );
  }

  const create = async () => {
    if (busy || !product) return;
    setBusy(true);
    const r = await createLink({ productId: product.id, qty, recipient });
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      toast(r.message, 'danger');
      return;
    }
    haptic('success');
    setCode(r.value);
  };

  if (code && product) {
    const l = { code, productName: product.name, price: product.price, qty, recipient: recipient.trim() || undefined };
    const share = async (via: 'whatsapp' | 'system' | 'copy') => {
      const r = await shareLink(l, via).catch(() => null);
      if (r === 'copied') toast('Lien copié.', 'success');
    };
    return (
      <Screen>
        <TopAppBar title="Lien prêt" onBack={() => router.dismissTo('/vendeur/liens')} />
        <Content gap={space.lg}>
          <HeroIcon icon={Check} bg={color.bg.successSubtle} fg={color.icon.success} />
          <Text variant="h3" align="center">
            Ton lien est prêt
          </Text>
          <Text variant="bodyM" color={color.text.secondary} align="center">
            {l.qty > 1 ? `${l.qty} × ${l.productName}` : l.productName} · {formatFC(l.price * l.qty)} + livraison
          </Text>
          <View style={styles.url}>
            <Text variant="labelM" numberOfLines={1} style={{ flex: 1 }}>
              {linkUrl(code)}
            </Text>
          </View>
          <Alert tone="info" title="Valable 24 h" body="Tu peux le prolonger depuis Mes liens de paiement. Le client paie YA YO ; tu es payé après la livraison." />
        </Content>
        <BottomBar>
          <Button label="Partager sur WhatsApp" leadingIcon={MessageCircle} haptic="medium" onPress={() => share('whatsapp')} fill />
          <View style={styles.two}>
            <View style={{ flex: 1 }}>
              <Button label="Autre appli" variant="outline" leadingIcon={Share2} onPress={() => share('system')} fill />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Copier" variant="outline" leadingIcon={Copy} onPress={() => share('copy')} fill />
            </View>
          </View>
        </BottomBar>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopAppBar title="Nouveau lien de paiement" />
      <Content gap={space.xl}>
        <Section title="Produit">
          {online.length === 0 ? <Alert tone="info" title="Aucun produit en ligne" body="Mets un produit en ligne, avec du stock, pour créer un lien." /> : null}
          <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
            {online.map((p) => (
              <PressableScale
                key={p.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: p.id === productId }}
                onPress={() => setProductId(p.id)}
                style={[styles.product, p.id === productId ? styles.selected : null]}
              >
                <View style={styles.thumb}>{p.photos[0] ? <Image source={p.photos[0]} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text variant="labelM" numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text variant="bodyS" color={color.text.secondary}>
                    {formatFC(p.price)} · {p.stock} en stock
                  </Text>
                </View>
              </PressableScale>
            ))}
          </View>
        </Section>
        {product ? (
          <Section title="Quantité">
            <QuantityStepper value={qty} max={Math.min(20, product.stock)} onChange={setQty} size="M" label="Quantité" />
          </Section>
        ) : null}
        <TextField
          label="Pour qui ? (facultatif)"
          placeholder="Prénom du client, ex. Patrick"
          value={recipient}
          maxLength={40}
          muted
          onChangeText={setRecipient}
        />
        <Text variant="bodyS" color={color.text.secondary}>
          Seulement un prénom : les numéros et les liens sont refusés. Le client choisit sa couleur sur la page.
        </Text>
      </Content>
      <BottomBar>
        <Button label="Créer le lien" disabled={!product} loading={busy} haptic="medium" onPress={create} fill />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  product: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: color.bg.surface, borderWidth: 1, borderColor: color.border.default },
  selected: { borderColor: color.border.focus, borderWidth: 2 },
  thumb: { width: 48, height: 48, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: color.bg.surfaceSunken },
  url: { flexDirection: 'row', alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: color.bg.surfaceSunken },
  two: { flexDirection: 'row', gap: space.md },
}));
