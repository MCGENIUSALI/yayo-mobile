import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { setUsdRate, type UsdRate } from '@/domain/money';

/**
 * Taux du jour de la Banque Centrale du Congo pour « ≈ … $ » sous les prix.
 * Le serveur le relit sur www.bcc.cd plusieurs fois par jour (fonction bcc-rate → table fx_rates) ;
 * l'app lit la ligne la plus récente avec le catalogue et la garde pour le lancement suivant.
 */
const CACHE_KEY = 'yayo.usdRate';

/** Dernier taux gardé sur le téléphone (avant toute lecture réseau). */
export async function restoreUsdRate(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    return setUsdRate(JSON.parse(raw) as UsdRate);
  } catch {
    return false;
  }
}

/** Lit le dernier taux BCC du serveur ; garde le taux en place si la lecture échoue. */
export async function loadUsdRate(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.from('fx_rates').select('rate_date, cdf_per_usd').order('rate_date', { ascending: false }).limit(1).maybeSingle();
    if (error || !data) return false;
    const rate: UsdRate = { cdfPerUsd: Number(data.cdf_per_usd), date: String(data.rate_date) };
    const changed = setUsdRate(rate);
    if (changed) void AsyncStorage.setItem(CACHE_KEY, JSON.stringify(rate));
    return changed;
  } catch {
    return false;
  }
}
