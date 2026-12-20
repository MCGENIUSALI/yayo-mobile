import type { FC } from './types';

/**
 * Taux FC → USD de l'équivalent « ≈ … $ » : cours indicatif du jour de la Banque Centrale du Congo,
 * lu chaque jour par le serveur (table fx_rates) puis par l'app (src/store/usdRate.ts).
 * Valeur de départ = dernier cours BCC connu à l'écriture (21/12/2026), utilisée tant que l'app
 * n'a rien pu lire (mode démo, premier lancement sans réseau).
 */
export interface UsdRate {
  cdfPerUsd: number;
  /** Jour de valeur du cours BCC (AAAA-MM-JJ). */
  date: string;
}

export const DEFAULT_USD_RATE: UsdRate = { cdfPerUsd: 2267, date: '2026-12-21' };

let current: UsdRate = DEFAULT_USD_RATE;

export function getUsdRate(): UsdRate {
  return current;
}

/** Remplace le taux si la valeur est plausible ; renvoie true si elle a changé. */
export function setUsdRate(next: UsdRate): boolean {
  if (!Number.isFinite(next.cdfPerUsd) || next.cdfPerUsd < 500 || next.cdfPerUsd > 20000) return false;
  const changed = next.cdfPerUsd !== current.cdfPerUsd || next.date !== current.date;
  current = { cdfPerUsd: next.cdfPerUsd, date: next.date };
  return changed;
}

const NBSP = ' ';

/** 520000 → "520 000 FC" (French thousands separator, non-breaking). */
export function formatFC(amount: FC): string {
  const sign = amount < 0 ? '− ' : '';
  const digits = Math.round(Math.abs(amount)).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped}${NBSP}FC`;
}

export function toUSD(amount: FC): number {
  return Math.round(amount / current.cdfPerUsd);
}

/** 520000 → "≈ 229 $" (taux BCC 2 267) */
export function formatUSD(amount: FC): string {
  return `≈${NBSP}${toUSD(amount)}${NBSP}$`;
}
