import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { isServerMode, supabase } from '@/lib/supabase';
import { useStore } from '@/store/AppStore';
import { finishGoogle, signInWithGoogle, type GoogleResult } from '@/store/serverAuth';
import { useToast } from '@/ui/Feedback';
import { haptic } from '@/ui/Pressable';

const DEMO = 'La connexion Google arrive avec le serveur YA YO. Utilise ton numéro ou ton e-mail.';

/** Le compte Google est prouvé : session ouverte, ou A7 si le profil reste à créer. */
function useApplyGoogle() {
  const { dispatch } = useStore();
  const toast = useToast();
  return useCallback(
    (r: GoogleResult, delayMs = 0) => {
      if (!r.ok) {
        if (r.message) {
          haptic('warning');
          toast(r.message, 'danger');
        }
        return;
      }
      haptic('success');
      dispatch({
        type: 'auth/serverVerified',
        userId: r.userId,
        account: r.account,
        at: new Date().toISOString(),
        via: { kind: 'email', target: r.email, name: r.name },
      });
      // Signed in or blocked: the root navigator switches screens by itself.
      if (!r.account) setTimeout(() => router.push('/auth/profil'), delayMs);
    },
    [dispatch, toast],
  );
}

/** Bouton « Continuer avec Google » (A5 et feuille A9). */
export function useGoogleSignIn(): { start: () => void; busy: boolean } {
  const toast = useToast();
  const apply = useApplyGoogle();
  const [busy, setBusy] = useState(false);
  const start = useCallback(() => {
    if (!isServerMode()) {
      toast(DEMO);
      return;
    }
    if (busy) return;
    setBusy(true);
    const web = Platform.OS === 'web';
    // Web : retour sur la page où l'on était (le produit, la connexion…). Téléphone : yayo:// (exp:// dans Expo Go).
    const returnTo = web ? `${window.location.origin}${window.location.pathname}` : Linking.createURL('');
    void signInWithGoogle(returnTo, web ? null : (url, back) => WebBrowser.openAuthSessionAsync(url, back)).then((r) => {
      // Web : la page part chez Google, le bouton reste occupé jusque-là.
      if (!r.ok && r.code === 'REDIRECTING') return;
      setBusy(false);
      apply(r);
    });
  }, [busy, toast, apply]);
  return { start, busy };
}

/** Web : la page revient de Google avec les jetons dans l'adresse ; on ouvre la session une fois, puis on nettoie l'adresse. */
export function useGoogleReturn(): void {
  const apply = useApplyGoogle();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || Platform.OS !== 'web' || !supabase || typeof window === 'undefined') return;
    done.current = true;
    const url = window.location.href;
    if (!/[#&?](access_token|code|error)=/.test(url)) return;
    window.history.replaceState(null, '', window.location.pathname);
    // Le routeur garde les paramètres de la page : on les retire aussi chez lui, pour qu'un rechargement ne rejoue rien.
    const keys = ['code', 'error', 'error_code', 'error_description', 'state'];
    setTimeout(() => router.setParams(Object.fromEntries(keys.map((k) => [k, undefined]))), 0);
    // Le changement d'écran attend que les écrans protégés aient basculé.
    void finishGoogle(url).then((r) => r && apply(r, 350));
  }, [apply]);
}
