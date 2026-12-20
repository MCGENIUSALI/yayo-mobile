import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LIMITS } from '@/domain/minisite';
import { SLOGAN_MAX } from '@/store/serverLook';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic } from '@/ui/Pressable';
import { PICK_ERROR, pickPhoto } from '@/ui/pickPhoto';
import { SitePreview, useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** Identité : logo, nom affiché, phrase d'accroche (maquette p. 45). */
export default function SiteIdentity() {
  const toast = useToast();
  const e = useSiteEditor();
  const [name, setName] = useState(e.site.name ?? e.view.name);
  const [slogan, setSlogan] = useState(e.d.slogan);
  const [logo, setLogo] = useState(e.d.logo ?? e.view.logo);
  const gate = premiumGate(e.mine, 'Identité');
  if (gate) return gate;
  const pick = async () => {
    const r = await pickPhoto('library');
    if (!r.ok) {
      if (PICK_ERROR[r.reason]) toast(PICK_ERROR[r.reason]!, 'danger');
      return;
    }
    setLogo(r.uri);
  };
  const save = () => {
    if (!name.trim()) return toast('Le nom affiché ne peut pas être vide.', 'danger');
    e.update({
      site: { ...e.site, name: name.trim() },
      slogan: slogan.trim(),
      ...(logo !== (e.d.logo ?? e.view.logo) && typeof logo === 'string' ? { logo } : {}),
    });
    haptic('success');
    router.back();
  };
  return (
    <Screen>
      <TopAppBar title="Identité" />
      <Content gap={space.lg}>
        <SitePreview
          e={{
            ...e,
            site: { ...e.site, name },
            d: { ...e.d, logo: typeof logo === 'string' ? logo : e.d.logo },
          }}
          height={150}
        />
        <View style={styles.logoRow}>
          <View style={styles.logo}>
            {logo ? <Image source={logo} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text variant="labelM">{e.view.initials}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="labelM">Logo</Text>
            <Text variant="caption" color={color.text.secondary}>
              PNG carré, fond transparent
            </Text>
          </View>
          <Button label="Changer" size="S" variant="outline" onPress={() => void pick()} />
        </View>
        <TextField label="Nom affiché" value={name} maxLength={LIMITS.name} onChangeText={setName} />
        <TextField
          label="Phrase d’accroche"
          value={slogan}
          maxLength={SLOGAN_MAX}
          onChangeText={setSlogan}
          placeholder="Le vrai son JBL, à Kinshasa depuis 2019"
        />
        <Text variant="caption" color={color.text.tertiary}>
          Pas de numéro de téléphone, de lien ni de WhatsApp : les échanges passent par YA YO.
        </Text>
      </Content>
      <BottomBar>
        <Button label="Enregistrer" fill onPress={save} />
      </BottomBar>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: color.bg.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
}));
