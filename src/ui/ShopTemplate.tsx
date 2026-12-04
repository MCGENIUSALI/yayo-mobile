import { router } from 'expo-router';
import { Image } from 'expo-image';
import { ArrowLeft, Check, Clock, Hourglass, Play, Plus, Search, Share2, Star, type LucideIcon } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, View, type TextStyle, type ViewStyle } from 'react-native';
import { formatDay } from '@/domain/format';
import { formatFC } from '@/domain/money';
import { countdown, resolveTheme, type ResolvedTheme } from '@/domain/shopTemplates';
import type { Product } from '@/domain/types';
import type { CoverMode, SectionKey, ShopReview } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { PressableScale } from './Pressable';
import { ProductImage } from './Commerce';
import { Text } from './Text';

/**
 * US-33b · Page boutique Premium, selon le PDF « Maquettes et cartographie » (p. 29 et 35 à 39).
 * En-tête « Bienvenue chez », bannière pleine couleur, dossiers, produits en cartes avec
 * bouton « + ». Six mises en page : Vitrine, Douce, Grille, Liste, Rayons, Mosaïque ; couleur,
 * police, coins, cartes et fond viennent du style du vendeur.
 * Pas de bouton message ni de badge « Premium » : les échanges passent par YA YO.
 * Utilisée par l'acheteur (B5b) et par le vendeur pour l'aperçu.
 */

export interface TemplateLook {
  template?: string;
  palette?: string;
  customAccent?: string;
  font?: string;
  buttons?: string;
  cards?: string;
  banner?: string;
  coverMode: CoverMode;
  coverFocus: number;
  coverZoom: number;
  slogan?: string;
  featured: string[];
  /** Rubriques visibles dans l'ordre choisi. */
  sections: SectionKey[];
  drop?: { title: string; at: string };
  story?: { text: string; photo?: string };
  hours?: string;
  reviews: ShopReview[];
}

export interface TemplateShop {
  name: string;
  initials: string;
  logo?: number | string;
  rating?: number;
  reviews?: number;
  followers?: number;
}

interface Dossier {
  id: string;
  name: string;
  list: Product[];
}

const LOGO = 44;

export function ShopTemplateView({
  shop,
  look,
  items,
  collections = [],
  width,
  following = false,
  onFollow,
  onShare,
  onBack,
  topInset = 0,
  interactive = true,
  footer,
}: {
  shop: TemplateShop;
  look: TemplateLook;
  items: Product[];
  collections?: { id: string; name: string; productIds: string[] }[];
  width: number;
  following?: boolean;
  onFollow?: () => void;
  onShare?: () => void;
  onBack?: () => void;
  topInset?: number;
  /** false : aperçu (rien n'est cliquable). */
  interactive?: boolean;
  footer?: ReactNode;
}) {
  const th = resolveTheme(look);
  const p = th.palette;
  const byId = new Map(items.map((x) => [x.id, x]));
  const featured = look.featured.map((id) => byId.get(id)).filter((x): x is Product => !!x);
  const wantsDossiers = look.sections.includes('collections');
  // Dossiers : les collections du vendeur ; à défaut, les familles de produits.
  const fromCollections: Dossier[] = collections
    .map((c) => ({ id: c.id, name: c.name, list: c.productIds.map((id) => byId.get(id)).filter((x): x is Product => !!x) }))
    .filter((c) => c.list.length);
  const families = [...new Set(items.map((x) => x.family).filter(Boolean))];
  const dossiers: Dossier[] = !wantsDossiers
    ? []
    : fromCollections.length
      ? fromCollections
      : families.length > 1
        ? families.map((f) => ({ id: f, name: f, list: items.filter((x) => x.family === f) }))
        : [];
  const [picked, setPicked] = useState<string | null>(null);
  const shownDossier = dossiers.find((d) => d.id === picked);
  const blocks = look.sections.filter((k) => (k === 'drop' && look.drop) || (k === 'story' && look.story) || (k === 'hours' && look.hours));
  const open = (id: string) => (interactive ? router.push({ pathname: '/produit/[id]', params: { id } }) : undefined);
  const title: TextStyle = {
    fontFamily: th.font.title,
    color: p.ink,
    ...(th.font.upper ? { textTransform: 'uppercase', letterSpacing: 1 } : null),
  };
  const body: TextStyle = { fontFamily: th.font.body, color: p.mute };
  const strong: TextStyle = { fontFamily: th.font.bodyStrong, color: p.ink };
  const stats = [
    shop.rating ? `${shop.rating.toFixed(1).replace('.', ',')} ★` : null,
    shop.followers != null ? `${compact(shop.followers)} abonné${shop.followers > 1 ? 's' : ''}` : null,
    `${items.length} produit${items.length > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join('  ·  ');
  const list = shownDossier ? shownDossier.list : items;
  const ctx: Ctx = { th, open, width, interactive };
  const layout = th.template.key;

  return (
    <View style={{ backgroundColor: p.bg, paddingTop: topInset }}>
      {/* En-tête : logo, « Bienvenue chez », nom */}
      <View style={styles.header}>
        {onBack ? <RoundIcon icon={ArrowLeft} label="Retour" onPress={onBack} th={th} /> : null}
        <View style={[styles.logo, { backgroundColor: th.accent, borderRadius: Math.min(th.radius, 14) }]}>
          {shop.logo ? (
            <Image source={shop.logo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : (
            <Text style={{ fontFamily: th.font.bodyStrong, color: th.onAccent, fontSize: 16 }}>{shop.initials}</Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[body, { fontSize: 11 }]}>Bienvenue chez</Text>
          <Text accessibilityRole="header" numberOfLines={1} style={[title, { fontSize: 18, lineHeight: 22 }]}>
            {shop.name}
          </Text>
        </View>
        {onShare ? <RoundIcon icon={Share2} label="Partager la boutique" onPress={onShare} th={th} /> : <RoundIcon icon={Search} label="Rechercher" onPress={() => undefined} th={th} disabled />}
      </View>

      <View style={styles.identity}>
        <Text style={[body, { fontSize: 12 }]}>{stats}</Text>
        <View style={styles.actions}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={following ? `Ne plus suivre ${shop.name}` : `Suivre ${shop.name}`}
            haptic={following ? 'selection' : 'success'}
            disabled={!interactive}
            onPress={onFollow}
            scaleTo={pressScale.button}
            style={[styles.btn, { borderRadius: th.buttonRadius, backgroundColor: following ? 'transparent' : th.accent, borderColor: following ? p.line : th.accent }]}
          >
            {following ? <Check size={16} color={p.ink} strokeWidth={2.5} /> : <Plus size={16} color={th.onAccent} strokeWidth={2.5} />}
            <Text style={[strong, { fontSize: 14, color: following ? p.ink : th.onAccent }]}>{following ? 'Abonné' : 'Suivre'}</Text>
          </PressableScale>
        </View>
      </View>

      {layout === 'mosaique' ? (
        <Text style={[title, { fontSize: 16, paddingHorizontal: 16, paddingTop: 16 }]}>Le look de la semaine</Text>
      ) : (
        <Banner th={th} look={look} shopName={shop.name} items={featured.length ? featured : items} width={width} />
      )}

      {blocks.map((k) => (
        <Block key={k} kind={k} look={look} th={th} />
      ))}

      {/* Corps de l'accueil, selon la mise en page */}
      {layout === 'vitrine' ? (
        <>
          <Dossiers ctx={ctx} dossiers={dossiers} picked={picked} onPick={setPicked} style="shelf" />
          {featured.length ? <Shelf ctx={ctx} label="Vedettes" list={featured} /> : null}
          <ProductsHead th={th} label={shownDossier ? shownDossier.name : 'Nouveautés'} />
          <Grid ctx={ctx} list={list} />
        </>
      ) : null}
      {layout === 'douce' ? (
        <>
          <Dossiers ctx={ctx} dossiers={dossiers} picked={picked} onPick={setPicked} style="tiles" />
          {featured.length ? <Shelf ctx={ctx} label="Vedettes" list={featured} /> : null}
          <ProductsHead th={th} label={shownDossier ? shownDossier.name : 'Nouveautés'} />
          <Grid ctx={ctx} list={list} />
        </>
      ) : null}
      {layout === 'grille' ? (
        <>
          <Chips th={th} dossiers={dossiers} picked={picked} onPick={setPicked} />
          <Grid ctx={ctx} list={list} />
        </>
      ) : null}
      {layout === 'liste' ? (
        <>
          <Chips th={th} dossiers={dossiers} picked={picked} onPick={setPicked} />
          <Rows ctx={ctx} list={list} />
        </>
      ) : null}
      {layout === 'rayons' ? (
        <>
          {featured.length ? <Shelf ctx={ctx} label="Vedettes" list={featured} /> : null}
          {dossiers.length ? dossiers.map((d) => <Shelf key={d.id} ctx={ctx} label={d.name} list={d.list} />) : <Shelf ctx={ctx} label="Nouveautés" list={items} />}
        </>
      ) : null}
      {layout === 'mosaique' ? <Mosaic ctx={ctx} list={list} /> : null}

      {look.sections.includes('reviews') && look.reviews.length ? (
        <View style={{ gap: 10, paddingHorizontal: 16, paddingTop: 24 }}>
          <Text style={[title, { fontSize: 16 }]}>Avis clients</Text>
          {look.reviews.map((r, i) => (
            <View key={i} style={[styles.review, { backgroundColor: p.surface, borderRadius: Math.min(th.radius, 14) }]}>
              <Text style={[strong, { fontSize: 13 }]}>
                {'★'.repeat(Math.round(r.rating))}
                <Text style={[body, { fontSize: 12 }]}>{`  ${formatDay(r.at)}`}</Text>
              </Text>
              {r.comment ? <Text style={[body, { fontSize: 14, color: p.ink }]}>{r.comment}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>{footer}</View>
    </View>
  );
}

interface Ctx {
  th: ResolvedTheme;
  open: (id: string) => void;
  width: number;
  interactive: boolean;
}

/** Bannière pleine couleur : petit titre, titre, bouton, photo du produit qui déborde (PDF p. 29). */
function Banner({ th, look, shopName, items, width }: { th: ResolvedTheme; look: TemplateLook; shopName: string; items: Product[]; width: number }) {
  const p = th.palette;
  const key = th.template.key;
  const soft = key === 'douce';
  const slim = key === 'grille' || key === 'liste';
  const video = key === 'rayons';
  const bg = soft ? p.surface : th.accent;
  const fg = soft ? p.ink : th.onAccent;
  const photo = items[0];
  const heading = look.slogan || `Les nouveautés de ${shopName}`;
  return (
    <View
      accessibilityLabel="Bannière de la boutique"
      style={[styles.banner, { backgroundColor: bg, borderRadius: th.radius, minHeight: slim ? 96 : 150, marginTop: 8 }, th.card === 'ombre' && shadow]}
    >
      <View style={{ flex: 1, gap: 8, justifyContent: 'center', zIndex: 1 }}>
        <Text style={{ fontFamily: th.font.bodyStrong, fontSize: 11, color: soft ? th.accent : fg, opacity: soft ? 1 : 0.85, textTransform: soft ? 'uppercase' : 'none' }}>
          {video ? '▶ Vidéo · 0:15' : soft ? 'Offre du mois' : 'Nouveautés'}
        </Text>
        <Text numberOfLines={3} style={{ fontFamily: th.font.title, color: fg, fontSize: slim ? 18 : 22, lineHeight: slim ? 22 : 27, ...(th.font.upper ? { textTransform: 'uppercase' as const } : null) }}>
          {heading}
        </Text>
        {!slim ? (
          <View style={[styles.bannerBtn, { backgroundColor: soft ? th.accent : '#FFFFFF', borderRadius: th.buttonRadius }]}>
            {video ? <Play size={12} color={soft ? th.onAccent : '#111111'} fill={soft ? th.onAccent : '#111111'} /> : null}
            <Text style={{ fontFamily: th.font.bodyStrong, fontSize: 12, color: soft ? th.onAccent : '#111111' }}>{video ? 'Regarder' : 'Découvrir'}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ width: Math.min(150, width * 0.38), height: slim ? 84 : 126 }}>
        {look.banner ? (
          <Image source={look.banner} style={[StyleSheet.absoluteFill, { borderRadius: Math.min(th.radius, 14), transform: [{ scale: look.coverZoom }] }]} contentFit="cover" contentPosition={{ left: '50%', top: `${Math.round(look.coverFocus * 100)}%` }} accessibilityIgnoresInvertColors />
        ) : photo ? (
          <ProductImage product={photo} rounded={Math.min(th.radius, 14)} style={StyleSheet.absoluteFill as ViewStyle} />
        ) : null}
      </View>
    </View>
  );
}

function Block({ kind, look, th }: { kind: SectionKey; look: TemplateLook; th: ResolvedTheme }) {
  const p = th.palette;
  const r = Math.min(th.radius, 14);
  const head = (icon: LucideIcon, label: string) => {
    const Icon = icon;
    return (
      <View style={styles.blockHead}>
        <Icon size={16} color={th.accent === p.bg ? p.ink : th.accent} strokeWidth={2} />
        <Text style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 13 }}>{label}</Text>
      </View>
    );
  };
  if (kind === 'drop' && look.drop) {
    return (
      <View style={[styles.block, { backgroundColor: p.surface, borderRadius: r }]}>
        {head(Hourglass, `Drop à venir · ${countdown(look.drop.at)}`)}
        <Text style={{ fontFamily: th.font.title, color: p.ink, fontSize: 20 }}>{look.drop.title}</Text>
        <Text style={{ fontFamily: th.font.body, color: p.mute, fontSize: 12 }}>{`Le ${formatDay(look.drop.at)} · suis la boutique pour ne pas le rater`}</Text>
      </View>
    );
  }
  if (kind === 'story' && look.story) {
    return (
      <View style={[styles.block, { backgroundColor: p.surface, borderRadius: r, flexDirection: 'row', gap: 12 }]}>
        {look.story.photo ? <Image source={look.story.photo} style={[styles.storyPhoto, { borderRadius: Math.min(r, 10) }]} contentFit="cover" /> : null}
        <View style={{ flex: 1, gap: 6 }}>
          {head(Star, 'Notre histoire')}
          <Text style={{ fontFamily: th.font.body, color: p.ink, fontSize: 13, lineHeight: 19 }}>{look.story.text}</Text>
        </View>
      </View>
    );
  }
  if (kind === 'hours' && look.hours) {
    return (
      <View style={[styles.block, { backgroundColor: p.surface, borderRadius: r }]}>
        {head(Clock, 'Horaires et zones de livraison')}
        <Text style={{ fontFamily: th.font.body, color: p.ink, fontSize: 13, lineHeight: 19 }}>{look.hours}</Text>
      </View>
    );
  }
  return null;
}

/* ---------- Dossiers ---------- */

function SectionHead({ th, label, action }: { th: ResolvedTheme; label: string; action?: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={{ fontFamily: th.font.title, color: th.palette.ink, fontSize: 16, ...(th.font.upper ? { textTransform: 'uppercase' as const } : null) }}>{label}</Text>
      {action ? <Text style={{ fontFamily: th.font.body, color: th.palette.mute, fontSize: 12 }}>{action}</Text> : null}
    </View>
  );
}

const ProductsHead = ({ th, label }: { th: ResolvedTheme; label: string }) => <SectionHead th={th} label={label} />;

function Dossiers({ ctx, dossiers, picked, onPick, style }: { ctx: Ctx; dossiers: Dossier[]; picked: string | null; onPick: (id: string | null) => void; style: 'shelf' | 'tiles' }) {
  const { th } = ctx;
  const p = th.palette;
  if (!dossiers.length) return null;
  const tile = (d: Dossier, w: number, h: number) => {
    const on = picked === d.id;
    return (
      <PressableScale
        key={d.id}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`Dossier ${d.name}, ${d.list.length} produits`}
        haptic="selection"
        disabled={!ctx.interactive}
        onPress={() => onPick(on ? null : d.id)}
        scaleTo={pressScale.card}
        style={[cardStyle(th), { width: w, borderRadius: th.radius, overflow: 'hidden', borderColor: on ? th.accent : cardStyle(th).borderColor, borderWidth: on ? 2 : cardStyle(th).borderWidth }]}
      >
        {style === 'shelf' ? (
          <>
            <ProductImage product={d.list[0]!} rounded={0} style={{ width: w, height: h }} />
            <View style={styles.dossierLabel}>
              <Text numberOfLines={1} style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 12, flex: 1 }}>
                {d.name}
              </Text>
              <Text style={{ fontFamily: th.font.body, color: p.mute, fontSize: 11 }}>{d.list.length}</Text>
            </View>
          </>
        ) : (
          <View style={styles.tileRow}>
            <ProductImage product={d.list[0]!} rounded={Math.min(th.radius, 10)} style={{ width: 40, height: 40 }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 13 }}>
                {d.name}
              </Text>
              <Text style={{ fontFamily: th.font.body, color: p.mute, fontSize: 11 }}>{`${d.list.length} produit${d.list.length > 1 ? 's' : ''}`}</Text>
            </View>
          </View>
        )}
      </PressableScale>
    );
  };
  return (
    <View>
      <SectionHead th={th} label="Dossiers" action={picked ? 'Tout voir' : undefined} />
      {style === 'shelf' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hScroll}>
          {dossiers.map((d) => tile(d, 112, 84))}
        </ScrollView>
      ) : (
        <View style={styles.wrap8}>{dossiers.map((d) => tile(d, (ctx.width - 40) / 2, 0))}</View>
      )}
    </View>
  );
}

function Chips({ th, dossiers, picked, onPick }: { th: ResolvedTheme; dossiers: Dossier[]; picked: string | null; onPick: (id: string | null) => void }) {
  const p = th.palette;
  if (!dossiers.length) return <View style={{ height: 12 }} />;
  const chip = (id: string | null, label: string) => {
    const on = picked === id;
    return (
      <PressableScale
        key={label}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        haptic="selection"
        onPress={() => onPick(id)}
        scaleTo={pressScale.icon}
        style={[styles.chip, { borderRadius: th.buttonRadius, backgroundColor: on ? p.ink : 'transparent', borderColor: on ? p.ink : p.line }]}
      >
        <Text style={{ fontFamily: th.font.bodyStrong, fontSize: 12, color: on ? p.bg : p.ink }}>{label}</Text>
      </PressableScale>
    );
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.hScroll, { paddingVertical: 14 }]}>
      {chip(null, 'Tout')}
      {dossiers.map((d) => chip(d.id, d.name))}
    </ScrollView>
  );
}

/* ---------- Produits ---------- */

/** Carte produit : contour, ombre ou plat (PDF p. 37). */
function cardStyle(th: ResolvedTheme): ViewStyle & { borderColor: string; borderWidth: number } {
  const p = th.palette;
  if (th.card === 'ombre') return { ...shadow, backgroundColor: th.dark ? p.surface : '#FFFFFF', borderColor: 'transparent', borderWidth: 0 };
  if (th.card === 'plat') return { backgroundColor: p.surface, borderColor: 'transparent', borderWidth: 0 };
  return { backgroundColor: p.bg, borderColor: p.line, borderWidth: 1 };
}

const shadow: ViewStyle = { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 };

/** Prix en capsule avec le bouton « + » (ouvre le produit). */
function PriceRow({ ctx, x }: { ctx: Ctx; x: Product }) {
  const { th } = ctx;
  const p = th.palette;
  return (
    <View style={[styles.priceRow, { backgroundColor: th.card === 'plat' ? p.bg : p.surface, borderRadius: th.buttonRadius }]}>
      <Text numberOfLines={1} style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 12, flex: 1 }}>
        {formatFC(x.price)}
      </Text>
      <View style={[styles.plus, { backgroundColor: th.accent, borderRadius: th.buttonRadius === 0 ? 0 : 999 }]}>
        <Plus size={14} color={th.onAccent} strokeWidth={2.5} />
      </View>
    </View>
  );
}

function Card({ ctx, x, w }: { ctx: Ctx; x: Product; w: number }) {
  const { th } = ctx;
  const p = th.palette;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${x.name}, ${formatFC(x.price)}`}
      disabled={!ctx.interactive}
      onPress={() => ctx.open(x.id)}
      scaleTo={pressScale.card}
      style={[cardStyle(th), { width: w, borderRadius: th.radius, padding: 6, gap: 6 }]}
    >
      <ProductImage product={x} rounded={Math.max(th.radius - 6, 0)} style={{ width: w - 12, height: Math.round((w - 12) * 1.05) }} />
      <View style={{ paddingHorizontal: 4, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontFamily: th.font.body, color: p.mute, fontSize: 11 }}>
          {x.family}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 13 }}>
          {x.name}
        </Text>
      </View>
      <PriceRow ctx={ctx} x={x} />
    </PressableScale>
  );
}

function Empty({ th }: { th: ResolvedTheme }) {
  return <Text style={{ fontFamily: th.font.body, color: th.palette.mute, fontSize: 14, paddingHorizontal: 16, paddingTop: 12 }}>Aucun produit pour le moment.</Text>;
}

function Grid({ ctx, list }: { ctx: Ctx; list: Product[] }) {
  if (!list.length) return <Empty th={ctx.th} />;
  const w = (ctx.width - 32 - 10) / 2;
  return (
    <View style={[styles.wrap8, { columnGap: 10, rowGap: 10 }]}>
      {list.map((x) => (
        <Card key={x.id} ctx={ctx} x={x} w={w} />
      ))}
    </View>
  );
}

/** Rayons : une rangée qui défile par dossier. */
function Shelf({ ctx, label, list }: { ctx: Ctx; label: string; list: Product[] }) {
  if (!list.length) return null;
  return (
    <View>
      <SectionHead th={ctx.th} label={label} action="Tout voir" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hScroll}>
        {list.map((x) => (
          <Card key={x.id} ctx={ctx} x={x} w={150} />
        ))}
      </ScrollView>
    </View>
  );
}

/** Liste : stock, prix en capsule et bouton « + » (PDF p. 29, option 4). */
function Rows({ ctx, list }: { ctx: Ctx; list: Product[] }) {
  const { th } = ctx;
  const p = th.palette;
  if (!list.length) return <Empty th={th} />;
  return (
    <View style={{ paddingHorizontal: 16 }}>
      {list.map((x) => (
        <PressableScale
          key={x.id}
          accessibilityRole="button"
          accessibilityLabel={`${x.name}, ${formatFC(x.price)}`}
          disabled={!ctx.interactive}
          onPress={() => ctx.open(x.id)}
          scaleTo={pressScale.card}
          style={[styles.row, { borderBottomColor: p.line }]}
        >
          <ProductImage product={x} rounded={Math.min(th.radius, 12)} style={{ width: 56, height: 56 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 14 }}>
              {x.name}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: th.font.body, color: p.mute, fontSize: 11 }}>
              {x.stock > 0 ? `${x.stock} en stock · livré demain` : 'Épuisé'}
            </Text>
          </View>
          <View style={[styles.priceRow, { backgroundColor: p.surface, borderRadius: th.buttonRadius, minWidth: 104 }]}>
            <Text numberOfLines={1} style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 12, flex: 1 }}>
              {formatFC(x.price)}
            </Text>
            <View style={[styles.plus, { backgroundColor: th.accent, borderRadius: th.buttonRadius === 0 ? 0 : 999 }]}>
              <Plus size={14} color={th.onAccent} strokeWidth={2.5} />
            </View>
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

/** Mosaïque : photos de tailles variées, prix en capsule posée sur l'image. */
function Mosaic({ ctx, list }: { ctx: Ctx; list: Product[] }) {
  const { th } = ctx;
  const p = th.palette;
  if (!list.length) return <Empty th={th} />;
  const col = (ctx.width - 32 - 8) / 2;
  const heights = [col * 1.5, col * 0.9, col * 1.1, col * 1.35, col * 0.95, col * 1.2];
  const left: [Product, number][] = [];
  const right: [Product, number][] = [];
  list.forEach((x, i) => (i % 2 === 0 ? left : right).push([x, heights[i % heights.length]!]));
  const tile = ([x, h]: [Product, number]) => (
    <PressableScale
      key={x.id}
      accessibilityRole="button"
      accessibilityLabel={`${x.name}, ${formatFC(x.price)}`}
      disabled={!ctx.interactive}
      onPress={() => ctx.open(x.id)}
      scaleTo={pressScale.card}
    >
      <ProductImage product={x} rounded={th.radius} style={{ width: col, height: h }} />
      <View style={[styles.mosaicPrice, { backgroundColor: p.bg, borderRadius: th.buttonRadius }]}>
        <Text style={{ fontFamily: th.font.bodyStrong, color: p.ink, fontSize: 11 }}>{formatFC(x.price)}</Text>
        <View style={[styles.plusSmall, { backgroundColor: th.accent }]}>
          <Plus size={10} color={th.onAccent} strokeWidth={3} />
        </View>
      </View>
    </PressableScale>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 }}>
      <View style={{ gap: 8 }}>{left.map(tile)}</View>
      <View style={{ gap: 8 }}>{right.map(tile)}</View>
    </View>
  );
}

function RoundIcon({ icon: Icon, label, onPress, th, disabled }: { icon: LucideIcon; label: string; onPress: () => void; th: ResolvedTheme; disabled?: boolean }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} scaleTo={pressScale.icon} style={[styles.round, { backgroundColor: th.palette.surface }]}>
      <Icon size={18} color={th.palette.ink} strokeWidth={2} />
    </PressableScale>
  );
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',').replace(',0', '')} k` : String(n));

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  logo: { width: LOGO, height: LOGO, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  identity: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  actions: { flexDirection: 'row', gap: 8 },
  btn: { height: 38, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 18 },
  banner: { marginHorizontal: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  bannerBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 14 },
  block: { marginHorizontal: 16, marginTop: 14, padding: 14, gap: 6 },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  storyPhoto: { width: 72, height: 72 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 22, paddingBottom: 10 },
  hScroll: { paddingHorizontal: 16, gap: 10 },
  wrap8: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 },
  dossierLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 },
  chip: { height: 34, paddingHorizontal: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, paddingRight: 4, height: 32 },
  plus: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  plusSmall: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  mosaicPrice: { position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 8, paddingRight: 3, height: 26 },
  review: { padding: 14, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
});
