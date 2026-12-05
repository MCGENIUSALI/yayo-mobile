import { Heart } from 'lucide-react-native';
import { useWindowDimensions } from 'react-native';
import { products } from '@/domain/catalog';
import type { Product } from '@/domain/types';
import { useStore } from '@/store/AppStore';
import { space } from '@/theme/tokens';
import { ProductGrid } from '@/ui/Catalog';
import { Content, Screen } from '@/ui/Layout';
import { EmptyState } from '@/ui/Seller';
import { TopAppBar } from '@/ui/TopAppBar';

/** Favoris : les produits marqués d'un cœur, du plus récent au plus ancien. */
export default function Favorites() {
  const { state } = useStore();
  const { width } = useWindowDimensions();
  const items = [...state.social.wishlist]
    .reverse()
    .map((id) => products[id])
    .filter((p): p is Product => !!p);
  return (
    <Screen>
      <TopAppBar title="Favoris" />
      <Content gap={space.lg}>
        {items.length === 0 ? (
          <EmptyState icon={Heart} title="Aucun favori" body="Touche le cœur sur un produit pour le retrouver ici." />
        ) : (
          <ProductGrid items={items} width={width} />
        )}
      </Content>
    </Screen>
  );
}
