import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { TEMPLATES, fontOf, type TemplateKey } from '@/domain/shopTemplates';
import { pickTemplate, useLookDraft } from '@/store/serverLook';
import { color, radius, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Form';
import { BottomBar, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { PressableScale } from '@/ui/Pressable';
import { pressScale } from '@/theme/motion';
import { LookSteps, TemplateThumb, draftToTemplateLook } from '@/ui/ShopLook';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';
import { useTemplateFonts } from '@/ui/templateFonts';
import { useLookShop } from '@/ui/useLookShop';

const SCALE = 0.5;
const CARD_W = 390 * SCALE;
const GAP = space.lg;

/** P1 · Choisis ton style (US-33b) : carrousel des 5 templates, montrés avec les vrais produits de la boutique. */
export default function LookTemplates() {
  useTemplateFonts();
  const { width } = useWindowDimensions();
  const [mine, d, update] = useLookDraft();
  const { view, items, collections } = useLookShop(d);
  const start = Math.max(
    0,
    TEMPLATES.findIndex((t) => t.key === d.template),
  );
  const [index, setIndex] = useState(start);
  const scroller = useRef<ScrollViewInstance>(null);
  const gate = premiumGate(mine, 'Choisis ton style');
  if (gate) return gate;

  const side = (width - CARD_W) / 2;
  const t = TEMPLATES[index]!;
  const go = (i: number) => {
    setIndex(i);
    scroller.current?.scrollTo({ x: i * (CARD_W + GAP), animated: true });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (CARD_W + GAP));
    if (i !== index && i >= 0 && i < TEMPLATES.length) setIndex(i);
  };
  const base = draftToTemplateLook(d);
  const use = (k: TemplateKey) => {
    update(pickTemplate(d, k));
    router.push('/vendeur/premium/couverture');
  };

  return (
    <Screen>
      <TopAppBar title="Choisis ton style" />
      <LookSteps step={1} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl }} showsVerticalScrollIndicator={false}>
        <Text variant="bodyM" color={color.text.secondary} style={styles.intro}>
          Touche un template pour l’essayer sur ta boutique. Tu pourras tout changer ensuite.
        </Text>
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={CARD_W + GAP}
          decelerationRate="fast"
          contentOffset={{ x: start * (CARD_W + GAP), y: 0 }}
          contentContainerStyle={{
            paddingHorizontal: side,
            gap: GAP,
            paddingVertical: space.md,
          }}
          onMomentumScrollEnd={onScroll}
          onScrollEndDrag={onScroll}
        >
          {TEMPLATES.map((x, i) => (
            <PressableScale
              key={x.key}
              accessibilityRole="button"
              accessibilityLabel={`Template ${x.label}`}
              accessibilityState={{ selected: i === index }}
              onPress={() => go(i)}
              scaleTo={pressScale.card}
              style={{ opacity: i === index ? 1 : 0.5 }}
            >
              <TemplateThumb
                scale={SCALE}
                selected={i === index}
                shop={view}
                look={{
                  ...base,
                  template: x.key,
                  palette: undefined,
                  font: undefined,
                  buttons: undefined,
                }}
                items={items}
                collections={collections}
              />
            </PressableScale>
          ))}
        </ScrollView>
        <View style={styles.caption}>
          <Text
            align="center"
            style={{
              fontFamily: fontOf(t.font)!.title,
              fontSize: 26,
              color: color.text.primary,
            }}
          >
            {t.label}
          </Text>
          <Text variant="bodyS" align="center" color={color.text.secondary}>
            {t.pitch}
          </Text>
          <View style={styles.dots}>
            {TEMPLATES.map((x, i) => (
              <View key={x.key} style={[styles.dot, i === index && styles.dotOn]} />
            ))}
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {TEMPLATES.map((x, i) => (
            <Chip key={x.key} label={x.label} selected={i === index} onPress={() => go(i)} />
          ))}
        </ScrollView>
      </ScrollView>
      <BottomBar>
        <Button label={`Utiliser ${t.label}`} fill haptic="medium" onPress={() => use(t.key)} />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: space.screen, paddingTop: space.md },
  caption: {
    gap: space.xs,
    paddingHorizontal: space.screen,
    paddingTop: space.sm,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingTop: space.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: color.border.strong,
  },
  dotOn: { width: 22, backgroundColor: color.bg.brand },
  chips: {
    gap: space.sm,
    paddingHorizontal: space.screen,
    paddingTop: space.lg,
  },
});
