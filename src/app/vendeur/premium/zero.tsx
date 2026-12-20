import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ImagePlus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { blankSite, LAYOUTS, LIMITS, type BrandColorKey, type LayoutKey } from '@/domain/minisite';
import { SLOGAN_MAX } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Radio, TextField } from '@/ui/Form';
import { BottomBar, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic, PressableScale } from '@/ui/Pressable';
import { PICK_ERROR, pickPhoto } from '@/ui/pickPhoto';
import { ColorDots, SitePreview, StepDots, useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const TITLES = ['Ton nom et ton logo', 'Ta couleur', 'Ta mise en page'];

/** « Partir de zéro » : 3 étapes, un seul choix par écran. Le reste prend les réglages les plus sobres. */
export default function SiteFromScratch() {
  const toast = useToast();
  const e = useSiteEditor();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(e.d.site?.name ?? e.view.name);
  const [slogan, setSlogan] = useState(e.d.slogan);
  const [logo, setLogo] = useState(e.d.logo);
  const [brand, setBrand] = useState<BrandColorKey>('noir');
  const [layout, setLayout] = useState<LayoutKey>('vitrine');
  const gate = premiumGate(e.mine, 'Partir de zéro');
  if (gate) return gate;

  const site = {
    ...blankSite(name),
    name: name.trim() || undefined,
    color: brand,
    layout,
  };
  const preview = { ...e, site, d: { ...e.d, logo, slogan } };
  const pick = async () => {
    const r = await pickPhoto('library');
    if (!r.ok) {
      if (PICK_ERROR[r.reason]) toast(PICK_ERROR[r.reason]!, 'danger');
      return;
    }
    setLogo(r.uri);
  };
  const next = () => {
    if (step === 1 && !name.trim()) return toast('Donne un nom à ton site.', 'danger');
    if (step < 3) return setStep(step + 1);
    haptic('success');
    e.update({ site, slogan: slogan.trim(), logo });
    router.replace('/vendeur/premium/site');
  };

  return (
    <Screen>
      <TopAppBar title="Partir de zéro" onBack={step > 1 ? () => setStep(step - 1) : undefined} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <StepDots step={step} />
        <View style={{ gap: 2 }}>
          <Text variant="caption" color={color.text.tertiary}>
            Étape {step} sur 3
          </Text>
          <Text variant="h3">{TITLES[step - 1]}</Text>
        </View>

        {step === 1 ? (
          <>
            <PressableScale
              onPress={() => void pick()}
              accessibilityRole="button"
              accessibilityLabel="Choisir un logo"
              haptic="selection"
              scaleTo={pressScale.card}
            >
              <View style={styles.logoRow}>
                <View style={styles.logo}>
                  {logo ? (
                    <Image source={logo} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <ImagePlus size={22} color={color.icon.secondary} strokeWidth={2} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="labelM">Logo</Text>
                  <Text variant="caption" color={color.text.secondary}>
                    Facultatif · PNG carré, fond transparent. Sinon, tes initiales.
                  </Text>
                </View>
              </View>
            </PressableScale>
            <TextField label="Nom affiché" value={name} maxLength={LIMITS.name} onChangeText={setName} placeholder="JBL Store Kin" />
            <TextField
              label="Phrase d’accroche (facultatif)"
              value={slogan}
              maxLength={SLOGAN_MAX}
              onChangeText={setSlogan}
              placeholder="Le vrai son JBL, à Kinshasa depuis 2019"
            />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <ColorDots value={brand} onChange={setBrand} size={40} />
            <Text variant="bodyS" color={color.text.secondary}>
              Une seule couleur : boutons, bandeau, prix barrés. Le reste reste noir et blanc, pour rester lisible.
            </Text>
            <SitePreview e={preview} height={200} />
          </>
        ) : null}

        {step === 3 ? (
          <>
            {LAYOUTS.map((l) => (
              <PressableScale
                key={l.key}
                onPress={() => setLayout(l.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: layout === l.key }}
                accessibilityLabel={`${l.label}. ${l.pitch}`}
                haptic="selection"
                scaleTo={pressScale.card}
              >
                <View style={[styles.option, layout === l.key ? styles.optionOn : null]}>
                  <Radio checked={layout === l.key} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="labelM">
                      {l.label}
                      {l.tag ? <Text variant="caption" color={color.text.accent}>{`  ${l.tag}`}</Text> : null}
                    </Text>
                    <Text variant="caption" color={color.text.secondary}>
                      {l.pitch}
                    </Text>
                  </View>
                </View>
              </PressableScale>
            ))}
            <SitePreview e={preview} height={220} />
          </>
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button label={step < 3 ? 'Continuer' : 'Voir mon site'} fill onPress={next} />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  body: {
    paddingHorizontal: space.screen,
    paddingBottom: space.screen,
    gap: space.lg,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
  },
  logo: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: color.bg.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
    borderWidth: 1,
    borderColor: color.border.subtle,
  },
  optionOn: { borderWidth: 2, borderColor: color.text.primary },
}));
