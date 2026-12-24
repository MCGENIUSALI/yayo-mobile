import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { activeScheme, color, setActiveScheme, type ColorScheme } from '@/theme/tokens';

/** US-38 · Apparence : Claire, Sombre ou Système (par défaut). Gardée sur l'appareil, pas sur le compte. */
export type AppearancePreference = 'light' | 'dark' | 'system';

export const APPEARANCE_LABEL: Record<AppearancePreference, string> = { light: 'Claire', dark: 'Sombre', system: 'Système' };

const KEY = 'yayo.appearance';
const isPreference = (v: unknown): v is AppearancePreference => v === 'light' || v === 'dark' || v === 'system';

type Ctx = { preference: AppearancePreference; scheme: ColorScheme; setPreference: (p: AppearancePreference) => void };
const AppearanceContext = createContext<Ctx>({ preference: 'system', scheme: 'light', setPreference: () => undefined });

/** Lecture synchrone sur le web (pas de flash clair avant le premier rendu). */
function readWebPreference(): AppearancePreference | null {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return null;
  try {
    const v = localStorage.getItem(KEY);
    return isPreference(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

/**
 * Choisit la palette (src/theme/tokens.ts) avant le rendu des écrans. `ready` passe à vrai
 * quand le choix enregistré est lu : l'app n'est pas affichée avant, pour ne pas clignoter.
 */
export function AppearanceProvider({ children }: { children: (ready: boolean) => ReactNode }) {
  const system = useColorScheme();
  const [preference, setPref] = useState<AppearancePreference | null>(readWebPreference);

  useEffect(() => {
    if (preference !== null) return;
    AsyncStorage.getItem(KEY)
      .then((v) => setPref(isPreference(v) ? v : 'system'))
      .catch(() => setPref('system'));
  }, [preference]);

  const pref = preference ?? 'system';
  const scheme: ColorScheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  // Avant les enfants : tous les styles lus pendant ce rendu prennent la bonne palette.
  if (activeScheme() !== scheme) setActiveScheme(scheme);

  // Clavier, alertes et menus natifs (iOS / Android) suivent aussi le choix de l'app.
  useEffect(() => {
    if (Platform.OS === 'web' || preference === null) return;
    Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
  }, [preference]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = scheme;
    document.body.style.backgroundColor = color.bg.canvas;
  }, [scheme]);

  const setPreference = useCallback((p: AppearancePreference) => {
    setPref(p);
    void AsyncStorage.setItem(KEY, p).catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ preference: pref, scheme, setPreference }), [pref, scheme, setPreference]);
  return <AppearanceContext.Provider value={value}>{children(preference !== null)}</AppearanceContext.Provider>;
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
