import type { Address, Courier, DeliverySlot, Product, Shop } from './types';

/** Fictional but coherent Kinshasa demo data, taken from the Figma screens. */

export const shops: Record<string, Shop> = {
  'jbl-store-kin': {
    id: 'jbl-store-kin',
    handle: 'jblstorekin',
    category: 'Électronique',
    name: 'JBL Store Kin',
    initials: 'JS',
    area: 'Gombe',
    verified: true,
    deliveryLead: '24–48 h',
    rating: 4.6,
    reviews: 312,
    tagline: 'Électronique et audio',
  },
  'audio-plus-gombe': {
    id: 'audio-plus-gombe',
    handle: 'audioplusgombe',
    category: 'Électronique',
    name: 'Audio Plus Gombe',
    initials: 'AP',
    area: 'Gombe',
    verified: true,
    deliveryLead: '24–48 h',
  },
  'tech-lingwala': {
    id: 'tech-lingwala',
    handle: 'techlingwala',
    category: 'Électronique',
    name: 'Tech Lingwala',
    initials: 'TL',
    area: 'Lingwala',
    verified: true,
    deliveryLead: '24–48 h',
  },
  bilokos2kin: {
    id: 'bilokos2kin',
    name: 'Bilokos2Kin',
    handle: 'bilokos2kin',
    initials: 'BK',
    area: 'Gombe',
    category: 'Électronique',
    verified: true,
    deliveryLead: '24 h',
    avatar: require('../../assets/feed/avatar-boutique.jpg') as number,
  },
  'mama-luka-mode': {
    id: 'mama-luka-mode',
    name: 'Mama Luka Mode',
    handle: 'mamalukamode',
    initials: 'ML',
    area: 'Kinshasa',
    category: 'Mode',
    verified: true,
    deliveryLead: '24–48 h',
    tagline: 'Mode homme et femme',
  },
  'karite-ngaliema': {
    id: 'karite-ngaliema',
    name: 'Karité Ngaliema',
    handle: 'karitengaliema',
    initials: 'KN',
    area: 'Ngaliema',
    category: 'Beauté',
    verified: false,
    deliveryLead: '24 h',
    tagline: 'Soins naturels',
  },
  'deco-limete': {
    id: 'deco-limete',
    name: 'Déco Limete',
    handle: 'decolimete',
    initials: 'DL',
    area: 'Limete',
    category: 'Maison',
    verified: true,
    deliveryLead: '48–72 h',
    tagline: 'Maison et éclairage',
    acceptsCash: false,
  },
};

export const products: Record<string, Product> = {
  'jbl-go-3': {
    id: 'jbl-go-3',
    shopId: 'jbl-store-kin',
    name: 'JBL Go 3 – Enceinte Bluetooth portable, étanche IP67',
    shortName: 'JBL Go 3 – Enceinte portable',
    price: 95_000,
    compareAt: 118_000,
    stock: 14,
    rating: 4.5,
    reviews: 128,
    colors: [
      { name: 'Jaune', hex: '#f2c230' },
      { name: 'Bleu', hex: '#2f7be5' },
      { name: 'Noir', hex: '#1c1c1e' },
    ],
    tint: '#f7e4a0',
    image: require('../../assets/products/jbl-go-3.jpg') as number,
    department: 'electronique',
    family: 'Enceintes',
    description:
      'Son JBL Pro puissant, 5 h d’autonomie, résistant à l’eau et à la poussière. Livraison à Kinshasa en 24 à 48 h.',
  },
  'jbl-charge-5': {
    id: 'jbl-charge-5',
    shopId: 'jbl-store-kin',
    name: 'JBL Charge 5 – Enceinte Bluetooth, 20 h d’autonomie',
    shortName: 'JBL Charge 5',
    price: 310_000,
    stock: 6,
    rating: 4.8,
    reviews: 64,
    colors: [
      { name: 'Bleu', hex: '#2f7be5' },
      { name: 'Noir', hex: '#1c1c1e' },
    ],
    tint: '#cddcf6',
    image: require('../../assets/products/jbl-charge-5.jpg') as number,
    department: 'electronique',
    family: 'Enceintes',
    description: 'Basses profondes, batterie 20 h qui recharge aussi ton téléphone. Étanche IP67.',
  },
  'jbl-tune-510': {
    id: 'jbl-tune-510',
    shopId: 'audio-plus-gombe',
    name: 'JBL Tune 510BT – Casque sans fil Bluetooth',
    shortName: 'JBL Tune 510BT – Casque',
    price: 125_000,
    stock: 9,
    rating: 4.6,
    reviews: 87,
    colors: [
      { name: 'Noir', hex: '#1c1c1e' },
      { name: 'Blanc', hex: '#f2f2f2' },
    ],
    tint: '#e2e2e6',
    image: require('../../assets/products/jbl-tune-510.jpg') as number,
    department: 'electronique',
    family: 'Casques',
    description: 'Casque pliable, 40 h d’autonomie, charge rapide 5 min = 2 h d’écoute.',
  },
  'earbuds-pro': {
    id: 'earbuds-pro',
    shopId: 'tech-lingwala',
    name: 'Earbuds Pro – Écouteurs sans fil',
    shortName: 'Earbuds Pro – Orange',
    price: 82_000,
    stock: 0,
    rating: 4.3,
    reviews: 41,
    colors: [{ name: 'Orange', hex: '#fb7800' }],
    tint: '#fad3ad',
    image: require('../../assets/products/earbuds-pro.jpg') as number,
    department: 'electronique',
    family: 'Écouteurs',
    description: 'Réduction de bruit, boîtier de charge 24 h.',
  },
  'jbl-pulse-5': {
    id: 'jbl-pulse-5',
    shopId: 'bilokos2kin',
    name: 'JBL Pulse 5 – Enceinte lumineuse 360°',
    shortName: 'JBL Pulse 5 – Enceinte lumineuse',
    price: 180_000,
    stock: 9,
    rating: 4.7,
    reviews: 64,
    colors: [{ name: 'Noir', hex: '#1c1c1e' }],
    tint: '#ece3a8',
    image: require('../../assets/feed/pulse.jpg') as number,
    department: 'electronique',
    family: 'Enceintes',
    description: 'Son 360°, jeu de lumières synchronisé, étanche IP67, 12 h d’autonomie. Livrée en 24 h à Kinshasa.',
  },
  'veste-jean-brut': {
    id: 'veste-jean-brut',
    shopId: 'mama-luka-mode',
    name: 'Veste en jean brut, col velours',
    shortName: 'Veste jean brut – col velours',
    price: 65_000,
    stock: 4,
    rating: 4.6,
    reviews: 23,
    colors: [{ name: 'Bleu brut', hex: '#24365c' }],
    tint: '#1a1d26',
    image: require('../../assets/feed/veste-jean.jpg') as number,
    department: 'mode',
    family: 'Vestes',
    category: 'mode/vestes',
    attributes: { for: 'mixte', sizes: ['S', 'M', 'L', 'XL'], style: 'decontracte', material: 'jean', condition: 'neuf' },
    description: 'Denim brut épais, col en velours côtelé, doublure écossaise. Coupe droite, tailles S à XL.',
  },
  'chaussures-sport': {
    id: 'chaussures-sport',
    shopId: 'mama-luka-mode',
    name: 'Chaussures sport en toile, semelle orange',
    shortName: 'Chaussures sport toile',
    price: 45_000,
    compareAt: 55_000,
    stock: 7,
    rating: 4.4,
    reviews: 39,
    colors: [
      { name: 'Blanc', hex: '#f2f2f2' },
      { name: 'Noir', hex: '#1c1c1e' },
    ],
    tint: '#f6c28e',
    image: require('../../assets/products/chaussures-sport.jpg') as number,
    department: 'mode',
    family: 'Chaussures',
    category: 'mode/chaussures/sneakers',
    attributes: { for: 'mixte', sizes: ['38', '39', '40', '41', '42', '43', '44', '45'], style: 'sport', material: 'coton', condition: 'neuf' },
    description: 'Toile respirante, semelle caoutchouc antidérapante. Pointures 38 à 45, essayage à la livraison.',
  },
  'beurre-karite': {
    id: 'beurre-karite',
    shopId: 'karite-ngaliema',
    name: 'Beurre de karité pur, pot de 250 g',
    shortName: 'Beurre de karité 250 g',
    price: 18_000,
    stock: 30,
    rating: 4.8,
    reviews: 156,
    colors: [{ name: 'Nature', hex: '#efe0c2' }],
    tint: '#e6cfa6',
    image: require('../../assets/products/beurre-karite.jpg') as number,
    department: 'beaute',
    family: 'Soins',
    description: 'Karité brut non raffiné, pour la peau et les cheveux. Pot refermable.',
  },
  'lampe-solaire': {
    id: 'lampe-solaire',
    shopId: 'deco-limete',
    name: 'Lampe solaire de table, 3 modes d’éclairage',
    shortName: 'Lampe solaire de table',
    price: 38_000,
    compareAt: 45_000,
    stock: 12,
    rating: 4.5,
    reviews: 72,
    colors: [{ name: 'Noir', hex: '#1c1c1e' }],
    tint: '#b8cfa9',
    image: require('../../assets/products/lampe-solaire.jpg') as number,
    department: 'maison',
    family: 'Éclairage',
    description: 'Panneau solaire intégré et recharge USB, jusqu’à 12 h de lumière pendant les coupures.',
  },
  'batterie-externe': {
    id: 'batterie-externe',
    shopId: 'tech-lingwala',
    name: 'Batterie externe 20 000 mAh, charge rapide',
    shortName: 'Batterie externe 20 000 mAh',
    price: 55_000,
    stock: 15,
    rating: 4.4,
    reviews: 58,
    colors: [
      { name: 'Noir', hex: '#1c1c1e' },
      { name: 'Blanc', hex: '#f2f2f2' },
    ],
    tint: '#bfc3cf',
    image: require('../../assets/products/batterie-externe.jpg') as number,
    department: 'electronique',
    family: 'Batteries',
    description: 'Deux ports USB et un port USB-C, recharge un téléphone 4 à 5 fois. Indicateur de charge.',
  },
};

export const addresses: Address[] = [
  {
    id: 'home',
    label: 'Maison',
    line: '12, av. Kasa-Vubu, Q. Matonge, Kalamu',
    phone: '+243 81 234 5678',
    city: 'Kinshasa',
    commune: 'Kalamu',
    street: '12, av. Kasa-Vubu, Q. Matonge',
    landmark: 'En face de la pharmacie',
  },
  {
    id: 'office',
    label: 'Bureau',
    line: '45, bd du 30 Juin, Gombe',
    phone: '+243 99 876 5432',
    city: 'Kinshasa',
    commune: 'Gombe',
    street: '45, bd du 30 Juin',
  },
];

export const deliverySlots: DeliverySlot[] = [
  { id: 'asap', label: 'Dès que possible' },
  { id: 'tomorrow-am', label: 'Demain 9h–12h' },
  { id: 'tomorrow-pm', label: 'Demain 14h–18h' },
];

export const demoCourier: Courier = { name: 'Patrick K.', initials: 'PK', vehicle: 'Moto', rating: 4.9 };

/**
 * Server mode replaces the demo catalogue with the shops and products read from
 * Supabase. The registries are filled in place so every import sees the new
 * data; screens re-render through the store's catalogue version.
 */
let version = 0;

/**
 * The demo catalogue as shipped, kept apart from `products` (which server mode
 * empties): the seeded demo accounts (seller, courier) are built from it.
 */
export const demoProducts: Readonly<Record<string, Product>> = { ...products };

export function replaceCatalog(next: { shops: Record<string, Shop>; products: Record<string, Product> }): number {
  for (const k of Object.keys(shops)) delete shops[k];
  for (const k of Object.keys(products)) delete products[k];
  Object.assign(shops, next.shops);
  Object.assign(products, next.products);
  return ++version;
}

export const catalogVersion = (): number => version;

/** True when a post, a collection or an order still points at shops and products of the current catalogue. */
export function inCatalog(ref: { shopId?: string; productIds?: readonly string[] }): boolean {
  if (ref.shopId && !shops[ref.shopId]) return false;
  return (ref.productIds ?? []).every((id) => !!products[id]);
}

export function getProduct(id: string): Product {
  const p = products[id];
  if (!p) throw new Error(`Produit inconnu : ${id}`);
  return p;
}

export function getShop(id: string): Shop {
  const s = shops[id];
  if (!s) throw new Error(`Boutique inconnue : ${id}`);
  return s;
}
