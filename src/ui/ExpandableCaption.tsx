import { useState } from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { color as palette } from '@/theme/tokens';
import { Text } from './Text';

/** Average width of a 14 px Inter character, enough to cut a caption near its last visible line. */
const CHAR_W = 7.3;

/**
 * Where a caption is cut to fit `lines` lines of `width` px, or null when it fits.
 * The same rule on iOS, Android and web (onTextLayout does not exist on web), cut on a word.
 */
export function captionCut(text: string, width: number, lines: number): number | null {
  const perLine = Math.max(12, Math.floor(width / CHAR_W));
  let used = 0;
  let at = 0;
  for (const para of text.split('\n')) {
    const need = Math.max(1, Math.ceil(para.length / perLine));
    if (used + need > lines) {
      // Room left on the remaining lines, minus « … voir plus ».
      const room = (lines - used) * perLine - 12;
      if (room <= 0) return at > 0 ? at - 1 : 0;
      const cut = para.lastIndexOf(' ', room);
      return at + (cut > room / 2 ? cut : room);
    }
    used += need;
    at += para.length + 1;
  }
  return null;
}

/** US-36 · Légende d'une publication : « … voir plus » au-delà de `lines` lignes ; un toucher la déplie, un autre la replie. */
export function ExpandableCaption({
  text,
  width,
  lines = 3,
  color = palette.text.primary,
  moreColor = palette.text.secondary,
  style,
}: {
  text: string;
  /** Width of the text box, in px. */
  width: number;
  lines?: number;
  color?: string;
  moreColor?: string;
  style?: StyleProp<TextStyle>;
}) {
  const [open, setOpen] = useState(false);
  const cut = captionCut(text, width, lines);
  if (cut == null) {
    return (
      <Text variant="bodyM" color={color} style={style}>
        {text}
      </Text>
    );
  }
  // Dépliée : un toucher sur la légende la replie (« voir moins », comme sur Instagram).
  if (open) {
    return (
      <Text variant="bodyM" color={color} style={style} onPress={() => setOpen(false)} suppressHighlighting accessibilityRole="button" accessibilityHint="Replie la légende">
        {text}
      </Text>
    );
  }
  return (
    <Text
      variant="bodyM"
      color={color}
      style={style}
      numberOfLines={lines}
      onPress={() => setOpen(true)}
      // US-39 : pas de zone grisée au toucher (iOS) ; sur le web, -webkit-tap-highlight-color est coupé dans public/index.html.
      suppressHighlighting
      accessibilityRole="button"
      accessibilityLabel={`${text}. Voir plus`}
      accessibilityHint="Affiche toute la légende"
    >
      {`${text.slice(0, cut).trimEnd()}… `}
      <Text variant="labelM" color={moreColor}>
        voir plus
      </Text>
    </Text>
  );
}
