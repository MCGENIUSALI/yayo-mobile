import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { router, SplashScreen, Stack, usePathname } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { authGate } from '@/domain/auth';
import { effectiveMode } from '@/domain/state';
import { isServerMode } from '@/lib/supabase';
import { AppearanceProvider, useAppearance } from '@/store/appearance';
import { AppStoreProvider, useStore } from '@/store/AppStore';
import { useShareCourierPosition } from '@/store/liveTracking';
import { useCourier } from '@/store/useCourier';
import { useGoogleReturn } from '@/store/useGoogleSignIn';
import { AccountGateProvider, clearPendingIntent, runIntent, takePendingIntent } from '@/store/useRequireAccount';
import { color, themed } from '@/theme/tokens';
import { AnimatedSplash, SplashBackdrop } from '@/ui/Auth';
import { ToastProvider } from '@/ui/Feedback';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  return <AppearanceProvider>{(appearanceReady) => <App appearanceReady={appearanceReady} />}</AppearanceProvider>;
}

/**
 * US-38 : quand l'apparence change (réglage ou téléphone en mode Système), la pile
 * d'écrans est remontée avec la nouvelle palette. Sur le web l'adresse ne change pas ;
 * sur téléphone on rouvre l'écran où était la personne.
 */
let lastShownPath: string | null = null;

function App({ appearanceReady }: { appearanceReady: boolean }) {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const ready = (fontsLoaded || !!fontError) && appearanceReady;
  const { scheme } = useAppearance();

  // A1 animé : l'écran natif (fond noir, sans logo) laisse la place à l'intro du logo,
  // qui reste au-dessus de l'app jusqu'à ce que la session soit chargée.
  const [booted, setBooted] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const markBooted = useCallback(() => setBooted(true), []);
  const hideSplash = useCallback(() => setSplashGone(true), []);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ToastProvider>
          <AppStoreProvider fallback={<SplashBackdrop />}>
            <BootSignal onBoot={markBooted} />
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            <AccountGateProvider>
              <RootStack key={scheme} />
              <CourierPositionSharer />
            </AccountGateProvider>
          </AppStoreProvider>
          {!splashGone && <AnimatedSplash ready={booted} onDone={hideSplash} />}
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * US-01 gate: onboarding once, then the buyer app, open to guests (A10).
 * Screens that need an account are behind `signedIn`; an action that needs one
 * asks to sign in (A9) and resumes afterwards. The guards switch screens by
 * themselves when the session changes (sign-in, sign-out, expiry, suspension,
 * deletion), so no screen navigates "into" the app.
 */
/** Lien partagé (produit, boutique, lien de paiement, lien d'un ami) ouvert au premier lancement. */
const SHARED_PATH = /^\/(produit|boutique|p|r)\/[^/]+/;
function openedFromSharedLink(): boolean {
  try {
    const url = Linking.getLinkingURL();
    if (!url) return false;
    const path = (Linking.parse(url).path ?? '').replace(/^\/+/, '');
    return SHARED_PATH.test(`/${path}`);
  } catch {
    return false;
  }
}

/**
 * Suivi en direct (D2, L5, L6) : tant que le livreur a une mission en cours (vers
 * la boutique ou vers le client), son téléphone partage sa position, quel que
 * soit l'écran ouvert. Rien n'est affiché ici.
 */
/** Monté seulement quand la session est chargée : dit au splash qu'il peut s'effacer. */
function BootSignal({ onBoot }: { onBoot: () => void }) {
  useEffect(onBoot, [onBoot]);
  return null;
}

function CourierPositionSharer() {
  const { missions } = useCourier();
  const active = isServerMode() && missions.some((o) => !o.cancellation && (o.delivery === 'picking_up' || o.delivery === 'delivering'));
  useShareCourierPosition(active);
  return null;
}

function RootStack() {
  const { state, dispatch } = useStore();
  // Quelqu'un ouvre le lien d'un produit partagé sur WhatsApp : il voit le produit tout de suite,
  // sans passer par l'introduction (sinon le produit et le lien de l'ami seraient perdus).
  const [shared] = useState(openedFromSharedLink);
  const skipIntro = shared && !state.auth.onboardingDone;
  useEffect(() => {
    if (skipIntro) dispatch({ type: 'auth/onboarded' });
  }, [skipIntro, dispatch]);
  const raw = authGate(state.auth);
  const gate = raw === 'onboarding' && shared ? 'guest' : raw;
  const mode = effectiveMode(state);
  const signedIn = gate === 'app';
  const browsing = gate === 'app' || gate === 'guest';
  useResumeAfterSignIn(gate, state.auth.signedOutReason);
  useGoogleReturn();
  useRestoreAfterSchemeChange();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.bg.canvas },
        animation: 'default',
        gestureEnabled: true,
      }}
    >
      {/* The account's current app decides which tab bar is the root (V12 "Passer en mode acheteur"). */}
      <Stack.Protected guard={browsing && mode === 'buyer'}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && mode === 'seller'}>
        <Stack.Screen name="vendeur/(onglets)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && mode === 'courier'}>
        <Stack.Screen name="livreur/(onglets)" />
      </Stack.Protected>
      {/* Open to guests: discovering never asks for an account. */}
      <Stack.Protected guard={browsing}>
        <Stack.Screen name="produit/[id]" />
        <Stack.Screen name="boutique/[id]" />
        <Stack.Screen name="fil" options={{ animation: 'fade', contentStyle: { backgroundColor: '#000' } }} />
        <Stack.Screen name="aide/index" />
        <Stack.Screen name="compte/apparence" />
        <Stack.Screen name="enregistrements" />
        <Stack.Screen name="favoris" />
        <Stack.Screen name="compte/supprime" options={{ gestureEnabled: false, animation: 'fade' }} />
        {/* Liens publics (produit partagé, lien de parrainage) : ouverts aussi aux invités. */}
        <Stack.Screen name="p/[code]" />
        <Stack.Screen name="r/[code]" />
        <Stack.Screen name="publication/[id]" />
        {/* Retour de Makuta (Redirect URL) : la page relit le paiement, elle ne le croit pas. */}
        <Stack.Screen name="paiement/retour" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="vendeur/creer" />
        <Stack.Screen name="vendeur/verification" />
        <Stack.Screen name="vendeur/statut" options={{ gestureEnabled: false }} />
        <Stack.Screen name="vendeur/notifications" />
        <Stack.Screen name="vendeur/boutique" />
        <Stack.Screen name="vendeur/affiliation" />
        <Stack.Screen name="vendeur/liens/index" />
        <Stack.Screen name="vendeur/liens/nouveau" />
        <Stack.Screen name="vendeur/liens/[code]" />
        <Stack.Screen name="vendeur/premium/index" />
        <Stack.Screen name="vendeur/premium/decouvrir" />
        <Stack.Screen name="vendeur/premium/style" />
        <Stack.Screen name="vendeur/premium/couverture" />
        <Stack.Screen name="vendeur/premium/apparence" />
        <Stack.Screen name="vendeur/premium/vedettes" />
        <Stack.Screen name="vendeur/premium/apercu" />
        <Stack.Screen name="vendeur/premium/payer" />
        <Stack.Screen name="vendeur/premium/site" />
        <Stack.Screen name="vendeur/premium/depart" />
        <Stack.Screen name="vendeur/premium/zero" />
        <Stack.Screen name="vendeur/premium/site-style" />
        <Stack.Screen name="vendeur/premium/site-accueil" />
        <Stack.Screen name="vendeur/premium/site-bloc" />
        <Stack.Screen name="vendeur/premium/site-identite" />
        <Stack.Screen name="vendeur/premium/site-apropos" />
        <Stack.Screen name="vendeur/premium/site-partage" />
        <Stack.Screen name="vendeur/premium/site-apercu" />
        <Stack.Screen name="vendeur/premium/publie" />
        <Stack.Screen name="compte/gains" />
        <Stack.Screen name="admin/index" />
        <Stack.Screen name="vendeur/contenu/nouveau" />
        <Stack.Screen name="vendeur/contenu/[id]" />
        <Stack.Screen name="vendeur/contenu/commentaires/[id]" />
        <Stack.Screen name="vendeur/contenu/masque/[id]" />
        <Stack.Screen name="vendeur/contenu/guide" />
        <Stack.Screen name="vendeur/contenu/performance" />
        <Stack.Screen name="vendeur/contenu/story" />
        <Stack.Screen name="vendeur/collections/index" />
        <Stack.Screen name="vendeur/collections/edition" />
        <Stack.Screen name="vendeur/live/nouveau" />
        <Stack.Screen name="vendeur/live/[id]" options={{ gestureEnabled: false, contentStyle: { backgroundColor: '#000' } }} />
        <Stack.Screen name="vendeur/commande/[id]" />
        <Stack.Screen name="vendeur/remise/[id]" />
        <Stack.Screen name="vendeur/produit/nouveau" />
        <Stack.Screen name="vendeur/produit/[id]" />
        <Stack.Screen name="livreur/inscription" />
        <Stack.Screen name="livreur/documents" />
        <Stack.Screen name="livreur/statut" options={{ gestureEnabled: false }} />
        <Stack.Screen name="livreur/mission/[id]" />
        <Stack.Screen name="livreur/remise/[id]" />
        <Stack.Screen name="livreur/livree/[id]" options={{ gestureEnabled: false, animation: 'fade_from_bottom' }} />
        <Stack.Screen name="livreur/incident/[id]" />
        <Stack.Screen name="panier" />
        <Stack.Screen name="achat/livraison" />
        <Stack.Screen name="achat/carte" />
        <Stack.Screen name="achat/paiement" />
        <Stack.Screen name="achat/validation" options={{ gestureEnabled: false }} />
        {/* Terminal states: no swipe-back into a settled payment. */}
        <Stack.Screen name="achat/confirmee" options={{ gestureEnabled: false, animation: 'fade_from_bottom' }} />
        <Stack.Screen name="achat/echec" options={{ gestureEnabled: false, animation: 'fade_from_bottom' }} />
        <Stack.Screen name="suivi/[id]" />
        <Stack.Screen name="suivi/annuler/[id]" />
        <Stack.Screen name="suivi/litige/[id]" />
        <Stack.Screen name="compte/adresses" />
        <Stack.Screen name="compte/paiement" />
        <Stack.Screen name="compte/adresse" />
        <Stack.Screen name="compte/supprimer" />
        <Stack.Screen name="compte/confirmer-suppression" />
        <Stack.Screen name="aide/discussion" />
      </Stack.Protected>
      <Stack.Protected guard={gate === 'onboarding'}>
        <Stack.Screen name="auth/bienvenue" options={{ animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={gate === 'guest'}>
        <Stack.Screen name="auth/connexion" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="auth/code" />
        <Stack.Screen name="auth/profil" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={gate === 'role'}>
        <Stack.Screen name="auth/role" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={gate === 'blocked'}>
        <Stack.Screen name="auth/suspendu" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}

/** Après un changement d'apparence, rouvre l'écran affiché avant (téléphone ; le web garde l'adresse). */
function useRestoreAfterSchemeChange() {
  const pathname = usePathname();
  // Au montage : la pile vient d'être remontée (nouvelle apparence) si un écran était déjà affiché.
  useEffect(() => {
    const target = lastShownPath;
    if (!target || target === pathname) return;
    const t = setTimeout(() => router.push(target as never), RESUME_DELAY_MS);
    return () => clearTimeout(t);
    // Une seule fois, au montage de la pile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    lastShownPath = pathname;
  }, [pathname]);
}

/** The protected-screen swap resets the stack: the next screen is pushed once it has settled. */
const RESUME_DELAY_MS = 350;

/**
 * - Signed in (guest → app, after A6/A7/A8): resumes the action that asked for an account.
 * - Session ended by expiry or suspension: back to A5, which says why.
 * - Account deleted (D11): D12 · Compte supprimé.
 */
function useResumeAfterSignIn(gate: ReturnType<typeof authGate>, reason: 'expired' | 'suspended' | 'deleted' | undefined) {
  const { dispatch } = useStore();
  const previous = useRef(gate);
  useEffect(() => {
    const from = previous.current;
    previous.current = gate;
    if (from === gate) return;
    if (gate === 'app') {
      const intent = takePendingIntent();
      if (!intent) return;
      const t = setTimeout(() => runIntent(intent, dispatch, true), RESUME_DELAY_MS);
      return () => clearTimeout(t);
    }
    if (gate === 'guest' && from === 'app') {
      clearPendingIntent();
      const target = reason === 'deleted' ? '/compte/supprime' : reason ? '/auth/connexion' : null;
      if (!target) return;
      const t = setTimeout(() => router.push(target), RESUME_DELAY_MS);
      return () => clearTimeout(t);
    }
  }, [gate, reason, dispatch]);
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg.canvas },
}));
