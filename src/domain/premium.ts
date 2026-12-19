import { formatDay } from './format';

// US-33d · Renouveler Premium et fin de l'abonnement (règles validées le 13 déc. 2026).
// Premium actif = premium_until dans le futur ; la base fait foi, ces calculs servent à l'affichage.

export type PremiumPhase =
  /** Jamais abonnée (ni mois offert, ni paiement). */
  | { kind: 'none' }
  /** Actif, plus de 3 jours devant soi. */
  | { kind: 'active'; until: string; daysLeft: number }
  /** SV24 : se termine dans 3 jours ou moins. */
  | { kind: 'ending'; until: string; daysLeft: number }
  /** SV26 : terminé, la boutique a repris l'apparence standard. */
  | { kind: 'expired'; until: string };

/** Jours du rappel (SMS et alerte de Ma boutique). */
export const REMINDER_DAYS = 3;
const DAY = 86_400_000;

export function premiumPhase(until: string | null | undefined, now = new Date()): PremiumPhase {
  if (!until) return { kind: 'none' };
  const ms = new Date(until).getTime() - now.getTime();
  if (!Number.isFinite(ms)) return { kind: 'none' };
  if (ms <= 0) return { kind: 'expired', until };
  const daysLeft = Math.max(1, Math.ceil(ms / DAY));
  return ms <= REMINDER_DAYS * DAY ? { kind: 'ending', until, daysLeft } : { kind: 'active', until, daysLeft };
}

/** « dans 3 jours », « demain », « aujourd’hui » */
export function inDays(n: number): string {
  return n <= 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`;
}

/**
 * Règle 4 : payé avant la fin, la période s'ajoute à celle en cours ; payé après,
 * elle part du jour du paiement (même calcul que premium_payment_result).
 */
export function nextUntil(until: string | null | undefined, plan: 'month' | 'year', now = new Date()): Date {
  const cur = until ? new Date(until) : null;
  const base = new Date(Math.max(cur && Number.isFinite(cur.getTime()) ? cur.getTime() : 0, now.getTime()));
  const d = new Date(base);
  if (plan === 'month') d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
}

/** « le 16 déc. », « aujourd’hui », « hier » */
export function onDay(iso: string, now = new Date()): string {
  const d = formatDay(iso, now);
  return d === 'Aujourd’hui' ? 'aujourd’hui' : d === 'Hier' ? 'hier' : `le ${d}`;
}
