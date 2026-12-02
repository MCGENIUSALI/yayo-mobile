import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { isServerMode } from '@/lib/supabase';
import { parseRefCode, trackRef } from '@/store/serverAffiliate';
import { Content, Screen } from '@/ui/Layout';
import { Text } from '@/ui/Text';
import { color } from '@/theme/tokens';

/**
 * US-34 · Lien d'affilié « /r/CODE?p=PRODUIT » : le clic est gardé par la base
 * (7 jours), puis le visiteur arrive sur le produit partagé, ou sur l'accueil.
 */
export default function RefLink() {
  const { code: raw, p } = useLocalSearchParams<{ code: string; p?: string }>();
  const code = parseRefCode(String(raw ?? ''));
  const productId = typeof p === 'string' && p ? p : undefined;
  useEffect(() => {
    let live = true;
    void (async () => {
      if (code && isServerMode()) await trackRef(code, productId);
      if (!live) return;
      if (productId) router.replace({ pathname: '/produit/[id]', params: { id: productId } });
      else router.replace('/');
    })();
    return () => {
      live = false;
    };
  }, [code, productId]);
  return (
    <Screen>
      <Content>
        <Text variant="bodyM" color={color.text.secondary}>
          Ouverture de YA YO…
        </Text>
      </Content>
    </Screen>
  );
}
