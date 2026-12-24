import { router } from 'expo-router';
import { Image } from 'expo-image';
import { ArrowDown, ArrowUp, BookOpen, Clock, Hourglass, ImagePlus, LayoutGrid, Lock, MessageSquareText, Minus, Plus, Star, X, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { products } from '@/domain/catalog';
import { formatDayTime } from '@/domain/format';
import { dropDate } from '@/domain/shopTemplates';
import { useStore } from '@/store/AppStore';
import { DROP_TITLE_MAX, FEATURED_MAX, HOURS_MAX, moveSection, SECTION_LABEL, STORY_MAX, toggleFeatured, useLookDraft, type LookDraft, type SectionKey } from '@/store/serverLook';
import { useSeller } from '@/store/useSeller';
import { pressScale } from '@/theme/motion';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { ProductImage } from '@/ui/Commerce';
import { useToast } from '@/ui/Feedback';
import { Chip, TextField } from '@/ui/Form';
import { BottomBar, Content, Screen } from '@/ui/Layout';
import { premiumGate } from '@/ui/PremiumGate';
import { PressableScale } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { LookSteps } from '@/ui/ShopLook';
import { ProductTag } from '@/ui/Social';
import { PICK_ERROR, pickPhoto } from '@/ui/pickPhoto';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';

const ICON: Record<SectionKey, LucideIcon> = {
  featured: Star,
  collections: LayoutGrid,
  reviews: MessageSquareText,
  drop: Hourglass,
  story: BookOpen,
  hours: Clock,
};
type Editing = 'drop' | 'story' | 'hours' | null;
const HOURS = [10, 14, 18];

/** P4 · Tes rubriques (US-33b) : ordre, rubriques affichées, 3 vedettes ; « Tous les produits » toujours en dernier. */
export default function LookSections() {
  const toast = useToast();
  const { shop } = useSeller();
  const { state } = useStore();
  const [mine, d, update] = useLookDraft();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const online = useMemo(() => Object.values(products).filter((p) => p.shopId === shop?.shopId), [shop?.shopId]);
  const gate = premiumGate(mine, 'Tes rubriques');
  if (gate) return gate;

  const featured = d.featured.filter((id) => products[id]);
  const collections = Object.values(state.content.collections).filter((c) => c.shopId === shop?.shopId && c.status === 'published');
  const filled: Record<SectionKey, boolean> = {
    featured: true,
    collections: true,
    reviews: true,
    drop: !!(d.dropTitle.trim() && d.dropAt && new Date(d.dropAt) > new Date()),
    story: !!d.storyText.trim(),
    hours: !!d.hoursText.trim(),
  };
  const subtitle: Record<SectionKey, string> = {
    featured: `${FEATURED_MAX} produits maximum · ${featured.length}/${FEATURED_MAX} choisis`,
    collections: collections.length
      ? collections
          .map((c) => c.name)
          .slice(0, 3)
          .join(', ')
      : 'Aucune collection publiée',
    reviews: 'Les 10 derniers avis, notés après livraison',
    drop: filled.drop ? `${d.dropTitle.trim()} · ${formatDayTime(d.dropAt!)}` : 'Compte à rebours avant une nouvelle collection',
    story: filled.story ? d.storyText.trim() : 'Texte court + 1 photo (vérifiés par YA YO)',
    hours: filled.hours ? d.hoursText.trim() : 'Communes servies et délais',
  };
  const toggle = (k: SectionKey, on: boolean) => {
    if (on && !filled[k] && (k === 'drop' || k === 'story' || k === 'hours')) return setEditing(k);
    update({ hidden: on ? d.hidden.filter((x) => x !== k) : [...d.hidden, k] });
  };
  const show = (k: SectionKey) => update({ hidden: d.hidden.filter((x) => x !== k) });

  return (
    <Screen>
      <TopAppBar title="Tes rubriques" />
      <LookSteps step={4} />
      <Content gap={space.lg} top={space.sm}>
        <Text variant="bodyM" color={color.text.secondary}>
          Change l’ordre avec les flèches. Active seulement ce que tu veux montrer.
        </Text>
        <View style={{ gap: space.sm }}>
          {d.sections.map((k, i) => {
            const Icon = ICON[k];
            const on = !d.hidden.includes(k) && filled[k];
            const editable = k === 'drop' || k === 'story' || k === 'hours';
            return (
              <View key={k} style={styles.section}>
                <View style={styles.movers}>
                  <Mover label={`Monter ${SECTION_LABEL[k]}`} icon={ArrowUp} disabled={i === 0} onPress={() => update({ sections: moveSection(d.sections, k, -1) })} />
                  <Mover label={`Descendre ${SECTION_LABEL[k]}`} icon={ArrowDown} disabled={i === d.sections.length - 1} onPress={() => update({ sections: moveSection(d.sections, k, 1) })} />
                </View>
                <Icon size={20} color={color.icon.primary} strokeWidth={2} />
                <PressableScale
                  accessibilityRole={editable ? 'button' : undefined}
                  accessibilityLabel={editable ? `Modifier ${SECTION_LABEL[k]}` : undefined}
                  disabled={!editable}
                  onPress={() => setEditing(k as Editing)}
                  scaleTo={pressScale.card}
                  style={{ flex: 1, gap: 2 }}
                >
                  <Text variant="labelM">{SECTION_LABEL[k]}</Text>
                  <Text variant="bodyS" color={color.text.secondary} numberOfLines={2}>
                    {subtitle[k]}
                  </Text>
                  {editable ? (
                    <Text variant="labelS" color={color.text.accent}>
                      {filled[k] ? 'Modifier' : 'Remplir'}
                    </Text>
                  ) : null}
                </PressableScale>
                <Switch
                  accessibilityLabel={`Afficher ${SECTION_LABEL[k]}`}
                  value={on}
                  onValueChange={(v) => toggle(k, v)}
                  trackColor={{
                    false: color.border.strong,
                    true: color.bg.success,
                  }}
                  thumbColor={color.bg.surface}
                />
              </View>
            );
          })}
          <View style={[styles.section, styles.locked]}>
            <Lock size={18} color={color.icon.secondary} strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text variant="labelM">Tous les produits</Text>
              <Text variant="bodyS" color={color.text.secondary}>
                Toujours visible, en dernier
              </Text>
            </View>
          </View>
        </View>

        <View style={{ gap: space.md }}>
          <Text variant="labelL">Choisir mes {FEATURED_MAX} vedettes</Text>
          <View style={styles.thumbs}>
            {featured.map((id, i) => (
              <PressableScale
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`Retirer ${products[id]!.name} des vedettes`}
                onPress={() => update({ featured: featured.filter((x) => x !== id) })}
                scaleTo={pressScale.icon}
              >
                <ProductImage product={products[id]!} size={64} rounded={radius.md} />
                <View style={styles.num}>
                  <Text variant="labelS" color={color.text.inverse}>
                    {i + 1}
                  </Text>
                </View>
              </PressableScale>
            ))}
            {featured.length < FEATURED_MAX ? (
              <PressableScale accessibilityRole="button" accessibilityLabel="Ajouter une vedette" onPress={() => setPicking(true)} scaleTo={pressScale.icon} style={styles.add}>
                <Plus size={22} color={color.icon.secondary} strokeWidth={2} />
              </PressableScale>
            ) : null}
          </View>
          <Text variant="bodyS" color={color.text.secondary}>
            Touche une vedette pour la retirer.
          </Text>
        </View>
      </Content>
      <BottomBar>
        <Button label="Voir l’aperçu" fill haptic="medium" onPress={() => router.push('/vendeur/premium/apercu')} />
      </BottomBar>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="Ajouter une vedette">
        {online.filter((p) => !featured.includes(p.id)).length === 0 ? (
          <Text variant="bodyM" color={color.text.secondary}>
            Aucun autre produit en ligne.
          </Text>
        ) : null}
        {online
          .filter((p) => !featured.includes(p.id))
          .map((p) => (
            <ProductTag
              key={p.id}
              productId={p.id}
              tone="light"
              actionLabel="Choisir"
              onAdd={() => {
                update({ featured: toggleFeatured(featured, p.id) });
                setPicking(false);
              }}
            />
          ))}
      </Sheet>

      {editing === 'drop' ? <DropSheet visible d={d} update={update} onClose={() => setEditing(null)} onDone={() => show('drop')} /> : null}
      {editing === 'story' ? (
        <TextSheet
          visible
          title="Notre histoire"
          value={d.storyText}
          max={STORY_MAX}
          placeholder="Atelier familial à Kinshasa depuis 2009…"
          onClose={() => setEditing(null)}
          onSave={(storyText) => {
            update({ storyText });
            if (storyText.trim()) show('story');
          }}
          photo={d.storyPhoto}
          onPhoto={async () => {
            const r = await pickPhoto('library');
            if (r.ok) update({ storyPhoto: r.uri });
            else if (PICK_ERROR[r.reason]) toast(PICK_ERROR[r.reason]!, 'danger');
          }}
          onRemovePhoto={() => update({ storyPhoto: undefined })}
        />
      ) : null}
      {editing === 'hours' ? (
        <TextSheet
          visible
          title="Horaires et zones de livraison"
          value={d.hoursText}
          max={HOURS_MAX}
          placeholder="Lun–sam 9 h–18 h · Gombe, Limete, Ngaliema"
          onClose={() => setEditing(null)}
          onSave={(hoursText) => {
            update({ hoursText });
            if (hoursText.trim()) show('hours');
          }}
        />
      ) : null}
    </Screen>
  );
}

function DropSheet({ visible, d, update, onClose, onDone }: { visible: boolean; d: LookDraft; update: (p: Partial<LookDraft>) => void; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(d.dropTitle);
  const [days, setDays] = useState(() => (d.dropAt ? Math.min(90, Math.max(1, Math.round((new Date(d.dropAt).getTime() - Date.now()) / 86400000))) : 7));
  const [hour, setHour] = useState(d.dropAt ? new Date(d.dropAt).getHours() : 18);
  const at = dropDate(days, HOURS.includes(hour) ? hour : 18);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Drop à venir"
      footer={
        <Button
          label="Enregistrer"
          fill
          disabled={!title.trim() || title.length > DROP_TITLE_MAX}
          onPress={() => {
            update({ dropTitle: title.trim(), dropAt: at });
            onDone();
            onClose();
          }}
        />
      }
    >
      <TextField label="Nom du drop" value={title} onChangeText={setTitle} placeholder="Collection d’été" maxLength={DROP_TITLE_MAX} />
      <Text variant="labelM">Dans combien de jours ?</Text>
      <View style={styles.stepper}>
        <Mover label="Un jour de moins" icon={Minus} disabled={days <= 1} onPress={() => setDays(days - 1)} />
        <Text variant="h4" style={{ minWidth: 96, textAlign: 'center' }}>
          {days} jour{days > 1 ? 's' : ''}
        </Text>
        <Mover label="Un jour de plus" icon={Plus} disabled={days >= 90} onPress={() => setDays(days + 1)} />
      </View>
      <View style={styles.chips}>
        {HOURS.map((h) => (
          <Chip key={h} label={`${h} h`} selected={hour === h} onPress={() => setHour(h)} />
        ))}
      </View>
      <Text variant="bodyS" color={color.text.secondary}>
        {`Le ${formatDayTime(at)}. Le compte à rebours disparaît après le drop.`}
      </Text>
    </Sheet>
  );
}

function TextSheet({
  visible,
  title,
  value,
  max,
  placeholder,
  onClose,
  onSave,
  photo,
  onPhoto,
  onRemovePhoto,
}: {
  visible: boolean;
  title: string;
  value: string;
  max: number;
  placeholder: string;
  onClose: () => void;
  onSave: (v: string) => void;
  photo?: string;
  onPhoto?: () => void;
  onRemovePhoto?: () => void;
}) {
  const [text, setText] = useState(value);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          label="Enregistrer"
          fill
          disabled={text.length > max}
          onPress={() => {
            onSave(text);
            onClose();
          }}
        />
      }
    >
      <TextField label={title} value={text} onChangeText={setText} placeholder={placeholder} maxLength={max} multiline />
      <Text variant="bodyS" color={color.text.tertiary}>
        {text.length}/{max} · pas de numéro ni de lien : les échanges passent par YA YO
      </Text>
      {onPhoto ? (
        <View style={styles.photoRow}>
          {photo ? <Image source={photo} style={styles.photo} contentFit="cover" /> : null}
          <Button label={photo ? 'Changer la photo' : 'Ajouter une photo'} variant="outline" size="S" leadingIcon={ImagePlus} onPress={onPhoto} />
          {photo ? <Button label="Retirer" variant="ghost" size="S" leadingIcon={X} onPress={onRemovePhoto} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function Mover({ label, icon: Icon, disabled, onPress }: { label: string; icon: LucideIcon; disabled: boolean; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} haptic="selection" style={styles.mover}>
      <Icon size={18} color={disabled ? color.icon.disabled : color.icon.secondary} strokeWidth={2} />
    </PressableScale>
  );
}

const styles = themed(() => StyleSheet.create({
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.bg.surface,
  },
  locked: {
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.bg.canvas,
  },
  movers: { gap: 2 },
  mover: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbs: { flexDirection: 'row', gap: space.md },
  num: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: color.bg.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: color.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
  },
  chips: { flexDirection: 'row', gap: space.sm, justifyContent: 'center' },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    flexWrap: 'wrap',
  },
  photo: { width: 56, height: 56, borderRadius: radius.md },
}));
