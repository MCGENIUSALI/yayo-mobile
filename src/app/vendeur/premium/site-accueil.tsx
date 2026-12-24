import { router } from 'expo-router';
import { GripVertical, Lock, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Switch, View } from 'react-native';
import { addProductsBlock, BLOCK_INFO, LIMITS, moveBlock, SOURCE_LABEL, type ProductSource, type SiteBlock } from '@/domain/minisite';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { haptic, PressableScale } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { useSiteEditor } from '@/ui/SiteEditor';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const ROW_H = 64;
const GAP = space.sm;

/** 3 · Les blocs de l'accueil (maquette p. 39) : on active, désactive et réordonne. « Garanties » est verrouillé. */
export default function SiteHome() {
  const e = useSiteEditor();
  const [adding, setAdding] = useState(false);
  const gate = premiumGate(e.mine, 'Page d’accueil');
  if (gate) return gate;
  const blocks = e.site.blocks;
  const set = (next: SiteBlock[]) => e.setSite({ blocks: next });
  const hint = (b: SiteBlock) => {
    if (b.kind === 'produits') {
      const n = b.source === 'selection' ? (b.productIds?.length ?? 0) : e.items.length;
      return `${SOURCE_LABEL[b.source ?? 'nouveautes']} · ${n} produit${n > 1 ? 's' : ''}`;
    }
    if (b.kind === 'annonce' && b.text) return b.text;
    return BLOCK_INFO[b.kind].hint;
  };
  const add = (source: ProductSource) => {
    setAdding(false);
    const next = addProductsBlock(blocks, source);
    set(next);
    haptic('success');
    router.push({
      pathname: '/vendeur/premium/site-bloc',
      params: { id: next[next.length - 1]!.id },
    });
  };

  return (
    <Screen>
      <TopAppBar title="Page d’accueil" />
      <Content gap={space.md}>
        <Text variant="bodyS" color={color.text.secondary}>
          Glisse ⋮⋮ pour changer l’ordre. Touche un bloc pour le modifier.
        </Text>
        <View style={{ gap: GAP }}>
          {blocks.map((b, i) => (
            <BlockRow
              key={b.id}
              b={b}
              hint={hint(b)}
              index={i}
              count={blocks.length}
              onToggle={(on) => set(blocks.map((x) => (x.id === b.id ? { ...x, on } : x)))}
              onMove={(to) => set(moveBlock(blocks, i, to))}
              onOpen={() =>
                router.push({
                  pathname: '/vendeur/premium/site-bloc',
                  params: { id: b.id },
                })
              }
            />
          ))}
          <View style={[styles.row, styles.locked]}>
            <Lock size={16} color={color.icon.secondary} strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text variant="labelM">Garanties</Text>
              <Text variant="caption" color={color.text.secondary}>
                Paiement protégé, livraison · toujours affiché
              </Text>
            </View>
          </View>
        </View>
        {blocks.length < LIMITS.blocks ? (
          <PressableScale
            onPress={() => setAdding(true)}
            accessibilityRole="button"
            accessibilityLabel="Ajouter un bloc Produits"
            haptic="selection"
            style={styles.add}
          >
            <Plus size={16} color={color.text.accent} strokeWidth={2.5} />
            <Text variant="labelM" color={color.text.accent}>
              Ajouter un bloc Produits ou Collection
            </Text>
          </PressableScale>
        ) : null}
      </Content>
      <BottomBar>
        <Button label="Terminé" fill onPress={() => router.back()} />
      </BottomBar>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Ajouter un bloc">
        <View style={{ gap: space.sm }}>
          {(['nouveautes', 'meilleures', 'selection'] as ProductSource[]).map((src) => (
            <Button key={src} label={`Produits · ${SOURCE_LABEL[src]}`} variant="outline" fill onPress={() => add(src)} />
          ))}
          <Button
            label="Collections · tuiles vers tes dossiers"
            variant="outline"
            fill
            disabled={blocks.some((b) => b.kind === 'collections')}
            onPress={() => {
              setAdding(false);
              set([
                ...blocks,
                {
                  id: `collections-${Date.now().toString(36)}`,
                  kind: 'collections',
                  on: true,
                },
              ]);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function BlockRow({
  b,
  hint,
  index,
  count,
  onToggle,
  onMove,
  onOpen,
}: {
  b: SiteBlock;
  hint: string;
  index: number;
  count: number;
  onToggle: (on: boolean) => void;
  onMove: (to: number) => void;
  onOpen: () => void;
}) {
  const [dy] = useState(() => new Animated.Value(0));
  const [dragging, setDragging] = useState(false);
  const latest = useRef({ index, count, onMove });
  useEffect(() => {
    latest.current = { index, count, onMove };
  });
  // Les refs ne sont lues que dans les gestes, jamais pendant le rendu.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setDragging(true);
        haptic('selection');
      },
      onPanResponderMove: (_, g) => dy.setValue(g.dy),
      onPanResponderRelease: (_, g) => {
        const { index: i, count: n, onMove: move } = latest.current;
        const to = Math.max(0, Math.min(n - 1, i + Math.round(g.dy / (ROW_H + GAP))));
        dy.setValue(0);
        setDragging(false);
        if (to !== i) {
          haptic('light');
          move(to);
        }
      },
      onPanResponderTerminate: () => {
        dy.setValue(0);
        setDragging(false);
      },
    }),
  );
  const info = BLOCK_INFO[b.kind];
  return (
    <Animated.View style={[{ transform: [{ translateY: dy }], zIndex: dragging ? 10 : 0 }, dragging ? styles.lifted : null]}>
      <View style={styles.row}>
        <View {...pan.panHandlers} style={styles.handle} accessibilityLabel={`Déplacer ${info.label}`} accessibilityHint="Glisse vers le haut ou le bas">
          <GripVertical size={18} color={color.icon.secondary} strokeWidth={2} />
        </View>
        <PressableScale
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`${info.label}, ${hint}`}
          scaleTo={pressScale.card}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Text variant="labelM">{info.label}</Text>
          <Text variant="caption" color={color.text.secondary} numberOfLines={1}>
            {hint}
          </Text>
        </PressableScale>
        <Switch
          value={b.on}
          onValueChange={(v) => {
            haptic('selection');
            onToggle(v);
          }}
          trackColor={{ false: color.bg.surfaceSunken, true: '#0E9F6E' }}
          thumbColor="#FFFFFF"
          accessibilityLabel={`Afficher ${info.label}`}
        />
      </View>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingRight: space.md,
    paddingLeft: space.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border.subtle,
    backgroundColor: color.bg.surface,
  },
  handle: {
    width: 32,
    height: ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lifted: {
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  locked: { backgroundColor: color.bg.surfaceMuted, paddingLeft: space.md },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: space.md,
  },
}));
