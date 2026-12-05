import { useEffect, useState } from 'react';
import { communeNames } from '@/domain/kinshasa';
import { supabase } from '@/lib/supabase';

/*
 * Communes proposées à l'inscription, aux adresses, aux boutiques et aux livreurs.
 * Servies par le serveur YA YO (table public.communes, la même que pour le calcul
 * de la livraison) ; la liste intégrée à l'app prend le relais hors ligne ou en démo.
 */
let cached: string[] | null = null;
let pending: Promise<string[] | null> | null = null;

function fetchCommunes(): Promise<string[] | null> {
  if (!supabase) return Promise.resolve(null);
  pending ??= Promise.resolve(supabase.from('communes').select('name').eq('city', 'Kinshasa').order('name'))
    .then(({ data, error }) => {
      const names = !error && Array.isArray(data) ? (data as { name: string }[]).map((r) => r.name) : [];
      // Only a complete list replaces the built-in one (the table may not exist yet).
      cached = names.length >= communeNames.length ? names : null;
      return cached;
    })
    .catch(() => null)
    .finally(() => {
      pending = null;
    });
  return pending;
}

export function useCommunes(): string[] {
  const [list, setList] = useState<string[]>(cached ?? communeNames);
  useEffect(() => {
    if (cached) return;
    let live = true;
    void fetchCommunes().then((names) => {
      if (live && names) setList(names);
    });
    return () => {
      live = false;
    };
  }, []);
  return list;
}
