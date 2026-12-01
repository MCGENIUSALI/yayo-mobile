import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Réglages publics de la base (app_settings, via rules()) : lus une fois par lancement. */
export type ServerRules = Record<string, unknown>;

let cache: Promise<ServerRules | null> | null = null;

export function loadRules(): Promise<ServerRules | null> {
  const db = supabase;
  if (!db) return Promise.resolve(null);
  cache ??= Promise.resolve(db.rpc('rules'))
    .then(({ data, error }) => (error ? null : ((data ?? null) as ServerRules | null)))
    .catch(() => null)
    .then((r) => {
      if (!r) cache = null;
      return r;
    });
  return cache;
}

/** null tant que les réglages ne sont pas lus (ou en démo). */
export function useServerRules(): ServerRules | null {
  const [rules, setRules] = useState<ServerRules | null>(null);
  useEffect(() => {
    let live = true;
    void loadRules().then((r) => {
      if (live) setRules(r);
    });
    return () => {
      live = false;
    };
  }, []);
  return rules;
}

/** Le cash est ouvert sauf si la base dit le contraire. */
export const cashOpen = (rules: ServerRules | null) => rules?.cash_enabled !== false;
