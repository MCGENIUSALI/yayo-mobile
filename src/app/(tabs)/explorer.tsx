import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, ChevronDown, ChevronRight, History, LayoutGrid, Search, Tag, Truck, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Keyboard, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { products, shops } from '@/domain/catalog';
import {
  countInPath,
  countLabel,
  hasAnyFilter,
  isOnSale,
  nearbyProducts,
  noFilters,
  searchProducts,
  sheetFilterCount,
  shopsMatching,
  sortLabels,
  suggestions,
  withPath,
  type SearchFilters,
  type SortKey,
} from '@/domain/search';
import { audiences, categoriesOf, getUniverse, singleUniverse, splitPath, universes, type CategoryNode, type UniverseId } from '@/domain/taxonomy';
import { useStore } from '@/store/AppStore';
import { duration, pressScale } from '@/theme/motion';
import { color, HIT, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { GridSkeleton, ProductGrid } from '@/ui/Catalog';
import { TaxonomyIcon } from '@/ui/categoryIcons';
import { useEnter } from '@/ui/Feedback';
import { PressableScale } from '@/ui/Pressable';
import { FilterSheet, SearchField, SortSheet } from '@/ui/Search';
import { ShopAvatar } from '@/ui/Social';
import { Text } from '@/ui/Text';

/** Perceived search time (E2 skeleton) so that a new result set never pops in without feedback. */
const SEARCH_LATENCY_MS = 350;
/** A route path is valid when its universe exists: « mode », « mode/robes », « mode/chaussures/sneakers ». */
const validPath = (v: string | undefined) => (v && splitPath(v).universe ? v : undefined);

/**
 * Onglet Produits (route /explorer) : US-37, il s'ouvre sur tous les produits (B2 v2) ;
 * E3 · Catégories n'est plus l'écran d'arrivée, il s'ouvre par « Voir tout » (E3 v2).
 * E4 · Recherche en cours (typing),
 * B2 · Résultats, B3 · Filtres (sheet), E2 · Chargement, E5 · Aucun résultat.
 *
 * The committed query and category live in the route params (`q`, `cat`) so
 * that B1 shortcuts and the hardware back button share one source of truth.
 */
export default function ExplorerScreen() {
  const params = useLocalSearchParams<{ q?: string; cat?: string; focus?: string }>();
  const q = (params.q ?? '').trim();
  const cat = validPath(params.cat);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { state, dispatch } = useStore();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [text, setText] = useState(q);
  const [editing, setEditing] = useState(!!params.focus);
  const [sheetFilters, setSheetFilters] = useState<SearchFilters>(noFilters);
  const [sort, setSort] = useState<SortKey>('relevance');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  // US-37 : page des catégories ouverte par « Voir tout », au-dessus des produits.
  const [browsing, setBrowsing] = useState(false);

  // Follow param changes coming from other screens (B1 search pill, categories).
  const [seen, setSeen] = useState({ q, focus: params.focus, cat: params.cat });
  if (seen.q !== q || seen.focus !== params.focus || seen.cat !== params.cat) {
    setSeen({ q, focus: params.focus, cat: params.cat });
    // « Promos » n'est plus un univers (US-02b) : le raccourci de l'accueil et la bannière ouvrent le filtre En promo.
    if (params.cat === 'promos') {
      setSheetFilters({ ...noFilters, onSale: true });
      router.setParams({ cat: undefined });
    }
    setText(q);
    if (params.focus && params.focus !== seen.focus) setEditing(true);
  }

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const filters = useMemo<SearchFilters>(() => ({ ...sheetFilters, path: cat }), [sheetFilters, cat]);
  const mode: 'browse' | 'typing' | 'results' = editing ? 'typing' : browsing ? 'browse' : 'results';

  const commit = (raw: string) => {
    const query = raw.trim().replace(/\s+/g, ' ');
    Keyboard.dismiss();
    setEditing(false);
    setText(query);
    if (query) dispatch({ type: 'search/remember', query });
    router.setParams({ q: query || undefined });
  };

  const stopEditing = useCallback(() => {
    Keyboard.dismiss();
    setEditing(false);
    setText(q);
  }, [q]);

  const reset = useCallback(() => {
    Keyboard.dismiss();
    setEditing(false);
    setText('');
    setSheetFilters(noFilters);
    setSort('relevance');
    router.setParams({ q: undefined, cat: undefined, focus: undefined });
  }, []);

  const setPath = (path: string | undefined) => {
    // Hors Mode, les filtres Pour, Taille, Couleur, Style et Matière n'ont plus de sens.
    const { path: _p, ...rest } = withPath(filters, path);
    setSheetFilters({ ...noFilters, ...rest });
    setBrowsing(false);
    router.setParams({ cat: path });
  };

  // Android back: leave typing, then results, before leaving the tab.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (mode === 'typing') {
          stopEditing();
          return true;
        }
        if (mode === 'browse') {
          setBrowsing(false);
          return true;
        }
        if (mode === 'results' && (q || cat || sheetFilterCount(filters))) {
          reset();
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [mode, reset, stopEditing, q, cat, filters]),
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        {mode === 'typing' || mode === 'browse' ? (
          <PressableScale accessibilityLabel="Retour" onPress={mode === 'typing' ? stopEditing : () => setBrowsing(false)} scaleTo={pressScale.icon} haptic="selection" style={styles.back}>
            <ArrowLeft size={24} color={color.icon.primary} strokeWidth={2} />
          </PressableScale>
        ) : null}
        <SearchField
          ref={inputRef}
          value={text}
          onChangeText={(v) => {
            setText(v);
            if (!editing && !v && q) router.setParams({ q: undefined });
          }}
          onFocus={() => setEditing(true)}
          onSubmitEditing={(e) => commit(e.nativeEvent.text)}
          onFilter={() => {
            Keyboard.dismiss();
            setFiltersOpen(true);
          }}
          filterCount={sheetFilterCount(filters)}
        />
      </View>

      {mode === 'browse' ? (
        <Browse
          onPick={setPath}
          onPromos={() => {
            setSheetFilters({ ...noFilters, onSale: true });
            setBrowsing(false);
          }}
        />
      ) : mode === 'typing' ? (
        <Typing
          text={text}
          recent={state.search.recent}
          onPick={commit}
          onClearRecent={() => dispatch({ type: 'search/clearRecent' })}
        />
      ) : (
        <Results
          query={q}
          filters={filters}
          sort={sort}
          width={width}
          onPath={setPath}
          onAllCategories={() => {
            Keyboard.dismiss();
            setBrowsing(true);
          }}
          onOpenFilters={() => setFiltersOpen(true)}
          onToggle24h={() => setSheetFilters((f) => ({ ...f, fastDelivery: !f.fastDelivery }))}
          onSort={() => setSortOpen(true)}
          onClearFilters={() => {
            setSheetFilters(noFilters);
            router.setParams({ cat: undefined });
          }}
          onReset={() => {
            reset();
            setBrowsing(true);
          }}
        />
      )}

      <FilterSheet
        visible={filtersOpen}
        query={q}
        filters={filters}
        onClose={() => setFiltersOpen(false)}
        onApply={({ path, ...rest }) => {
          setSheetFilters({ ...noFilters, ...rest });
          setEditing(false);
          router.setParams({ cat: path });
        }}
      />
      <SortSheet visible={sortOpen} value={sort} onClose={() => setSortOpen(false)} onChange={setSort} />
    </View>
  );
}

/* ---------- E3 · Catégories (revue US-02b) ---------- */

function Browse({ onPick, onPromos }: { onPick: (path: string) => void; onPromos: () => void }) {
  const { catalog } = useStore();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => Object.values(products), [catalog.version]);
  const promos = all.filter(isOnSale).length;
  return (
    <ScrollView contentContainerStyle={styles.browse} showsVerticalScrollIndicator={false}>
      <View style={styles.titleBlock}>
        <Text variant="bodyM" color={color.text.secondary}>
          {singleUniverse ? `${categoriesOf(singleUniverse).length} catégories` : `${universes.length} univers`}
        </Text>
        <Text variant="h1" accessibilityRole="header">
          {singleUniverse ? getUniverse(singleUniverse).label : 'Catégories'}
        </Text>
      </View>
      <View style={styles.catGrid}>
        {promos ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Promos du moment, ${promos} offre${promos > 1 ? 's' : ''}`}
            onPress={onPromos}
            haptic="selection"
            scaleTo={pressScale.card}
            style={styles.promoBanner}
          >
            <View style={styles.catIcon}>
              <Tag size={24} color={color.icon.accent} strokeWidth={2} />
            </View>
            <View style={[styles.flex, { gap: space.xs }]}>
              <Text variant="h4">Promos du moment</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                {promos} offre{promos > 1 ? 's' : ''} · jusqu’à -{maxDiscount(all)} %
              </Text>
            </View>
            <ChevronRight size={20} color={color.icon.primary} strokeWidth={2} />
          </PressableScale>
        ) : null}
        {(singleUniverse ? categoriesOf(singleUniverse) : universes).map((n, i) => (
          <UniverseCard
            key={n.id}
            label={n.label}
            icon={n.icon}
            index={i}
            count={catalog.status === 'loading' ? null : countInPath(n.id, all)}
            onPress={() => onPick(n.id)}
          />
        ))}
      </View>
    </ScrollView>
  );
}

const maxDiscount = (all: { price: number; compareAt?: number }[]) =>
  Math.max(0, ...all.map((p) => (p.compareAt && p.compareAt > p.price ? Math.round((1 - p.price / p.compareAt) * 100) : 0)));

/** Un univers (ou, Mode seule, une catégorie) vide reste visible, grisé, « Bientôt », et n’ouvre rien (règle 3 de US-02b). */
function UniverseCard({ label: name, icon, count, index, onPress }: { label: string; icon: string; count: number | null; index: number; onPress: () => void }) {
  const entering = useEnter(index);
  // null : le catalogue se charge encore, on n'annonce pas « Bientôt » à tort.
  const soon = count === 0;
  const label = count == null ? 'Chargement…' : countLabel(count);
  return (
    <Animated.View entering={entering} style={styles.catCell}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${label}`}
        accessibilityState={{ disabled: soon }}
        disabled={soon}
        onPress={onPress}
        haptic="selection"
        scaleTo={pressScale.card}
        style={[styles.catCard, soon && styles.soon]}
      >
        <View style={styles.catIcon}>
          <TaxonomyIcon name={icon} color={color.icon.accent} />
        </View>
        <View style={{ gap: space.xs }}>
          <Text variant="h4">{name}</Text>
          <Text variant="bodyS" color={color.text.secondary}>
            {label}
          </Text>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

/* ---------- E4 · Recherche en cours ---------- */

function Typing({
  text,
  recent,
  onPick,
  onClearRecent,
}: {
  text: string;
  recent: string[];
  onPick: (q: string) => void;
  onClearRecent: () => void;
}) {
  const sugg = suggestions(text);
  const shown = text ? recent.slice(0, 3) : recent;
  return (
    <ScrollView contentContainerStyle={styles.typing} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {shown.length ? (
        <View style={styles.listGroup}>
          <View style={styles.overlineRow}>
            <Text variant="caption" color={color.text.secondary} style={styles.overline}>
              RECHERCHES RÉCENTES
            </Text>
            <PressableScale accessibilityRole="button" accessibilityLabel="Effacer les recherches récentes" onPress={onClearRecent} hitSlop={8} scaleTo={pressScale.icon}>
              <Text variant="labelS" color={color.text.accent}>
                Effacer
              </Text>
            </PressableScale>
          </View>
          {shown.map((r) => (
            <QueryRow key={`r-${r}`} icon="recent" label={r} onPress={() => onPick(r)} />
          ))}
        </View>
      ) : null}
      {text.trim() ? (
        <View style={styles.listGroup}>
          <Text variant="caption" color={color.text.secondary} style={styles.overline}>
            SUGGESTIONS
          </Text>
          {sugg.map((s) => (
            <QueryRow key={`s-${s}`} icon="search" label={s} onPress={() => onPick(s)} />
          ))}
          <QueryRow icon="search" label={`Rechercher «\u00a0${text.trim()}\u00a0»`} onPress={() => onPick(text)} />
        </View>
      ) : !shown.length ? (
        <Text variant="bodyM" color={color.text.secondary}>
          Tape le nom d’un produit, d’une marque ou d’une boutique.
        </Text>
      ) : null}
    </ScrollView>
  );
}

function QueryRow({ icon, label, onPress }: { icon: 'recent' | 'search'; label: string; onPress: () => void }) {
  const Icon = icon === 'recent' ? History : Search;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} haptic="selection" scaleTo={pressScale.card} style={styles.queryRow}>
      <View style={styles.queryIcon}>
        <Icon size={20} color={color.icon.primary} strokeWidth={2} />
      </View>
      <Text variant="labelL" numberOfLines={1} style={styles.flex}>
        {label}
      </Text>
    </PressableScale>
  );
}

/* ---------- B2 · Résultats, E2 · Chargement, E5 · Aucun résultat ---------- */

function Results({
  query,
  filters,
  sort,
  width,
  onPath,
  onAllCategories,
  onOpenFilters,
  onToggle24h,
  onSort,
  onClearFilters,
  onReset,
}: {
  query: string;
  filters: SearchFilters;
  sort: SortKey;
  width: number;
  onPath: (path: string | undefined) => void;
  onAllCategories: () => void;
  onOpenFilters: () => void;
  onToggle24h: () => void;
  onSort: () => void;
  onClearFilters: () => void;
  onReset: () => void;
}) {
  const reduced = useReducedMotion();
  const { catalog } = useStore();
  // catalog.version: the catalogue module is refilled in place in server mode.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => searchProducts(query, filters, sort), [query, filters, sort, catalog.version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const matchingShops = useMemo(() => shopsMatching(query, Object.values(shops)), [query, catalog.version]);
  const { universe: picked, category } = splitPath(filters.path);
  const universe = picked ?? singleUniverse;

  // E2: every new search shows the skeleton briefly, then the results.
  const key = JSON.stringify([query, filters, sort]);
  const [shownKey, setShownKey] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setShownKey(key), SEARCH_LATENCY_MS);
    return () => clearTimeout(t);
  }, [key]);
  const loading = shownKey !== key;

  const head = (
    <>
      {singleUniverse ? null : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsBar} accessibilityRole="tablist">
          <CategoryChip label="Tout" selected={!universe} onPress={() => onPath(undefined)} />
          {universes.map((u) => (
            <CategoryChip key={u.id} label={u.label} selected={universe === u.id} onPress={() => onPath(u.id)} />
          ))}
        </ScrollView>
      )}
      {universe && !category ? <CategoryStrip universe={universe} onPick={onPath} onAll={onAllCategories} /> : null}
      {category ? <CategoryHead category={category} path={filters.path!} onPath={onPath} /> : null}
      <QuickFilters filters={filters} onOpen={onOpenFilters} onToggle24h={onToggle24h} />
    </>
  );

  if (!loading && items.length === 0) {
    const filtered = hasAnyFilter(filters);
    return (
      <ScrollView contentContainerStyle={styles.results} showsVerticalScrollIndicator={false}>
        {head}
        <View style={styles.empty}>
          <Animated.View entering={reduced ? undefined : FadeIn.duration(duration.base)} style={styles.emptyHead}>
            <View style={styles.emptyIcon}>
              <Search size={32} color={color.icon.secondary} strokeWidth={2} />
            </View>
            <Text variant="h4" align="center" accessibilityRole="header" accessibilityLiveRegion="polite">
              {query ? `Aucun résultat pour «\u00a0${query}\u00a0»` : 'Aucun article avec ces filtres'}
            </Text>
            <Text variant="bodyM" color={color.text.secondary} align="center">
              {filtered ? 'Vérifie l’orthographe ou retire des filtres. Voici des produits proches.' : 'Vérifie l’orthographe ou essaie un autre mot. Voici des produits proches.'}
            </Text>
            {filtered ? (
              <Button label="Retirer les filtres" size="M" onPress={onClearFilters} />
            ) : (
              <Button label="Voir les catégories" size="M" onPress={onReset} />
            )}
          </Animated.View>
          <View style={{ gap: space.md }}>
            <Text variant="h4" accessibilityRole="header">
              Produits proches
            </Text>
            <ProductGrid items={nearbyProducts(filters)} width={width} />
          </View>
        </View>
      </ScrollView>
    );
  }

  const n = items.length;
  const summary = query ? `${n} résultat${n > 1 ? 's' : ''} à Kinshasa` : `${n} article${n > 1 ? 's' : ''}`;

  return (
    <ScrollView contentContainerStyle={styles.results} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {head}
      <View style={styles.inner}>
        {matchingShops.length && !loading ? (
          <View style={{ gap: space.sm }}>
            {matchingShops.map((s) => (
              <PressableScale
                key={s.id}
                accessibilityRole="link"
                accessibilityLabel={`Boutique ${s.name}`}
                onPress={() => router.push({ pathname: '/boutique/[id]', params: { id: s.id } })}
                scaleTo={pressScale.card}
                style={styles.shopRow}
              >
                <ShopAvatar shop={s} size={44} />
                <View style={styles.flex}>
                  <Text variant="labelL" numberOfLines={1}>
                    {s.name}
                  </Text>
                  <Text variant="bodyS" color={color.text.secondary} numberOfLines={1}>
                    Boutique · {s.category ?? 'Marketplace'} · {s.area}
                  </Text>
                </View>
                <ChevronRight size={20} color={color.icon.secondary} strokeWidth={2} />
              </PressableScale>
            ))}
          </View>
        ) : null}

        <View style={styles.summary}>
          <Text variant="bodyM" color={color.text.secondary} accessibilityLiveRegion="polite">
            {loading ? 'Recherche…' : summary}
          </Text>
          <PressableScale accessibilityRole="button" accessibilityLabel={`Trier : ${sortLabels[sort]}`} onPress={onSort} hitSlop={8} scaleTo={pressScale.icon} style={styles.sort}>
            <Text variant="labelM">{sortLabels[sort]}</Text>
            <ChevronDown size={18} color={color.icon.primary} strokeWidth={2} />
          </PressableScale>
        </View>

        {loading ? <GridSkeleton width={width} /> : <ProductGrid key={key} items={items} width={width} />}
      </View>
    </ScrollView>
  );
}

/** B2c · Catégories de l’univers en grille de deux lignes qui défile ; US-37 : « Voir tout » ouvre la page des catégories (E3 v2). */
function CategoryStrip({ universe, onPick, onAll }: { universe: UniverseId; onPick: (path: string) => void; onAll: () => void }) {
  const list = categoriesOf(universe);
  const twoRows = list.length > 6;
  const tiles = list.map((c) => <CategoryTile key={c.id} category={c} onPress={() => onPick(c.id)} />);
  return (
    <View style={styles.strip}>
      <View style={styles.stripHead}>
        <Text variant="h4" accessibilityRole="header">
          Catégories {getUniverse(universe).label}
        </Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Voir toutes les catégories"
          onPress={onAll}
          haptic="selection"
          hitSlop={8}
          scaleTo={pressScale.icon}
          style={styles.allCats}
        >
          <LayoutGrid size={18} color={color.icon.accent} strokeWidth={2} />
          <Text variant="labelM" color={color.text.accent}>
            Voir tout
          </Text>
        </PressableScale>
      </View>
      {twoRows ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stripScroll}>
          <View style={[styles.tileRows, { width: Math.ceil(list.length / 2) * (TILE + space.sm) }]}>{tiles}</View>
        </ScrollView>
      ) : (
        <View style={[styles.tileRows, styles.tileWrap]}>{tiles}</View>
      )}
    </View>
  );
}

const TILE = 72;

function CategoryTile({ category, onPress }: { category: CategoryNode; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={category.label} onPress={onPress} haptic="selection" scaleTo={pressScale.icon} style={styles.tile}>
      <View style={styles.tileIcon}>
        <TaxonomyIcon name={category.icon} color={color.icon.accent} />
      </View>
      <Text variant="caption" align="center" numberOfLines={2}>
        {category.label}
      </Text>
    </PressableScale>
  );
}

/** B2d · « Mode › » au-dessus du nom de la catégorie, ses types en puces. */
function CategoryHead({ category, path, onPath }: { category: CategoryNode; path: string; onPath: (path: string | undefined) => void }) {
  const u = getUniverse(category.universe);
  return (
    <View style={styles.catHead}>
      <View style={styles.crumbRow}>
        <View style={styles.flex}>
          <PressableScale accessibilityRole="link" accessibilityLabel={`Retour à ${u.label}`} onPress={() => onPath(u.id)} hitSlop={8} scaleTo={pressScale.icon}>
            <Text variant="bodyS" color={color.text.secondary}>
              {u.label} ›
            </Text>
          </PressableScale>
          <Text variant="h2" accessibilityRole="header">
            {category.label}
          </Text>
        </View>
        <PressableScale accessibilityRole="button" accessibilityLabel="Changer de catégorie" onPress={() => onPath(u.id)} hitSlop={8} scaleTo={pressScale.icon} style={styles.crumbClose}>
          <X size={18} color={color.icon.primary} strokeWidth={2} />
        </PressableScale>
      </View>
      {category.types.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeChips}>
          <CategoryChip label="Tout" selected={path === category.id} onPress={() => onPath(category.id)} />
          {category.types.map((t) => {
            const id = `${category.id}/${t.id}`;
            return <CategoryChip key={id} label={t.label} selected={path === id} onPress={() => onPath(path === id ? category.id : id)} />;
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Puces de filtres rapides : Pour, Taille, Prix ouvrent la feuille ; 24 h bascule tout de suite. */
function QuickFilters({ filters, onOpen, onToggle24h }: { filters: SearchFilters; onOpen: () => void; onToggle24h: () => void }) {
  const { universe: picked, category } = splitPath(filters.path);
  const universe = picked ?? singleUniverse;
  const fashion = universe ? getUniverse(universe).fashion : false;
  const one = (list: string[], label: string) => (list.length === 1 ? list[0]! : list.length ? `${label} · ${list.length}` : label);
  const audienceLabels = filters.audience.map((a) => audiences.find((x) => x.id === a)!.label);
  const price =
    filters.minPrice != null || filters.maxPrice != null
      ? `${filters.minPrice != null ? fcShort(filters.minPrice) : '0'} – ${filters.maxPrice != null ? fcShort(filters.maxPrice) : '+'}`
      : 'Prix';
  const chips: { key: string; label: string; on: boolean; onPress: () => void; icon?: 'truck' }[] = [];
  if (fashion) chips.push({ key: 'pour', label: one(audienceLabels, 'Pour'), on: filters.audience.length > 0, onPress: onOpen });
  if (fashion && category && category.sizes !== 'none') chips.push({ key: 'taille', label: one(filters.sizes, category.sizes === 'shoes' ? 'Pointure' : 'Taille'), on: filters.sizes.length > 0, onPress: onOpen });
  chips.push({ key: 'prix', label: price, on: price !== 'Prix', onPress: onOpen });
  chips.push({ key: '24h', label: '24 h', on: filters.fastDelivery, onPress: onToggle24h, icon: 'truck' });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick} style={styles.chipsBar}>
      {chips.map((c) => (
        <PressableScale
          key={c.key}
          accessibilityRole="button"
          accessibilityState={{ selected: c.on }}
          accessibilityLabel={c.key === '24h' ? 'Livraison en 24 h' : c.label}
          onPress={c.onPress}
          haptic="selection"
          scaleTo={pressScale.icon}
          style={[styles.chip, styles.quickChip, c.on ? styles.chipOn : styles.chipOff]}
        >
          {c.icon ? (
            <Truck size={16} color={c.on ? color.icon.inverse : color.icon.primary} strokeWidth={2} />
          ) : c.on ? (
            <Check size={16} color={color.icon.inverse} strokeWidth={2.5} />
          ) : (
            <ChevronDown size={16} color={color.icon.primary} strokeWidth={2} />
          )}
          <Text variant="labelM" color={c.on ? color.text.inverse : color.text.primary}>
            {c.label}
          </Text>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

/** 20000 → « 20 000 ». */
const fcShort = (n: number) => n.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ');

function CategoryChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      haptic="selection"
      scaleTo={pressScale.icon}
      style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}
    >
      <Text variant="labelM" color={selected ? color.text.inverse : color.text.primary}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg.canvas },
  flex: { flex: 1, minWidth: 0 },
  header: {
    backgroundColor: color.bg.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.screen,
    paddingBottom: space.md,
  },
  back: { width: 32, height: HIT, alignItems: 'center', justifyContent: 'center', marginLeft: -space.xs },
  browse: { paddingBottom: space.screen },
  titleBlock: { backgroundColor: color.bg.surface, paddingHorizontal: space.screen, paddingTop: space.lg, paddingBottom: space.md, gap: space.xs },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.screen, paddingTop: space.sm },
  catCell: { width: '48%', flexGrow: 1 },
  catCard: { backgroundColor: color.bg.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  soon: { opacity: 0.55 },
  promoBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: color.bg.surface,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  strip: { backgroundColor: color.bg.surface, paddingTop: space.sm, paddingBottom: space.md, gap: space.md },
  stripHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.screen },
  stripScroll: { paddingHorizontal: space.screen },
  allCats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingLeft: space.md,
    paddingRight: space.md,
    borderRadius: radius.full,
    backgroundColor: color.bg.accentSubtle,
  },
  tileRows: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md },
  tileWrap: { paddingHorizontal: space.screen },
  tile: { width: TILE, alignItems: 'center', gap: 6 },
  tileIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.bg.accentSubtle, alignItems: 'center', justifyContent: 'center' },
  catHead: { backgroundColor: color.bg.surface, paddingTop: space.xs, paddingBottom: space.md, gap: space.md },
  crumbRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.screen, gap: space.md },
  crumbClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: color.bg.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeChips: { paddingHorizontal: space.screen, gap: space.sm },
  quick: { paddingHorizontal: space.screen, paddingBottom: space.md, gap: space.sm },
  quickChip: { flexDirection: 'row', gap: space.xs },
  catIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: color.bg.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typing: { backgroundColor: color.bg.surface, flexGrow: 1, paddingHorizontal: space.screen, paddingTop: space.sm, gap: space.xl },
  listGroup: { gap: space.sm },
  overlineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overline: { letterSpacing: 0.6 },
  queryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 },
  queryIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: color.bg.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  results: { paddingBottom: space.screen },
  chipsBar: { backgroundColor: color.bg.surface, flexGrow: 0 },
  chips: { paddingHorizontal: space.screen, paddingBottom: space.md, gap: space.sm },
  chip: { height: 40, paddingHorizontal: space.md, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: color.bg.brand },
  chipOff: { backgroundColor: color.bg.surface, borderWidth: 1, borderColor: color.border.default },
  inner: { paddingHorizontal: space.screen, paddingTop: space.lg, gap: space.md },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: color.bg.surface,
    borderRadius: radius.lg,
    padding: space.md,
  },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sort: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  empty: { paddingHorizontal: space.screen, paddingTop: 48, paddingBottom: space.screen, gap: 56 },
  emptyHead: { alignItems: 'center', gap: space.md },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: color.bg.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
}));
