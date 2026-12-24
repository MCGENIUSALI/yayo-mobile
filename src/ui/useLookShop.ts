import { useMemo } from 'react';
import { products, shops } from '@/domain/catalog';
import { shopRating } from '@/domain/search';
import { useStore } from '@/store/AppStore';
import type { LookDraft } from '@/store/serverLook';
import { useSeller } from '@/store/useSeller';
import type { TemplateShop } from './ShopTemplate';

/** Boutique du vendeur telle que l'acheteur la verra (P0–P5) : vrais produits en ligne, vraies collections. */
export function useLookShop(d?: LookDraft) {
  const { shop } = useSeller();
  const { state } = useStore();
  const id = shop?.shopId;
  const pub = id ? shops[id] : undefined;
  const items = useMemo(() => Object.values(products).filter((p) => p.shopId === id), [id]);
  const collections = useMemo(
    () =>
      Object.values(state.content.collections)
        .filter((c) => c.shopId === id && c.status === 'published')
        .sort((a, b) => a.position - b.position)
        .map((c) => ({ id: c.id, name: c.name, productIds: c.productIds })),
    [state.content.collections, id],
  );
  const name = pub?.name ?? shop?.profile.name ?? 'Ma boutique';
  const rating = pub ? shopRating(pub) : undefined;
  const view: TemplateShop = {
    name,
    initials: pub?.initials ?? name.slice(0, 2).toUpperCase(),
    logo: d?.logo ?? pub?.avatar,
    rating: rating?.reviews ? rating.value : undefined,
  };
  return { shop, view, items, collections };
}
