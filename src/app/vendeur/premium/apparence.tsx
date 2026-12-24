import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Check, Plus, X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BUTTONS, CARDS, CUSTOM_COLORS, FONTS, PALETTES, accentReadable, resolveTheme, textOn } from '@/domain/shopTemplates';
import { SLOGAN_MAX, useLookDraft } from '@/store/serverLook';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { PressableScale } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { LookSteps } from '@/ui/ShopLook';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';
import { useTemplateFonts } from '@/ui/templateFonts';
import { useLookShop } from '@/ui/useLookShop';

/** P3 · Ton style (US-33b) : palette, « Ma couleur », police, forme des boutons et slogan, avec aperçu en direct. */
export default function LookStyle() {
  useTemplateFonts();
  const [mine, d, update] = useLookDraft();
  const { view } = useLookShop(d);
  const [colors, setColors] = useState(false);
  const gate = premiumGate(mine, 'Ton style');
  if (gate) return gate;

  const th = resolveTheme(d);
  const palette = d.palette ?? 'blanc';
  const font = d.font ?? 'moderne';
  const buttons = d.buttons ?? 'arrondi';
  const cards = d.cards ?? 'contour';
  const tooLong = d.slogan.length > SLOGAN_MAX;
  const customLost = !!d.customAccent && !accentReadable(d.customAccent, th.palette.bg);

  return (
    <Screen>
      <TopAppBar title="Ton style" />
      <LookSteps step={3} />
      <Content gap={space.xl} top={space.sm}>
        {/* Aperçu en direct */}
        <View style={[styles.preview, { backgroundColor: th.palette.bg, borderColor: th.palette.line }]} accessibilityLabel="Aperçu en direct">
          <View style={[styles.previewCover, { backgroundColor: th.palette.surface }]}>
            {d.banner && d.coverMode === 'photo' ? (
              <Image
                source={d.banner}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition={{
                  left: '50%',
                  top: `${Math.round(d.coverFocus * 100)}%`,
                }}
              />
            ) : null}
          </View>
          <View style={styles.previewBody}>
            <View
              style={[
                styles.previewAvatar,
                {
                  backgroundColor: th.palette.surface,
                  borderColor: th.palette.bg,
                },
              ]}
            >
              {view.logo ? (
                <Image source={view.logo} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Text
                  style={{
                    fontFamily: th.font.title,
                    color: th.palette.ink,
                    fontSize: 16,
                  }}
                >
                  {view.initials}
                </Text>
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: th.font.title,
                  color: th.palette.ink,
                  fontSize: 18,
                  ...(th.font.upper ? { textTransform: 'uppercase', letterSpacing: 1.5 } : null),
                }}
              >
                {view.name}
              </Text>
              {d.slogan.trim() ? (
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: th.font.slogan,
                    color: th.palette.mute,
                    fontSize: 12,
                  }}
                >
                  {d.slogan.trim()}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.previewActions}>
            <View
              style={[
                styles.previewBtn,
                {
                  backgroundColor: th.accent,
                  borderColor: th.accent,
                  borderRadius: th.radius,
                },
              ]}
            >
              <Text
                style={{
                  fontFamily: th.font.bodyStrong,
                  color: th.onAccent,
                  fontSize: 12,
                }}
              >
                Suivre
              </Text>
            </View>
            <View style={[styles.previewBtn, { borderColor: th.palette.line, borderRadius: th.radius }]}>
              <Text
                style={{
                  fontFamily: th.font.bodyStrong,
                  color: th.palette.ink,
                  fontSize: 12,
                }}
              >
                Partager
              </Text>
            </View>
          </View>
          <View style={styles.liveTag}>
            <Text variant="labelS" color={color.text.accent}>
              Aperçu en direct
            </Text>
          </View>
        </View>

        <View style={styles.group}>
          <Text variant="labelL">Fond de page</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.bleed} accessibilityRole="radiogroup">
            {PALETTES.map((p) => (
              <Tile key={p.key} on={p.key === palette} label={p.label} onPress={() => update({ palette: p.key })}>
                <View style={styles.swatches}>
                  {[p.bg, p.ink, p.accent].map((c, i) => (
                    <View key={i} style={[styles.swatch, { backgroundColor: c }]} />
                  ))}
                </View>
              </Tile>
            ))}
          </ScrollView>
          <PressableScale accessibilityRole="button" onPress={() => setColors(true)} scaleTo={pressScale.icon} style={styles.mine}>
            {d.customAccent && !customLost ? <View style={[styles.swatch, { backgroundColor: d.customAccent }]} /> : <Plus size={16} color={color.text.accent} strokeWidth={2.5} />}
            <Text variant="labelM" color={color.text.accent}>
              {d.customAccent && !customLost ? 'Ma couleur' : '+ Ma couleur'}
            </Text>
          </PressableScale>
          {customLost ? (
            <Text variant="bodyS" color={color.text.danger}>
              Ta couleur se voit mal sur cette palette : les boutons reprennent la couleur de la palette.
            </Text>
          ) : null}
        </View>

        <View style={styles.group}>
          <Text variant="labelL">Police</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.bleed} accessibilityRole="radiogroup">
            {FONTS.map((f) => (
              <Tile key={f.key} on={f.key === font} label={f.label} onPress={() => update({ font: f.key })}>
                <Text
                  style={{
                    fontFamily: f.title,
                    fontSize: 26,
                    color: color.text.primary,
                  }}
                >
                  Aa
                </Text>
              </Tile>
            ))}
          </ScrollView>
        </View>

        <View style={styles.group}>
          <Text variant="labelL">Coins</Text>
          <View style={styles.row} accessibilityRole="radiogroup">
            {BUTTONS.map((b) => (
              <Tile key={b.key} on={b.key === buttons} label={b.label} wide onPress={() => update({ buttons: b.key })}>
                <View style={[styles.btnSample, { borderRadius: b.radius, backgroundColor: th.palette.ink }]} />
              </Tile>
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <Text variant="labelL">Cartes</Text>
          <View style={styles.row} accessibilityRole="radiogroup">
            {CARDS.map((c) => (
              <Tile key={c.key} on={c.key === cards} label={c.label} wide onPress={() => update({ cards: c.key })}>
                <View style={[styles.btnSample, { borderRadius: 8, backgroundColor: c.key === 'plat' ? th.palette.surface : th.palette.bg, borderWidth: c.key === 'contour' ? 1 : 0, borderColor: th.palette.line }]} />
              </Tile>
            ))}
          </View>
          <Text variant="bodyS" color={color.text.tertiary}>
            {CARDS.find((c) => c.key === cards)?.hint}
          </Text>
        </View>

        <View style={{ gap: space.xs }}>
          <TextField
            label="Slogan"
            value={d.slogan}
            onChangeText={(slogan) => update({ slogan })}
            placeholder="Pièces en lin et wax, cousues à Kinshasa"
            maxLength={SLOGAN_MAX}
            error={tooLong ? `${SLOGAN_MAX} caractères maximum.` : undefined}
          />
          <Text variant="bodyS" color={color.text.tertiary}>
            {d.slogan.length}/{SLOGAN_MAX} · pas de numéro ni de lien
          </Text>
        </View>
      </Content>
      <BottomBar>
        <Button label="Continuer" fill haptic="medium" disabled={tooLong} onPress={() => router.push('/vendeur/premium/vedettes')} />
      </BottomBar>

      <Sheet visible={colors} onClose={() => setColors(false)} title="Ma couleur">
        <Text variant="bodyS" color={color.text.secondary}>
          Elle colore le bouton Suivre et les onglets. Une couleur qui se voit mal sur ta palette n’est pas proposée.
        </Text>
        <View style={styles.colorGrid}>
          {CUSTOM_COLORS.map((c) => {
            const ok = accentReadable(c, th.palette.bg);
            const on = d.customAccent?.toLowerCase() === c.toLowerCase();
            return (
              <PressableScale
                key={c}
                accessibilityRole="radio"
                accessibilityLabel={`Couleur ${c}${ok ? '' : ', peu lisible sur ta palette'}`}
                accessibilityState={{ selected: on, disabled: !ok }}
                disabled={!ok}
                haptic="selection"
                scaleTo={pressScale.icon}
                onPress={() => {
                  update({ customAccent: c });
                  setColors(false);
                }}
                style={[styles.colorRing, on && { borderColor: c }, !ok && { opacity: 0.25 }]}
              >
                <View style={[styles.colorDot, { backgroundColor: c, borderColor: th.palette.line }]}>{on ? <Check size={14} color={textOn(c)} strokeWidth={3} /> : null}</View>
              </PressableScale>
            );
          })}
        </View>
        {d.customAccent ? (
          <Button
            label="Retirer ma couleur"
            variant="ghost"
            leadingIcon={X}
            onPress={() => {
              update({ customAccent: undefined });
              setColors(false);
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function Tile({ on, label, wide, onPress, children }: { on: boolean; label: string; wide?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <PressableScale
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      haptic="selection"
      scaleTo={pressScale.icon}
      onPress={onPress}
      style={[styles.tile, wide && { flex: 1, width: undefined }, on && styles.tileOn]}
    >
      {children}
      <Text variant="labelS" color={on ? color.text.primary : color.text.secondary}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = themed(() => StyleSheet.create({
  preview: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  previewCover: { height: 64, overflow: 'hidden' },
  previewBody: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.md,
    paddingHorizontal: space.md,
    marginTop: -24,
  },
  previewAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewActions: { flexDirection: 'row', gap: space.sm, padding: space.md },
  previewBtn: {
    flex: 1,
    height: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveTag: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: color.bg.surface,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  group: { gap: space.md },
  bleed: { marginHorizontal: -space.screen },
  row: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.screen },
  tile: {
    width: 84,
    minHeight: 76,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
    borderWidth: 1,
    borderColor: color.border.default,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: space.md,
    gap: space.sm,
  },
  tileOn: { borderWidth: 2, borderColor: color.bg.brand },
  swatches: { flexDirection: 'row' },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    marginRight: -4,
  },
  mine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    alignSelf: 'flex-start',
    minHeight: 32,
  },
  btnSample: { width: '100%', height: 26 },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
    paddingVertical: space.md,
  },
  colorRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
