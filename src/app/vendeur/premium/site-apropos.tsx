import { router } from 'expo-router';
import { useState } from 'react';
import { HOURS_MAX, STORY_MAX } from '@/store/serverLook';
import { color, space } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic } from '@/ui/Pressable';
import { useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

/** À propos : l'histoire de la boutique, le point de retrait et les horaires (maquette p. 43). */
export default function SiteAbout() {
  const e = useSiteEditor();
  const [story, setStory] = useState(e.d.storyText);
  const [hours, setHours] = useState(e.d.hoursText);
  const gate = premiumGate(e.mine, 'À propos');
  if (gate) return gate;
  return (
    <Screen>
      <TopAppBar title="À propos" />
      <Content gap={space.lg}>
        <TextField
          label="Notre histoire"
          value={story}
          onChangeText={setStory}
          maxLength={STORY_MAX}
          multiline
          placeholder="J’ai commencé en 2019 avec une table au marché de Gambela…"
          style={{ minHeight: 110, textAlignVertical: 'top' }}
        />
        <Text variant="caption" color={color.text.tertiary} style={{ marginTop: -space.sm }}>
          {story.length} / {STORY_MAX}
        </Text>
        <TextField
          label="Retrait et horaires"
          value={hours}
          onChangeText={setHours}
          maxLength={HOURS_MAX}
          multiline
          placeholder="Av. du Commerce 18, Gombe · Lun–Sam, 9 h – 18 h"
          style={{ minHeight: 80, textAlignVertical: 'top' }}
        />
        <Text variant="caption" color={color.text.tertiary}>
          Pas de numéro ni de WhatsApp : tout passe par YA YO. Les avis vérifiés et tes vidéos s’ajoutent tout seuls.
        </Text>
      </Content>
      <BottomBar>
        <Button
          label="Enregistrer"
          fill
          onPress={() => {
            e.update({ storyText: story, hoursText: hours });
            haptic('success');
            router.back();
          }}
        />
      </BottomBar>
    </Screen>
  );
}
