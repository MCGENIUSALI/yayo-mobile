import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { detectOperator } from '@/domain/paymentProvider';
import type { MobileMoneyOperator } from '@/domain/types';

/** Numéros Mobile Money enregistrés sur cet appareil (3 au plus, le premier est proposé au paiement). */
export interface SavedNumber {
  digits: string;
  operator: MobileMoneyOperator;
}

const KEY = 'yayo.savedNumbers.v1';
export const MAX_SAVED = 3;

export async function readSaved(): Promise<SavedNumber[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(list)) return [];
    return list
      .map((x) => (x && typeof x === 'object' ? String((x as { digits?: unknown }).digits ?? '') : ''))
      .filter((d) => /^\d{9}$/.test(d))
      .map((d) => ({ digits: d, operator: detectOperator(d) }))
      .filter((n): n is SavedNumber => !!n.operator)
      .slice(0, MAX_SAVED);
  } catch {
    return [];
  }
}

async function write(list: SavedNumber[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* stockage indisponible : la liste reste vide au prochain lancement */
  }
}

/** Ajoute en tête (ou remonte) un numéro valide ; renvoie un message d'erreur sinon. */
export async function addSaved(digits: string): Promise<string | null> {
  const d = digits.replace(/\D/g, '');
  if (d.length !== 9) return 'Saisis un numéro à 9 chiffres.';
  const operator = detectOperator(d);
  if (!operator) return 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.';
  const list = await readSaved();
  await write([{ digits: d, operator }, ...list.filter((n) => n.digits !== d)].slice(0, MAX_SAVED));
  return null;
}

export async function removeSaved(digits: string): Promise<void> {
  await write((await readSaved()).filter((n) => n.digits !== digits));
}

export function useSavedNumbers() {
  const [list, setList] = useState<SavedNumber[]>([]);
  const reload = useCallback(() => void readSaved().then(setList), []);
  useEffect(reload, [reload]);
  return { list, reload };
}
