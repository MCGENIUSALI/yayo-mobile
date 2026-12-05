import { createElement } from 'react';
import {
  Bed,
  Briefcase,
  Cable,
  CookingPot,
  Droplet,
  Gem,
  Handbag,
  Headphones,
  House,
  Lamp,
  Layers,
  Moon,
  Shirt,
  Smartphone,
  Sparkles,
  SportShoe,
  Spool,
  SprayCan,
  Tag,
  createLucideIcon,
  type LucideIcon,
} from 'lucide-react-native';

/** Icônes dessinées pour YA YO dans le style Lucide (Figma « DS / Icons », 2026-12-05). */
const paths = (name: string, ds: string[]) =>
  createLucideIcon(
    name,
    ds.map((d, i) => ['path', { d, key: `${name}-${i}` }]),
  );

const Dress = paths('dress', ['M9 2h6', 'M9 2l1 5-5 13a1 1 0 0 0 1 1.5h12a1 1 0 0 0 1-1.5L14 7l1-5', 'M10 7h4']);
const Pants = paths('pants', ['M5 2h14l1 19a1 1 0 0 1-1 1h-4l-3-12-3 12H5a1 1 0 0 1-1-1z', 'M5 6h14']);
const Skirt = paths('skirt', ['M7 3h10', 'M7 3 3 20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1L17 3', 'M7 7h10']);
const Jacket = paths('jacket', ['M8 2 4 4a2 2 0 0 0-1 1.7V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V5.7A2 2 0 0 0 20 4l-4-2', 'M8 2l4 5 4-5', 'M12 7v14']);
const Chemise = paths('chemise', ['M8 2 3 4.5V9h3v12h12V9h3V4.5L16 2', 'M8 2l4 4 4-4', 'M12 6v15']);

/** Clé d'icône de la taxonomie (domain/taxonomy) → composant. */
export const taxonomyIcon: Record<string, LucideIcon> = {
  shirt: Shirt,
  smartphone: Smartphone,
  sparkles: Sparkles,
  home: House,
  dress: Dress,
  chemise: Chemise,
  pants: Pants,
  skirt: Skirt,
  layers: Layers,
  jacket: Jacket,
  briefcase: Briefcase,
  moon: Moon,
  shoe: SportShoe,
  handbag: Handbag,
  gem: Gem,
  spool: Spool,
  headphones: Headphones,
  cable: Cable,
  droplet: Droplet,
  spray: SprayCan,
  lamp: Lamp,
  cooking: CookingPot,
  bed: Bed,
  tag: Tag,
};

export const iconFor = (key: string): LucideIcon => taxonomyIcon[key] ?? Tag;

/** Icône d'une clé de taxonomie, sans créer de composant pendant le rendu. */
export function TaxonomyIcon({ name, size = 24, color }: { name: string; size?: number; color: string }) {
  return createElement(iconFor(name), { size, color, strokeWidth: 2 });
}
