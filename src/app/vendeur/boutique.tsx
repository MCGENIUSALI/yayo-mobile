import { router } from 'expo-router';
import { CircleHelp, LayoutList, Palette, Sparkles, Clock, Eye, Gift, Link2, LogOut, MapPin, ReceiptText, ShieldCheck, ShoppingBag, Store, Wallet } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { shops } from '@/domain/catalog';
import { formatDay } from '@/domain/format';
import { inDays, onDay, premiumPhase } from '@/domain/premium';
import { detectOperator } from '@/domain/paymentProvider';
import { maskPhone } from '@/domain/seller';
import { isServerMode } from '@/lib/supabase';
import { affiliationOpen } from '@/store/serverAffiliate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TEMPLATES } from '@/domain/shopTemplates';
import { hideLook, premiumOpen, useLookDraft, type LookDraft } from '@/store/serverLook';
import { useServerRules } from '@/store/serverRules';
import { useSeller, useSellerActions } from '@/store/useSeller';
import { useSwitchMode } from '@/store/useSwitchMode';
import { color, radius, space, themed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Avatar, Rating } from '@/ui/Commerce';
import { Alert, useToast } from '@/ui/Feedback';
import { TextField } from '@/ui/Form';
import { haptic } from '@/ui/Pressable';
import { AppearanceRow, EmptyState, MenuGroup, MenuRow } from '@/ui/Seller';
import { Sheet } from '@/ui/Sheet';
import { Badge } from '@/ui/Status';
import { Text } from '@/ui/Text';
import { TopAppBar } from '@/ui/TopAppBar';


const validatedLabel = (iso: string) => {
  const d = formatDay(iso);
  return d === 'Aujourd’hui' || d === 'Hier' ? `Validée ${d.toLowerCase()}` : `Validée le ${d}`;
};

const P0_SEEN = 'yayo.premium.p0-seen';

/** Ligne « Apparence · Premium » : où en est l'apparence publiée. */
function lookStatus(l: LookDraft | null): string {
  if (l?.pending && (l.pending.banner || l.pending.logo || l.pending.storyPhoto)) return 'Images en vérification par YA YO';
  if (l?.rejectedAt) return 'Images refusées : choisis-en d’autres';
  const t = l?.template ? TEMPLATES.find((x) => x.key === l.template)?.label : undefined;
  return t ? `Template ${t} · couverture, rubriques` : 'Template, couverture, style, rubriques';
}

/** V12 · Ma boutique (opened from the Tableau since « Contenus » took its tab, US-26). */
export default function MyShop() {
  const { shop, dispatch, state } = useSeller();
  const toast = useToast();
  const switchTo = useSwitchMode();
  const [payout, setPayout] = useState<string | null>(null);
  const [hours, setHours] = useState<string | null>(null);
  const actions = useSellerActions();
  const rules = useServerRules();
  const affiliation = isServerMode() && affiliationOpen(rules);
  const publicShop = shop && shop.status === 'verified' ? shops[shop.shopId] : undefined;
  // US-33 : ligne « Apparence · Premium » pour les boutiques validées, quand YA YO ouvre l'offre ou si la boutique est déjà Premium.
  const [look] = useLookDraft();
  const premium = look.status === 'ready' && look.mine.active;
  // US-33d : SV24 (se termine dans 3 jours ou moins), SV26 (terminé, apparence standard).
  const phase = premiumPhase(look.status === 'ready' ? look.mine.premiumUntil : null);
  const ending = premium && phase.kind === 'ending' ? phase : null;
  const expired = !premium && phase.kind === 'expired' ? phase : null;
  const showPremium = isServerMode() && shop?.status === 'verified' && (premium || premiumOpen(rules));
  // US-33b · P0 : montré une fois, au premier passage, aux boutiques qui peuvent essayer Premium.
  const canTry = showPremium && !premium && look.status === 'ready' && look.mine.eligible === true;
  useEffect(() => {
    if (!canTry) return;
    void AsyncStorage.getItem(P0_SEEN)
      .then((seen) => {
        if (seen) return;
        void AsyncStorage.setItem(P0_SEEN, '1');
        router.push('/vendeur/premium/decouvrir');
      })
      .catch(() => undefined);
  }, [canTry]);

  const header = <TopAppBar title="Ma boutique" />;

  const account = (
    <MenuGroup title="Compte">
      {shop && shop.status !== 'draft' ? (
        <MenuRow
          icon={ShieldCheck}
          title="Vérification d’identité"
          subtitle={shop.status === 'verified' && shop.verifiedAt ? validatedLabel(shop.verifiedAt) : 'En cours de validation'}
          onPress={() => router.push('/vendeur/statut')}
        />
      ) : null}
      <AppearanceRow />
      <MenuRow icon={CircleHelp} title="Centre d’aide vendeur" onPress={() => toast('Le centre d’aide sera branché avec le serveur YA YO.')} />
      <MenuRow icon={ShoppingBag} title="Passer en mode acheteur" onPress={() => switchTo('buyer', '/')} />
      <MenuRow icon={LogOut} title="Se déconnecter" onPress={() => dispatch({ type: 'auth/signOut' })} />
    </MenuGroup>
  );

  if (!shop) {
    return (
      <View style={styles.screen}>
        {header}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <EmptyState icon={Store} title="Pas encore de boutique" body="Ouvre ta boutique pour vendre sur YA YO." action={<Button label="Ouvrir ma boutique" onPress={() => router.push('/vendeur/creer')} />} />
          {account}
        </ScrollView>
      </View>
    );
  }

  const operator = shop.kyc ? detectOperator(shop.kyc.payoutPhone.slice(4)) : null;
  const p = shop.profile;

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.row}>
            <Avatar initials={(publicShop?.initials ?? p.name.slice(0, 2)).toUpperCase()} verified={shop.status === 'verified'} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="h4" numberOfLines={1}>
                {p.name}
              </Text>
              {publicShop?.rating ? <Rating value={publicShop.rating} count={publicShop.reviews} /> : <Text variant="bodyS" color={color.text.secondary}>{p.category}</Text>}
            </View>
          </View>
          <View style={styles.badges}>
            {shop.status === 'verified' ? <Badge label="Identité vérifiée" icon={ShieldCheck} tone="success" /> : <Badge label={shop.status === 'submitted' ? 'Vérification en cours' : 'Vérification à faire'} icon={Clock} tone="warning" />}
            <Badge label={p.commune} icon={MapPin} />
          </View>
          <Button
            label="Voir ma boutique comme un client"
            variant="outline"
            size="M"
            leadingIcon={Eye}
            onPress={() =>
              publicShop
                ? router.push({ pathname: '/boutique/[id]', params: { id: publicShop.id } })
                : toast(shop.status === 'verified' ? 'Ta page boutique sera en ligne avec le serveur YA YO.' : 'Ta page boutique sera visible après la validation.')
            }
            fill
          />
        </View>

        <MenuGroup title="Boutique">
          <MenuRow icon={Store} title="Informations et logo" subtitle="Nom, catégorie, logo" onPress={() => router.push({ pathname: '/vendeur/creer', params: { edition: '1' } })} />
          <MenuRow icon={MapPin} title="Adresse de collecte" subtitle={p.pickupAddress} onPress={() => router.push({ pathname: '/vendeur/creer', params: { edition: '1' } })} />
          <MenuRow icon={Clock} title="Horaires de préparation" subtitle={p.hours} onPress={() => setHours(shop?.profile.hours ?? '')} />
        </MenuGroup>

        {showPremium ? (
          <MenuGroup
            title="Premium"
            lead={
              ending ? (
                <Alert
                  tone="warning"
                  icon={Clock}
                  title={`Ton Premium se termine ${inDays(ending.daysLeft)}`}
                  body={`${onDay(ending.until) === 'aujourd’hui' ? 'Renouvelle aujourd’hui' : `Renouvelle avant ${onDay(ending.until)}`} pour garder ton mini-site. Sinon ta boutique reprend l’apparence standard ; tes produits restent en ligne.`}
                />
              ) : expired ? (
                <>
                  <Alert
                    tone="info"
                    title={`Premium terminé ${onDay(expired.until)}`}
                    body="Ta boutique a repris l’apparence standard. Tes produits, avis et commandes restent en ligne ; tes réglages sont gardés."
                  />
                  <Button label="Renouveler Premium" haptic="medium" fill onPress={() => router.push('/vendeur/premium/payer')} />
                </>
              ) : null
            }
          >
            {ending ? (
              <MenuRow icon={Wallet} title="Renouveler Premium" subtitle={`Se termine ${onDay(ending.until)} · ${inDays(ending.daysLeft)}`} onPress={() => router.push('/vendeur/premium/payer')} />
            ) : null}
            <MenuRow
              icon={Sparkles}
              title="Apparence · Premium"
              subtitle={premium ? lookStatus(look.status === 'ready' ? look.mine.look : null) : expired ? 'Tes réglages reviennent dès le paiement' : 'Ta boutique, ton style'}
              onPress={() => router.push(premium ? '/vendeur/premium/site' : expired ? '/vendeur/premium/payer' : '/vendeur/premium/decouvrir')}
            />
            {premium && !ending && look.status === 'ready' && look.mine.premiumUntil ? (
              <MenuRow icon={Wallet} title="Renouveler Premium" subtitle={`Actif jusqu’au ${formatDay(look.mine.premiumUntil)}`} onPress={() => router.push('/vendeur/premium/payer')} />
            ) : null}
            {premium ? <MenuRow icon={Palette} title="Ton style" subtitle="Palette, police, boutons, slogan" onPress={() => router.push('/vendeur/premium/apparence')} /> : null}
            {premium ? <MenuRow icon={LayoutList} title="Rubriques et vedettes" subtitle="Ordre, drop, histoire, horaires" onPress={() => router.push('/vendeur/premium/vedettes')} /> : null}
            {premium && look.status === 'ready' && look.mine.look?.visible ? (
              <MenuRow
                icon={Store}
                title="Revenir à l’apparence standard"
                subtitle="Tes réglages restent gardés"
                onPress={() =>
                  void hideLook().then((r) => toast(r.ok ? 'Ta boutique a repris l’apparence standard.' : r.message, r.ok ? 'success' : 'danger'))
                }
              />
            ) : null}
          </MenuGroup>
        ) : null}

        <MenuGroup title="Paiements">
          <MenuRow icon={Link2} title="Mes liens de paiement" subtitle="Vendre sur WhatsApp avec un lien" onPress={() => router.push('/vendeur/liens')} />
          {affiliation ? <MenuRow icon={Gift} title="Affiliation" subtitle="Les clients qui partagent tes produits" onPress={() => router.push('/vendeur/affiliation')} /> : null}
          <MenuRow
            icon={Wallet}
            title="Compte de virement"
            subtitle={shop.kyc ? `${operator ?? 'Mobile Money'} · ${maskPhone(shop.kyc.payoutPhone)}` : 'À renseigner avec la vérification'}
            onPress={() => (shop.kyc ? setPayout('') : router.push('/vendeur/verification'))}
          />
          <MenuRow icon={ReceiptText} title="Factures et relevés" onPress={() => toast('Les relevés mensuels arriveront avec le serveur YA YO.')} />
        </MenuGroup>

        {account}
      </ScrollView>

      <Sheet
        visible={payout !== null}
        onClose={() => setPayout(null)}
        title="Compte de virement"
        footer={
          <Button
            label="Enregistrer"
            haptic="medium"
            onPress={() => {
              dispatch({ type: 'seller/setPayout', phone: payout ?? '' });
              haptic('success');
              setPayout(null);
              toast('Compte de virement mis à jour.', 'success');
            }}
            disabled={(payout ?? '').replace(/\D/g, '').length !== 9 || !detectOperator((payout ?? '').replace(/\D/g, ''))}
            fill
          />
        }
      >
        <Text variant="bodyM" color={color.text.secondary}>
          Actuel : {shop.kyc ? `${operator} · ${maskPhone(shop.kyc.payoutPhone)}` : '—'}
        </Text>
        <TextField label="Nouveau numéro Mobile Money" prefix="phone-cd" value={payout ?? ''} onChangeText={setPayout} keyboardType="phone-pad" inputMode="tel" placeholder="81 234 5678" maxLength={12} />
        {state.lastError?.code === 'INVALID_PHONE' ? (
          <Text variant="bodyS" color={color.text.danger}>
            {state.lastError.message}
          </Text>
        ) : null}
      </Sheet>

      <Sheet
        visible={hours !== null}
        onClose={() => setHours(null)}
        title="Horaires de préparation"
        footer={
          <Button
            label="Enregistrer"
            haptic="medium"
            disabled={!shop || (hours ?? '').trim().length < 3}
            onPress={async () => {
              if (!shop) return;
              const r = await actions.saveProfile({ ...shop.profile, hours: (hours ?? '').trim() });
              if (r.ok) {
                haptic('success');
                setHours(null);
                toast('Horaires mis à jour.', 'success');
              } else toast(r.message, 'danger');
            }}
            fill
          />
        }
      >
        <Text variant="bodyM" color={color.text.secondary}>
          Les livreurs passent collecter pendant ces horaires.
        </Text>
        <TextField label="Horaires" value={hours ?? ''} onChangeText={setHours} placeholder="Lun–Sam, 8h–18h" maxLength={80} />
      </Sheet>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg.canvas },
  content: { padding: space.screen, paddingTop: space.sm, gap: space.xl },
  card: { backgroundColor: color.bg.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  badges: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
}));
