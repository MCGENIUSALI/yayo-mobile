import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { isServerMode, supabase } from '@/lib/supabase';
import { useStore } from '@/store/AppStore';
import { parseRefCode, trackRef } from '@/store/serverAffiliate';
import { findPost } from '@/ui/SocialSheets';
import { Content, Screen } from '@/ui/Layout';
import { Text } from '@/ui/Text';
import { color } from '@/theme/tokens';

/**
 * Lien partagé d'une publication du fil (« /publication/ID?ref=CODE ») : l'aperçu WhatsApp montre
 * la publication et son produit. À l'ouverture, une vidéo s'ouvre dans le fil vidéo ; une photo
 * ouvre directement le produit lié, prêt à être acheté. Le code de l'ami est gardé comme pour un produit.
 */
export default function PostLink() {
  const { id, ref } = useLocalSearchParams<{ id: string; ref?: string }>();
  const { state } = useStore();
  const postId = String(id ?? '');
  const code = typeof ref === 'string' ? parseRefCode(ref) : null;
  const local = postId ? findPost(state, postId) : undefined;

  useEffect(() => {
    let live = true;
    void (async () => {
      let kind = local?.kind;
      let productId = local?.productIds[0];
      if (!kind && supabase) {
        const { data } = await supabase.from('posts').select('kind, post_products(product_id, position)').eq('id', postId).maybeSingle();
        const row = data as { kind: string; post_products: { product_id: string; position: number }[] } | null;
        kind = row?.kind as typeof kind;
        productId = [...(row?.post_products ?? [])].sort((a, b) => a.position - b.position)[0]?.product_id;
      }
      if (!live) return;
      if (kind === 'video') {
        if (code && isServerMode()) await trackRef(code, productId);
        if (live) router.replace({ pathname: '/fil', params: { post: postId } });
      } else if (productId) {
        // La fiche produit garde elle-même le clic de l'ami (« ?ref= »).
        router.replace({ pathname: '/produit/[id]', params: code ? { id: productId, ref: code } : { id: productId } });
      } else router.replace('/');
    })();
    return () => {
      live = false;
    };
    // Une seule redirection, dès l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, code]);

  return (
    <Screen>
      <Content>
        <Text variant="bodyM" color={color.text.secondary}>
          Ouverture de la publication…
        </Text>
      </Content>
    </Screen>
  );
}
