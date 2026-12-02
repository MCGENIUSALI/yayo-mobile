import { router } from 'expo-router';
import { Image } from 'expo-image';
import { ArrowLeft, Check, Clock, Hourglass, Layers, LayoutGrid, MessageSquareText, Plus, Share2, Star, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type TextStyle } from 'react-native';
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
 * US-33b · Page boutique avec un template Premium (Figma M1–M5) : couverture façon
 * Facebook (grande photo + photo de profil ronde qui chevauche en bas à gauche),
 * nom, chiffres, Suivre et Partager, rubriques puis onglets de produits.
 * Pas de bouton message ni de badge « Premium » : les échanges passent par YA YO.
 * Utilisée par l'acheteur (B5b) et par le vendeur pour l'aperçu (P1, P5).
 */

export interface TemplateLook {
  template?: string;
  palette?: string;
  customAccent?: string;
  font?: string;
  buttons?: string;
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

const COVER_H = 180;
const AVATAR = 96;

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
  const t = th.template;
  const byId = new Map(items.map((x) => [x.id, x]));
  const featured = look.featured.map((id) => byId.get(id)).filter((x): x is Product => !!x);
  const tabs: { id: string; label: string; icon: LucideIcon }[] = [];
  for (const k of look.sections) {
    if (k === 'featured' && featured.length) tabs.push({ id: 'featured', label: 'Vedettes', icon: Star });
    if (k === 'collections' && collections.some((c) => c.productIds.some((id) => byId.has(id)))) tabs.push({ id: 'collections', label: 'Collections', icon: Layers });
    if (k === 'reviews' && look.reviews.length) tabs.push({ id: 'reviews', label: 'Avis', icon: MessageSquareText });
  }
  tabs.push({ id: 'all', label: 'Tous', icon: LayoutGrid });
  const [picked, setPicked] = useState<string | null>(null);
  const tab = picked && tabs.some((x) => x.id === picked) ? picked : tabs[0]!.id;
  const blocks = look.sections.filter((k) => (k === 'drop' && look.drop) || (k === 'story' && look.story) || (k === 'hours' && look.hours));
  const title: TextStyle = {
    fontFamily: th.font.title,
    color: p.ink,
    ...(th.font.upper ? { textTransform: 'uppercase', letterSpacing: 2 } : null),
  };
  const body: TextStyle = { fontFamily: th.font.body, color: p.mute };
  const strong: TextStyle = { fontFamily: th.font.bodyStrong, color: p.ink };
  const stats = [
    shop.rating ? { value: shop.rating.toFixed(1).replace('.', ','), label: 'note', inline: `${shop.rating.toFixed(1).replace('.', ',')} ★` } : null,
    shop.followers != null ? { value: compact(shop.followers), label: `abonné${shop.followers > 1 ? 's' : ''}` } : null,
    { value: String(items.length), label: `produit${items.length > 1 ? 's' : ''}` },
  ].filter((x): x is { value: string; label: string; inline?: string } => !!x);
  const open = (id: string) => (interactive ? router.push({ pathname: '/produit/[id]', params: { id } }) : undefined);

  return (
    <View style={{ backgroundColor: p.bg, paddingTop: topInset }}>
      <Cover look={look} th={th} width={width} items={featured.length ? featured : items} />
      {onBack ? <RoundIcon top={topInset + 12} left={12} icon={ArrowLeft} label="Retour" onPress={onBack} /> : null}
      {onShare ? <RoundIcon top={topInset + 12} right={12} icon={Share2} label="Partager la boutique" onPress={onShare} /> : null}

      <View style={[styles.avatarRing, { backgroundColor: p.bg, marginTop: -AVATAR / 2 - 4 }]}>
        <View
          style={[
            styles.avatar,
            {
              backgroundColor: t.key === 'galerie' ? p.ink : p.surface,
              borderColor: t.key === 'papier' ? p.ink : 'transparent',
            },
          ]}
        >
          {shop.logo ? (
            <Image source={shop.logo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : (
            <Text
              style={[
                title,
                {
                  fontSize: 30,
                  letterSpacing: 0,
                  color: t.key === 'galerie' ? p.bg : p.ink,
                },
              ]}
            >
              {shop.initials}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.identity}>
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          style={[
            title,
            {
              fontSize: th.font.key === 'elegante' ? 30 : 24,
              lineHeight: th.font.key === 'elegante' ? 34 : 30,
            },
          ]}
        >
          {shop.name}
        </Text>
        {look.slogan ? (
          <Text
            style={{
              fontFamily: th.font.slogan,
              color: t.key === 'sable' ? th.accent : p.mute,
              fontSize: 14,
              lineHeight: 20,
            }}
          >
            {look.slogan}
          </Text>
        ) : null}
        {t.layout === 'list' ? (
          <View style={styles.statCols}>
            {stats.map((s) => (
              <View key={s.label} style={{ minWidth: 72 }}>
                <Text style={[strong, { fontSize: 18 }]}>{s.value}</Text>
                <Text style={[body, { fontSize: 11 }]}>{s.label}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[body, { fontSize: 12 }]}>{stats.map((s) => s.inline ?? `${s.value} ${s.label}`).join('  ·  ')}</Text>
        )}
      </View>

      <View style={styles.actions}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={following ? `Ne plus suivre ${shop.name}` : `Suivre ${shop.name}`}
          haptic={following ? 'selection' : 'success'}
          disabled={!interactive}
          onPress={onFollow}
          scaleTo={pressScale.button}
          style={[
            styles.btn,
            {
              flex: 1,
              borderRadius: th.radius,
              backgroundColor: following ? 'transparent' : th.accent,
              borderColor: following ? p.line : th.accent,
            },
          ]}
        >
          {following ? <Check size={16} color={p.ink} strokeWidth={2.5} /> : <Plus size={16} color={th.onAccent} strokeWidth={2.5} />}
          <Text style={[strong, { fontSize: 14, color: following ? p.ink : th.onAccent }]}>{following ? 'Abonné' : 'Suivre'}</Text>
        </PressableScale>
        {onShare || !interactive ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Partager la boutique"
            disabled={!interactive}
            onPress={onShare}
            scaleTo={pressScale.button}
            style={[
              styles.btn,
              {
                minWidth: 120,
                borderRadius: th.radius,
                backgroundColor: t.key === 'sable' ? p.surface : 'transparent',
                borderColor: t.key === 'sable' ? p.surface : p.line,
              },
            ]}
          >
            <Text style={[strong, { fontSize: 14 }]}>Partager</Text>
          </PressableScale>
        ) : null}
      </View>

      {blocks.map((k) => (
        <Block key={k} kind={k} look={look} th={th} />
      ))}

      <Tabs th={th} tabs={tabs} value={tab} onChange={setPicked} />

      <View
        style={{
          paddingHorizontal: t.layout === 'gallery' ? 0 : 16,
          paddingTop: 16,
        }}
      >
        {tab === 'reviews' ? (
          <View style={{ gap: 12 }}>
            {look.reviews.map((r, i) => (
              <View key={i} style={[styles.review, { backgroundColor: p.surface }]}>
                <Text style={[strong, { fontSize: 13 }]}>
                  {'★'.repeat(Math.round(r.rating))}
                  <Text style={[body, { fontSize: 12 }]}>{`  ${formatDay(r.at)}`}</Text>
                </Text>
                {r.comment ? <Text style={[body, { fontSize: 14, color: p.ink }]}>{r.comment}</Text> : null}
              </View>
            ))}
          </View>
        ) : tab === 'collections' ? (
          <View style={{ gap: 24 }}>
            {collections
              .map((c) => ({
                ...c,
                list: c.productIds.map((id) => byId.get(id)).filter((x): x is Product => !!x),
              }))
              .filter((c) => c.list.length)
              .map((c) => (
                <View key={c.id} style={{ gap: 12 }}>
                  <Text style={[title, { fontSize: 20 }]}>{c.name}</Text>
                  <Products th={th} list={c.list} width={width} onOpen={open} />
                </View>
              ))}
          </View>
        ) : (
          <Products th={th} list={tab === 'featured' ? featured : items} width={width} onOpen={open} />
        )}
        {footer}
      </View>
    </View>
  );
}

function Cover({ look, th, width, items }: { look: TemplateLook; th: ResolvedTheme; width: number; items: Product[] }) {
  if (look.coverMode === 'mosaic' && items.length) {
    const three = items.slice(0, 3);
    return (
      <View style={[styles.cover, { flexDirection: 'row', gap: 2, backgroundColor: th.palette.surface }]} accessibilityLabel="Couverture de la boutique">
        {three.map((x) => (
          <ProductImage key={x.id} product={x} rounded={0} style={{ flex: 1, height: COVER_H }} />
        ))}
      </View>
    );
  }
  return (
    <View style={[styles.cover, { backgroundColor: th.palette.surface }]} accessibilityLabel="Couverture de la boutique">
      {look.banner ? (
        <Image
          source={look.banner}
          style={[StyleSheet.absoluteFill, { transform: [{ scale: look.coverZoom }] }]}
          contentFit="cover"
          contentPosition={{
            left: '50%',
            top: `${Math.round(look.coverFocus * 100)}%`,
          }}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={{ width }} />
    </View>
  );
}

function Block({ kind, look, th }: { kind: SectionKey; look: TemplateLook; th: ResolvedTheme }) {
  const p = th.palette;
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
      <View style={[styles.block, { backgroundColor: p.surface }]}>
        {head(Hourglass, `Drop à venir · ${countdown(look.drop.at)}`)}
        <Text style={{ fontFamily: th.font.title, color: p.ink, fontSize: 20 }}>{look.drop.title}</Text>
        <Text style={{ fontFamily: th.font.body, color: p.mute, fontSize: 12 }}>{`Le ${formatDay(look.drop.at)} · suis la boutique pour ne pas le rater`}</Text>
      </View>
    );
  }
  if (kind === 'story' && look.story) {
    return (
      <View style={[styles.block, { backgroundColor: p.surface, flexDirection: 'row', gap: 12 }]}>
        {look.story.photo ? <Image source={look.story.photo} style={styles.storyPhoto} contentFit="cover" /> : null}
        <View style={{ flex: 1, gap: 6 }}>
          {head(Star, 'Notre histoire')}
          <Text
            style={{
              fontFamily: th.font.body,
              color: p.ink,
              fontSize: 13,
              lineHeight: 19,
            }}
          >
            {look.story.text}
          </Text>
        </View>
      </View>
    );
  }
  if (kind === 'hours' && look.hours) {
    return (
      <View style={[styles.block, { backgroundColor: p.surface }]}>
        {head(Clock, 'Horaires et zones de livraison')}
        <Text
          style={{
            fontFamily: th.font.body,
            color: p.ink,
            fontSize: 13,
            lineHeight: 19,
          }}
        >
          {look.hours}
        </Text>
      </View>
    );
  }
  return null;
}

function Tabs({ th, tabs, value, onChange }: { th: ResolvedTheme; tabs: { id: string; label: string; icon: LucideIcon }[]; value: string; onChange: (id: string) => void }) {
  const p = th.palette;
  const style = th.template.tabs;
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabs,
        style === 'bar' && {
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: p.line,
          paddingVertical: 12,
        },
        style === 'icons' && {
          justifyContent: 'space-around',
          paddingHorizontal: 0,
          borderBottomWidth: 1,
          borderColor: p.line,
        },
      ]}
    >
      {tabs.map((x) => {
        const on = x.id === value;
        const Icon = x.icon;
        const common = {
          accessibilityRole: 'tab' as const,
          accessibilityState: { selected: on },
          accessibilityLabel: x.label,
          haptic: 'selection' as const,
          onPress: () => onChange(x.id),
        };
        if (style === 'chips') {
          return (
            <PressableScale key={x.id} {...common} scaleTo={pressScale.icon} style={[styles.chip, { backgroundColor: on ? p.ink : p.surface }]}>
              <Text
                style={{
                  fontFamily: th.font.bodyStrong,
                  fontSize: 12,
                  color: on ? p.bg : p.ink,
                }}
              >
                {x.label}
              </Text>
            </PressableScale>
          );
        }
        if (style === 'icons') {
          return (
            <PressableScale key={x.id} {...common} scaleTo={pressScale.icon} style={[styles.iconTab, on && { borderBottomColor: p.ink }]}>
              <Icon size={20} color={on ? p.ink : p.mute} strokeWidth={2} />
            </PressableScale>
          );
        }
        return (
          <PressableScale key={x.id} {...common} scaleTo={pressScale.icon} style={[styles.textTab, style === 'underline' && on && { borderBottomColor: p.ink }]}>
            <Text
              style={{
                fontFamily: on ? th.font.bodyStrong : th.font.body,
                fontSize: 13,
                color: on ? p.ink : p.mute,
              }}
            >
              {x.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

function Products({ th, list, width, onOpen }: { th: ResolvedTheme; list: Product[]; width: number; onOpen: (id: string) => void }) {
  const p = th.palette;
  const inner = width - 32;
  const name = {
    fontFamily: th.font.body,
    color: p.ink,
    fontSize: 13,
  } as const;
  const price = {
    fontFamily: th.font.bodyStrong,
    color: p.mute,
    fontSize: 13,
  } as const;
  const tile = (x: Product, w: number, h: number, r: number) => (
    <PressableScale key={x.id} accessibilityRole="button" accessibilityLabel={`${x.name}, ${formatFC(x.price)}`} onPress={() => onOpen(x.id)} scaleTo={pressScale.card}>
      <ProductImage product={x} rounded={r} style={{ width: w, height: h }} />
    </PressableScale>
  );
  if (!list.length) return <Text style={{ fontFamily: th.font.body, color: p.mute, fontSize: 14 }}>Aucun produit pour le moment.</Text>;
  switch (th.template.layout) {
    case 'gallery': {
      const s = (width - 4) / 3;
      return <View style={styles.wrap2}>{list.map((x) => tile(x, s, s, 0))}</View>;
    }
    case 'list':
      return (
        <View>
          {list.map((x) => (
            <PressableScale
              key={x.id}
              accessibilityRole="button"
              accessibilityLabel={`${x.name}, ${formatFC(x.price)}`}
              onPress={() => onOpen(x.id)}
              scaleTo={pressScale.card}
              style={[styles.row, { borderBottomColor: p.line }]}
            >
              <ProductImage product={x} rounded={6} style={{ width: 72, height: 72 }} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: th.font.bodyStrong,
                    color: p.ink,
                    fontSize: 14,
                  }}
                >
                  {x.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: th.font.body,
                    color: p.mute,
                    fontSize: 12,
                  }}
                >
                  {x.family}
                </Text>
              </View>
              <Text
                style={{
                  fontFamily: th.font.bodyStrong,
                  color: p.ink,
                  fontSize: 13,
                }}
              >
                {formatFC(x.price)}
              </Text>
            </PressableScale>
          ))}
        </View>
      );
    case 'mosaic': {
      const [a, b, c, ...rest] = list;
      const big = Math.round(inner * 0.6);
      const small = inner - big - 8;
      return (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {a ? tile(a, big, 280, 16) : null}
            <View style={{ gap: 8 }}>
              {b ? tile(b, small, 136, 16) : null}
              {c ? tile(c, small, 136, 16) : null}
            </View>
          </View>
          <View style={styles.wrap8}>{rest.map((x) => tile(x, (inner - 8) / 2, (inner - 8) / 2, 16))}</View>
        </View>
      );
    }
    default: {
      const w = (inner - 10) / 2;
      const r = th.template.key === 'nuit' ? 12 : 4;
      return (
        <View style={[styles.wrap8, { columnGap: 10, rowGap: 20 }]}>
          {list.map((x) => (
            <PressableScale
              key={x.id}
              accessibilityRole="button"
              accessibilityLabel={`${x.name}, ${formatFC(x.price)}`}
              onPress={() => onOpen(x.id)}
              scaleTo={pressScale.card}
              style={{ width: w, gap: 6 }}
            >
              <ProductImage product={x} rounded={r} style={{ width: w, height: Math.round(w * 1.15) }} />
              <Text numberOfLines={1} style={name}>
                {x.name}
              </Text>
              <Text style={price}>{formatFC(x.price)}</Text>
            </PressableScale>
          ))}
        </View>
      );
    }
  }
}

function RoundIcon({ icon: Icon, label, onPress, top, left, right }: { icon: LucideIcon; label: string; onPress: () => void; top: number; left?: number; right?: number }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scaleTo={pressScale.icon} style={[styles.round, { top, left, right }]}>
      <Icon size={20} color="#111111" strokeWidth={2} />
    </PressableScale>
  );
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',').replace(',0', '')} k` : String(n));

const styles = StyleSheet.create({
  cover: { height: COVER_H, overflow: 'hidden' },
  avatarRing: {
    width: AVATAR + 8,
    height: AVATAR + 8,
    borderRadius: (AVATAR + 8) / 2,
    marginLeft: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  identity: { paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  statCols: { flexDirection: 'row', gap: 20, paddingTop: 6 },
  actions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  btn: {
    height: 42,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  block: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  storyPhoto: { width: 72, height: 72, borderRadius: 10 },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
    paddingHorizontal: 16,
    marginTop: 22,
  },
  textTab: {
    paddingBottom: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: 'transparent',
    minHeight: 32,
    justifyContent: 'flex-end',
  },
  chip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -12,
  },
  iconTab: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  review: { borderRadius: 12, padding: 14, gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  wrap2: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  wrap8: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  round: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
