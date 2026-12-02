import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { premiumPrice, startPremiumTrial, useLookDraft, type LookDraft } from '@/store/serverLook';
import { useServerRules } from '@/store/serverRules';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { PressableScale, haptic } from '@/ui/Pressable';
import { TemplateThumb, draftToTemplateLook } from '@/ui/ShopLook';
import { Text } from '@/ui/Text';
import { useTemplateFonts } from '@/ui/templateFonts';
import { useLookShop } from '@/ui/useLookShop';

const BG = '#120A04';
const SHOW: {
  key: LookDraft['template'];
  left: number;
  top: number;
  scale: number;
  rotate: string;
}[] = [
  { key: 'lin', left: -0.06, top: 36, scale: 0.4, rotate: '-6deg' },
  { key: 'nuit', left: 0.58, top: 36, scale: 0.4, rotate: '6deg' },
  { key: 'papier', left: 0.25, top: 0, scale: 0.46, rotate: '0deg' },
];

/** P0 · Ta boutique, ton style (US-33b) : met en avant les templates Premium, avec la vraie boutique du vendeur. */
export default function PremiumHighlight() {
  useTemplateFonts();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const rules = useServerRules();
  const [mine, d] = useLookDraft();
  const { view, items, collections } = useLookShop(d);
  const [busy, setBusy] = useState(false);
  const [w, setW] = useState(360);
  const price = premiumPrice(rules);
  const active = mine.status === 'ready' && mine.mine.active;
  const trialUsed = mine.status === 'ready' && mine.mine.trialUsed === true;
  const base = draftToTemplateLook(d);

  const go = async () => {
    if (active) return router.replace('/vendeur/premium/style');
    if (trialUsed) return router.replace('/vendeur/premium/payer');
    setBusy(true);
    const r = await startPremiumTrial();
    setBusy(false);
    if (!r.ok) {
      haptic('warning');
      return toast(r.message, 'danger');
    }
    haptic('success');
    toast('Ton mois Premium offert commence.', 'success');
    router.replace('/vendeur/premium/style');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + space.md }]}>
      <StatusBar style="light" />
      <PressableScale accessibilityRole="button" accessibilityLabel="Fermer" onPress={() => router.back()} style={styles.close}>
        <X size={22} color="#FFFFFF" strokeWidth={2} />
      </PressableScale>
      <View style={styles.badge}>
        <Text variant="labelS" color="#FFFFFF">
          NOUVEAU · PREMIUM
        </Text>
      </View>
      <View style={styles.stage} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {SHOW.map((s) => (
          <View
            key={s.key}
            style={[
              styles.card,
              {
                left: s.left * w,
                top: s.top,
                transform: [{ rotate: s.rotate }],
              },
            ]}
          >
            <TemplateThumb
              scale={s.scale}
              height={760}
              shop={view}
              look={{
                ...base,
                template: s.key,
                palette: undefined,
                font: undefined,
                buttons: undefined,
              }}
              items={items}
              collections={collections}
            />
          </View>
        ))}
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{'Ta boutique,\nton style.'}</Text>
        <Text variant="bodyM" color="#D9CFC6">
          Des templates épurés, une couverture comme sur Facebook, tes couleurs, tes polices et tes rubriques. Les acheteurs voient une vraie vitrine de marque.
        </Text>
        <Button
          label={active ? 'Personnaliser ma boutique' : trialUsed ? 'S’abonner à Premium' : 'Essayer 1 mois offert'}
          fill
          haptic="medium"
          loading={busy}
          disabled={mine.status !== 'ready'}
          onPress={() => void go()}
        />
        {price.month ? (
          <Text variant="bodyS" color="#A99C90" align="center">
            {`${trialUsed || active ? '' : 'Puis '}${price.month} $ / mois${price.year ? ` ou ${price.year} $ / an` : ''} · Mobile Money`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG, paddingHorizontal: space.screen },
  close: {
    position: 'absolute',
    right: space.screen,
    top: 52,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  badge: {
    alignSelf: 'flex-start',
    marginTop: space.lg,
    backgroundColor: color.bg.brand,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  stage: { flex: 1, marginTop: space.lg, minHeight: 320 },
  card: {
    position: 'absolute',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  copy: { gap: space.md },
  title: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 42,
    lineHeight: 44,
    color: '#FFFFFF',
  },
});
