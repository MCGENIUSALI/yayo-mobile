import { Image } from 'expo-image';
import { Heart, Package, Play, Plus, Search, ShieldCheck, Star, Tag, Truck, BadgeCheck } from 'lucide-react-native';
import { createContext, useContext, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { formatFC } from '@/domain/money';
import { siteTheme, titleText, SOURCE_LABEL, type SiteBlock, type SiteSettings, type SiteTheme } from '@/domain/minisite';
import type { Product } from '@/domain/types';
import type { ShopReview } from '@/store/serverLook';
import { PressableScale, type PressableScaleProps } from './Pressable';
import { Text } from './Text';

/**
 * Le mini-site d'une boutique Premium, tel que l'acheteur le voit (maquettes p. 29 à 40).
 * Le même composant sert d'aperçu dans l'éditeur « Mon site » : seuls les réglages changent,
 * la structure reste celle de YA YO (garanties et pied de page toujours là).
 */

export interface MiniSiteShop {
  name: string;
  initials: string;
  logo?: string | number;
  slogan?: string;
  rating?: number;
  reviews?: number;
}
export interface MiniSiteCollection {
  id: string;
  name: string;
  productIds: string[];
  cover?: string | number;
}
export interface MiniSiteVideo {
  id: string;
  poster?: string | number;
  caption: string;
}

export interface MiniSiteProps {
  site: SiteSettings;
  shop: MiniSiteShop;
  /** Image de la grande section (couverture vérifiée par YA YO). */
  heroImage?: string | number;
  items: Product[];
  collections: MiniSiteCollection[];
  videos?: MiniSiteVideo[];
  reviews?: ShopReview[];
  /** Page « À propos » : histoire de la boutique, retrait et horaires. */
  about?: { story?: string; hours?: string };
  width: number;
  onProduct?: (id: string) => void;
  onAdd?: (id: string) => void;
  onCollection?: (id: string) => void;
  onHero?: (target: string | undefined) => void;
  onVideo?: (id: string) => void;
  /** Bloc mis en évidence dans l'éditeur. */
  highlight?: string;
  /** Aperçu de l'éditeur : seulement le haut de la page. */
  compact?: boolean;
}

const PAD = 14;

/** Aperçu (éditeur, choix du modèle) : rien n'est cliquable, et aucun bouton n'est posé dans un autre. */
const Inert = createContext(false);
function Press({ style, children, ...rest }: PressableScaleProps) {
  const inert = useContext(Inert);
  if (inert) return <View style={style as StyleProp<ViewStyle>}>{children as ReactNode}</View>;
  return (
    <PressableScale style={style} {...rest}>
      {children}
    </PressableScale>
  );
}

export function MiniSiteView(p: MiniSiteProps) {
  const t = siteTheme(p.site);
  const name = p.site.name || p.shop.name;
  const blocks = p.site.blocks.filter((b) => b.on);
  const annonce = blocks.find((b) => b.kind === 'annonce');
  const body = blocks.filter((b) => b.kind !== 'annonce');
  return (
    <Inert.Provider value={!!p.compact}>
      <View style={{ backgroundColor: t.bg.bg }}>
        <Header t={t} name={name} shop={p.shop} />
        {annonce?.text ? (
          <Mark on={p.highlight === annonce.id} t={t}>
            <View style={[styles.annonce, { backgroundColor: t.brand }]}>
              <Text variant="caption" color={t.onBrand} align="center" numberOfLines={1}>
                {annonce.text}
              </Text>
            </View>
          </Mark>
        ) : null}
        <View style={{ gap: 18, paddingTop: 12 }}>
          {(p.compact ? body.slice(0, 2) : body).map((b) => (
            <Mark key={b.id} on={p.highlight === b.id} t={t}>
              <Block b={b} t={t} p={p} />
            </Mark>
          ))}
          {p.compact ? null : (
            <>
              {p.about?.story || p.about?.hours ? <About t={t} about={p.about} /> : null}
              <Guarantees t={t} shop={p.shop} />
              <Footer t={t} name={name} />
            </>
          )}
        </View>
      </View>
    </Inert.Provider>
  );
}

function Mark({ on, t, children }: { on: boolean; t: SiteTheme; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <View
      style={{
        borderWidth: 2,
        borderColor: '#F97316',
        borderRadius: Math.min(t.radius, 12) + 2,
      }}
    >
      {children}
    </View>
  );
}

/* ---------- En-tête : « Bienvenue chez » ---------- */

function Header({ t, name, shop }: { t: SiteTheme; name: string; shop: MiniSiteShop }) {
  return (
    <View style={[styles.header, { borderBottomColor: t.bg.line }]}>
      <View style={[styles.logo, { backgroundColor: t.brand, borderRadius: Math.min(t.radius, 10) }]}>
        {shop.logo ? (
          <Image source={shop.logo} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Text variant="labelS" color={t.onBrand}>
            {shop.initials.slice(0, 2)}
          </Text>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" color={t.bg.mute}>
          Bienvenue chez
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: t.font.family,
            fontSize: t.font.upper ? 20 : 17,
            color: t.bg.ink,
            letterSpacing: t.font.upper ? 0.6 : 0,
          }}
        >
          {titleText(t, name)}
        </Text>
      </View>
      <View style={[styles.round, { backgroundColor: t.bg.dark ? t.bg.surface : '#F2F2F2' }]}>
        <Search size={16} color={t.bg.ink} strokeWidth={2} />
      </View>
    </View>
  );
}

/* ---------- Les blocs ---------- */

function Block({ b, t, p }: { b: SiteBlock; t: SiteTheme; p: MiniSiteProps }) {
  switch (b.kind) {
    case 'hero':
      return <Hero b={b} t={t} p={p} />;
    case 'produits':
      return <Products b={b} t={t} p={p} />;
    case 'collections':
      return <Collections t={t} p={p} />;
    case 'videos':
      return p.videos?.length ? <Videos t={t} p={p} /> : null;
    case 'avis':
      return p.reviews?.length ? <Reviews t={t} reviews={p.reviews} /> : null;
    default:
      return null;
  }
}

function SectionHead({ t, title, more }: { t: SiteTheme; title: string; more?: boolean }) {
  return (
    <View style={styles.sectionHead}>
      <Text
        style={{
          fontFamily: t.font.family,
          fontSize: t.font.upper ? 18 : 15,
          color: t.bg.ink,
          letterSpacing: t.font.upper ? 0.6 : 0,
        }}
      >
        {titleText(t, title)}
      </Text>
      {more ? (
        <Text variant="caption" color={t.bg.mute}>
          Tout voir
        </Text>
      ) : null}
    </View>
  );
}

function Photo({ src, product, style }: { src?: string | number; product?: Product; style: StyleProp<ViewStyle> }) {
  const image = src ?? product?.image;
  return (
    <View
      style={[
        {
          overflow: 'hidden',
          backgroundColor: product?.tint ?? '#E5E5E5',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      {image ? (
        <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
      ) : (
        <Package size={28} color="rgba(255,255,255,0.8)" strokeWidth={1.5} />
      )}
    </View>
  );
}

function Hero({ b, t, p }: { b: SiteBlock; t: SiteTheme; p: MiniSiteProps }) {
  const layout = p.site.layout;
  const img = p.heroImage;
  const fallback = p.items[0];
  const title = b.title || p.site.name || p.shop.name;
  const go = () => p.onHero?.(b.target);
  if (layout === 'mosaique') {
    return (
      <View style={{ paddingHorizontal: PAD, gap: 10 }}>
        <SectionHead t={t} title={title} />
        {b.kicker ? (
          <Text variant="bodyS" color={t.bg.mute}>
            {b.kicker}
          </Text>
        ) : null}
      </View>
    );
  }
  if (layout === 'grille') {
    return (
      <Press onPress={go} accessibilityLabel={title} style={{ marginHorizontal: PAD }}>
        <View style={[styles.thin, { backgroundColor: t.brand, borderRadius: t.radius }]}>
          <Text
            numberOfLines={2}
            style={{
              flex: 1,
              fontFamily: t.font.family,
              fontSize: t.font.upper ? 19 : 15,
              color: t.onBrand,
            }}
          >
            {titleText(t, title)}
          </Text>
          <View style={[styles.smallBtn, { borderRadius: t.pill }]}>
            <Text variant="labelS">{b.cta || 'Voir'}</Text>
          </View>
        </View>
      </Press>
    );
  }
  const soft = layout === 'douce';
  const ink = soft ? t.bg.ink : t.onBrand;
  return (
    <Press onPress={go} accessibilityLabel={title} style={{ marginHorizontal: PAD }}>
      <View
        style={[
          styles.hero,
          {
            backgroundColor: soft ? t.brandSoft : t.brand,
            borderRadius: t.radius,
          },
        ]}
      >
        <View style={{ width: '58%', gap: 6, zIndex: 1 }}>
          {layout === 'rayons' ? (
            <View style={styles.row}>
              <Play size={11} color={ink} fill={ink} />
              <Text variant="caption" color={ink}>
                Vidéo
              </Text>
            </View>
          ) : b.kicker ? (
            <Text variant="caption" color={soft ? t.brand : 'rgba(255,255,255,0.85)'} numberOfLines={1}>
              {b.kicker}
            </Text>
          ) : null}
          <Text
            numberOfLines={3}
            style={{
              fontFamily: t.font.family,
              fontSize: t.font.upper ? 26 : 20,
              lineHeight: t.font.upper ? 26 : 24,
              color: ink,
            }}
          >
            {titleText(t, title)}
          </Text>
          <View
            style={[
              styles.cta,
              {
                backgroundColor: soft ? t.brand : '#FFFFFF',
                borderRadius: t.pill,
              },
            ]}
          >
            {layout === 'rayons' ? (
              <Play size={11} color={soft ? t.onBrand : '#111111'} fill={soft ? t.onBrand : '#111111'} />
            ) : (
              <Tag size={11} color={soft ? t.onBrand : '#111111'} />
            )}
            <Text variant="labelS" color={soft ? t.onBrand : '#111111'}>
              {layout === 'rayons' ? b.cta || 'Regarder' : b.cta || 'Découvrir'}
            </Text>
          </View>
        </View>
        <Photo src={img} product={img ? undefined : fallback} style={[styles.heroImg, { borderRadius: Math.max(0, t.radius - 4) }]} />
      </View>
    </Press>
  );
}

function pickProducts(b: SiteBlock, items: Product[]): Product[] {
  if (b.source === 'selection') return (b.productIds ?? []).map((id) => items.find((p) => p.id === id)).filter((p): p is Product => !!p);
  if (b.source === 'meilleures') return [...items].sort((a, c) => c.reviews - a.reviews);
  return items;
}

function Products({ b, t, p }: { b: SiteBlock; t: SiteTheme; p: MiniSiteProps }) {
  const list = pickProducts(b, p.items).slice(0, p.compact ? 2 : b.heading ? 40 : 8);
  if (!list.length) return null;
  const title = b.heading ?? (b.source === 'selection' ? 'Sélection' : SOURCE_LABEL[b.source ?? 'nouveautes']);
  const layout = p.site.layout;
  const colW = (p.width - PAD * 2 - 10) / 2;
  if (layout === 'liste') {
    return (
      <View style={{ paddingHorizontal: PAD, gap: 8 }}>
        <SectionHead t={t} title={title} more />
        {list.map((pr) => (
          <View key={pr.id} style={[styles.line, cardStyle(t), { borderRadius: t.radius }]}>
            {/* Le bouton « + » est à côté du lien produit, jamais dedans (un bouton dans un bouton casse le web). */}
            <Press onPress={() => p.onProduct?.(pr.id)} accessibilityLabel={pr.name} style={styles.lineLink}>
              <Photo
                product={pr}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: Math.max(0, t.radius - 6),
                }}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="labelM" color={t.bg.ink} numberOfLines={1}>
                  {pr.shortName || pr.name}
                </Text>
                <Text variant="caption" color={t.bg.mute}>
                  {pr.stock > 0 ? `${pr.stock} en stock · livré demain` : 'Rupture'}
                </Text>
              </View>
            </Press>
            <PriceCapsule t={t} pr={pr} onAdd={p.onAdd} />
          </View>
        ))}
      </View>
    );
  }
  if (layout === 'rayons') {
    return (
      <View style={{ gap: 8 }}>
        <View style={{ paddingHorizontal: PAD }}>
          <SectionHead t={t} title={title} more />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 10 }}>
          {list.map((pr) => (
            <Card key={pr.id} t={t} pr={pr} w={Math.min(150, colW)} p={p} />
          ))}
        </ScrollView>
      </View>
    );
  }
  if (layout === 'mosaique') {
    const left = list.filter((_, i) => i % 2 === 0);
    const right = list.filter((_, i) => i % 2 === 1);
    const tile = (pr: Product, h: number) => (
      <View key={pr.id}>
        <Press onPress={() => p.onProduct?.(pr.id)} accessibilityLabel={pr.name}>
          <Photo product={pr} style={{ width: colW, height: h, borderRadius: t.radius }} />
        </Press>
        <View style={styles.overlayPrice}>
          <PriceCapsule t={t} pr={pr} onAdd={p.onAdd} solid />
        </View>
      </View>
    );
    return (
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: PAD }}>
        <View style={{ gap: 10 }}>{left.map((pr, i) => tile(pr, i % 2 ? colW : colW * 1.35))}</View>
        <View style={{ gap: 10 }}>{right.map((pr, i) => tile(pr, i % 2 ? colW * 1.35 : colW))}</View>
      </View>
    );
  }
  return (
    <View style={{ paddingHorizontal: PAD, gap: 8 }}>
      <SectionHead t={t} title={title} more />
      <View style={styles.grid}>
        {list.map((pr) => (
          <Card key={pr.id} t={t} pr={pr} w={colW} p={p} />
        ))}
      </View>
    </View>
  );
}

function cardStyle(t: SiteTheme): ViewStyle {
  if (t.cards === 'plat') return { backgroundColor: t.bg.dark ? t.bg.surface : '#F5F5F4' };
  if (t.cards === 'ombre')
    return {
      backgroundColor: t.bg.surface,
      shadowColor: '#000',
      shadowOpacity: t.bg.dark ? 0.4 : 0.1,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    };
  return {
    backgroundColor: t.bg.surface,
    borderWidth: 1,
    borderColor: t.bg.line,
  };
}

function Card({ t, pr, w, p }: { t: SiteTheme; pr: Product; w: number; p: MiniSiteProps }) {
  const off = pr.compareAt && pr.compareAt > pr.price ? Math.round((1 - pr.price / pr.compareAt) * 100) : 0;
  return (
    <View style={[{ width: w, padding: 6, gap: 6, borderRadius: t.radius }, cardStyle(t)]}>
      <Press onPress={() => p.onProduct?.(pr.id)} accessibilityLabel={pr.name} style={{ gap: 6 }}>
        <View>
          <Photo
            product={pr}
            style={{
              width: w - 12,
              height: w - 12,
              borderRadius: Math.max(0, t.radius - 4),
            }}
          />
          {off ? (
            <View style={[styles.badge, { backgroundColor: t.brand, borderRadius: Math.min(t.pill, 8) }]}>
              <Text variant="caption" color={t.onBrand}>
                -{off} %
              </Text>
            </View>
          ) : null}
          <View style={styles.heart}>
            <Heart size={13} color="#111111" strokeWidth={2} />
          </View>
        </View>
        <Text variant="labelS" color={t.bg.ink} numberOfLines={1} style={{ paddingHorizontal: 2 }}>
          {pr.shortName || pr.name}
        </Text>
      </Press>
      <PriceCapsule t={t} pr={pr} onAdd={p.onAdd} />
    </View>
  );
}

function PriceCapsule({ t, pr, onAdd, solid }: { t: SiteTheme; pr: Product; onAdd?: (id: string) => void; solid?: boolean }) {
  return (
    <View
      style={[
        styles.capsule,
        {
          borderRadius: t.pill,
          backgroundColor: solid ? '#FFFFFF' : t.bg.dark ? '#262626' : '#F3F3F3',
        },
      ]}
    >
      <Text variant="labelS" color={solid ? '#111111' : t.bg.ink}>
        {formatFC(pr.price)}
      </Text>
      <Press onPress={() => onAdd?.(pr.id)} accessibilityLabel={`Ajouter ${pr.name} au panier`} hitSlop={8}>
        <View style={[styles.plus, { backgroundColor: t.brand, borderRadius: t.pill }]}>
          <Plus size={12} color={t.onBrand} strokeWidth={3} />
        </View>
      </Press>
    </View>
  );
}

function Collections({ t, p }: { t: SiteTheme; p: MiniSiteProps }) {
  const list = p.collections;
  if (!list.length) return null;
  const layout = p.site.layout;
  const cover = (c: MiniSiteCollection) => c.cover ?? p.items.find((x) => c.productIds.includes(x.id))?.image;
  if (layout === 'grille' || layout === 'liste') {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 8 }}>
        <View style={[styles.chip, { backgroundColor: t.bg.ink, borderRadius: t.pill }]}>
          <Text variant="labelS" color={t.bg.bg}>
            Tout
          </Text>
        </View>
        {list.map((c) => (
          <Press key={c.id} onPress={() => p.onCollection?.(c.id)} accessibilityLabel={c.name}>
            <View
              style={[
                styles.chip,
                {
                  borderWidth: 1,
                  borderColor: t.bg.line,
                  borderRadius: t.pill,
                },
              ]}
            >
              <Text variant="labelS" color={t.bg.ink}>
                {c.name}
              </Text>
            </View>
          </Press>
        ))}
      </ScrollView>
    );
  }
  if (layout === 'rayons') {
    return (
      <View style={{ gap: 18 }}>
        {list.map((c) => {
          const prods = p.items.filter((x) => c.productIds.includes(x.id)).slice(0, 8);
          if (!prods.length) return null;
          return (
            <View key={c.id} style={{ gap: 8 }}>
              <View style={{ paddingHorizontal: PAD }}>
                <SectionHead t={t} title={c.name} more />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 10 }}>
                {prods.map((pr) => (
                  <Card key={pr.id} t={t} pr={pr} w={140} p={p} />
                ))}
              </ScrollView>
            </View>
          );
        })}
      </View>
    );
  }
  if (layout === 'douce') {
    const w = (p.width - PAD * 2 - 10) / 2;
    return (
      <View style={{ paddingHorizontal: PAD, gap: 8 }}>
        <SectionHead t={t} title="Dossiers" more />
        <View style={styles.grid}>
          {list.slice(0, 4).map((c) => (
            <Press key={c.id} onPress={() => p.onCollection?.(c.id)} accessibilityLabel={c.name}>
              <View style={[styles.douceTile, cardStyle(t), { width: w, borderRadius: t.radius }]}>
                <Photo
                  src={cover(c)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: Math.max(0, t.radius - 8),
                  }}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="labelS" color={t.bg.ink} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text variant="caption" color={t.bg.mute}>
                    {c.productIds.length} produit
                    {c.productIds.length > 1 ? 's' : ''}
                  </Text>
                </View>
              </View>
            </Press>
          ))}
        </View>
      </View>
    );
  }
  if (layout === 'mosaique') return null;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ paddingHorizontal: PAD }}>
        <SectionHead t={t} title="Dossiers" more />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 10 }}>
        {list.map((c) => (
          <Press key={c.id} onPress={() => p.onCollection?.(c.id)} accessibilityLabel={c.name}>
            <View style={[styles.folder, { backgroundColor: t.brandSoft, borderRadius: t.radius }]}>
              <Photo
                src={cover(c)}
                style={{
                  width: 92,
                  height: 64,
                  borderRadius: Math.max(0, t.radius - 6),
                }}
              />
              <View style={styles.folderLabel}>
                <Text variant="caption" color={t.bg.ink} numberOfLines={1} style={{ flex: 1 }}>
                  {c.name}
                </Text>
                <Text variant="caption" color={t.bg.mute}>
                  {c.productIds.length}
                </Text>
              </View>
            </View>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}

function Videos({ t, p }: { t: SiteTheme; p: MiniSiteProps }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ paddingHorizontal: PAD }}>
        <SectionHead t={t} title="Nos vidéos" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 10 }}>
        {p.videos!.map((v) => (
          <Press key={v.id} onPress={() => p.onVideo?.(v.id)} accessibilityLabel={v.caption || 'Vidéo'}>
            <View>
              <Photo src={v.poster} style={{ width: 112, height: 160, borderRadius: t.radius }} />
              <View style={styles.videoCap}>
                <Play size={10} color="#FFFFFF" fill="#FFFFFF" />
                <Text variant="caption" color="#FFFFFF" numberOfLines={1} style={{ flex: 1 }}>
                  {v.caption || 'Vidéo'}
                </Text>
              </View>
            </View>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}

function Reviews({ t, reviews }: { t: SiteTheme; reviews: ShopReview[] }) {
  return (
    <View style={{ paddingHorizontal: PAD, gap: 8 }}>
      <SectionHead t={t} title="Ce que disent nos clients" />
      {reviews.slice(0, 3).map((r, i) => (
        <View key={i} style={[styles.review, { borderLeftColor: t.brand }]}>
          <View style={styles.row}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} size={11} color="#F5A524" fill={n <= r.rating ? '#F5A524' : 'transparent'} />
            ))}
          </View>
          {r.comment ? (
            <Text variant="bodyS" color={t.bg.ink}>
              « {r.comment} »
            </Text>
          ) : null}
          <Text variant="caption" color={t.bg.mute}>
            Achat vérifié
          </Text>
        </View>
      ))}
    </View>
  );
}

function About({ t, about }: { t: SiteTheme; about: { story?: string; hours?: string } }) {
  return (
    <View style={{ paddingHorizontal: PAD, gap: 8 }}>
      <SectionHead t={t} title="À propos" />
      {about.story ? (
        <Text variant="bodyS" color={t.bg.ink}>
          {about.story}
        </Text>
      ) : null}
      {about.hours ? (
        <View
          style={[
            styles.guarantee,
            {
              backgroundColor: t.bg.dark ? t.bg.surface : '#F5F5F4',
              borderRadius: Math.min(t.radius, 12),
              flex: 0,
            },
          ]}
        >
          <Text variant="caption" color={t.bg.ink} style={{ fontFamily: 'Inter_600SemiBold' }}>
            Retrait et horaires
          </Text>
          <Text variant="caption" color={t.bg.mute}>
            {about.hours}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Verrouillé : le client est protégé de la même façon partout. */
function Guarantees({ t, shop }: { t: SiteTheme; shop: MiniSiteShop }) {
  const items = [
    {
      icon: ShieldCheck,
      title: 'Paiement protégé',
      body: 'Payé au vendeur après livraison',
    },
    {
      icon: Truck,
      title: 'Livré en 24 à 48 h',
      body: 'Suivi du livreur en direct',
    },
    {
      icon: BadgeCheck,
      title: shop.rating ? `${shop.rating.toFixed(1).replace('.', ',')} ★${shop.reviews ? ` · ${shop.reviews} avis` : ''}` : 'Vendeur vérifié',
      body: 'Vendeur certifié YA YO',
    },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: PAD }}>
      {items.map((g) => (
        <View
          key={g.title}
          style={[
            styles.guarantee,
            {
              backgroundColor: t.bg.dark ? t.bg.surface : '#F5F5F4',
              borderRadius: Math.min(t.radius, 12),
            },
          ]}
        >
          <g.icon size={14} color={t.bg.dark ? '#34D399' : '#047857'} strokeWidth={2} />
          <Text variant="caption" color={t.bg.ink} style={{ fontFamily: 'Inter_600SemiBold' }} numberOfLines={2}>
            {g.title}
          </Text>
          <Text variant="caption" color={t.bg.mute} numberOfLines={2}>
            {g.body}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Footer({ t, name }: { t: SiteTheme; name: string }) {
  return (
    <View style={[styles.footer, { borderTopColor: t.bg.line }]}>
      <Text variant="caption" color={t.bg.mute} numberOfLines={1} style={{ flex: 1 }}>
        © {name}
      </Text>
      <Text variant="caption" color={t.bg.mute}>
        Paiement protégé · Propulsé par{' '}
        <Text variant="caption" color={t.bg.ink} style={{ fontFamily: 'Inter_700Bold' }}>
          YA YO!
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: PAD,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  logo: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  round: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  annonce: { paddingVertical: 6, paddingHorizontal: PAD },
  hero: {
    height: 168,
    padding: 16,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  heroImg: {
    position: 'absolute',
    right: -10,
    bottom: -10,
    width: '46%',
    height: 130,
    transform: [{ rotate: '-4deg' }],
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 6,
  },
  thin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  smallBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  heart: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingLeft: 10,
    paddingRight: 3,
    paddingVertical: 3,
  },
  plus: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayPrice: { position: 'absolute', left: 8, bottom: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 },
  lineLink: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chip: { paddingHorizontal: 14, paddingVertical: 8 },
  folder: { padding: 6, gap: 6, width: 104 },
  folderLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 2,
  },
  douceTile: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  videoCap: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  review: { borderLeftWidth: 2, paddingLeft: 10, gap: 3 },
  guarantee: { flex: 1, padding: 10, gap: 3 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: PAD,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
