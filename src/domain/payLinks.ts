import type { FC } from './types';

/**
 * Liens de paiement (« pay by link », note de passation et maquettes p. 27, 46-47).
 * Le vendeur crée un lien pour un produit et le partage (WhatsApp surtout) ; le
 * client ouvre la page, se connecte et paie avec les mêmes règles que le panier.
 * Les prix, frais et états viennent toujours de la base.
 */

export type PayLinkStatus = 'sent' | 'opened' | 'started' | 'paid' | 'expired';
export type PayLinkChannel = 'whatsapp' | 'facebook' | 'instagram' | 'tiktok' | 'sms' | 'other';

export interface PayLink {
  id: string;
  code: string;
  productId: string;
  productName: string;
  price: FC;
  qty: number;
  recipient?: string;
  channel: PayLinkChannel;
  status: PayLinkStatus;
  openedCount: number;
  createdAt: string;
  expiresAt: string;
  paidAt?: string;
  /** Ce que le client a payé (articles + livraison), une fois payé. */
  paidTotal?: FC;
}

/** Page publique d'un lien (open_payment_link). */
export interface PayLinkPage {
  code: string;
  status: PayLinkStatus;
  expiresAt: string;
  qty: number;
  variantId?: string;
  available: boolean;
  product: { id: string; name: string; price: FC; compareAt?: FC; photo?: string; variants: { id: string; color: string }[] };
  shop: { id: string; name: string; verified: boolean; commune: string; acceptsCash: boolean };
  deliveryFee: FC;
  cashEnabled: boolean;
}

export const STATUS_LABEL: Record<PayLinkStatus, string> = {
  sent: 'Envoyé',
  opened: 'Ouvert',
  started: 'Paiement lancé',
  paid: 'Payé',
  expired: 'Expiré',
};

export const STATUS_TONE: Record<PayLinkStatus, 'neutral' | 'info' | 'warning' | 'success' | 'danger'> = {
  sent: 'neutral',
  opened: 'info',
  started: 'warning',
  paid: 'success',
  expired: 'danger',
};

/** Adresse publique des pages de lien (le domaine yayo.cd n'est pas encore à YA YO). */
export const DEFAULT_WEB_URL = 'https://yayo-mobile.vercel.app';

export function linkUrl(code: string, base: string = process.env.EXPO_PUBLIC_WEB_URL?.trim() || DEFAULT_WEB_URL): string {
  return `${base.replace(/\/+$/, '')}/p/${code}`;
}

/** Message prêt à partager : le prix et la protection, jamais de numéro. */
export function shareMessage(l: { productName: string; price: FC; qty: number; recipient?: string }, url: string, formatFC: (n: FC) => string): string {
  const hello = l.recipient ? `Bonjour ${l.recipient}, ` : '';
  const what = l.qty > 1 ? `${l.qty} × ${l.productName}` : l.productName;
  return `${hello}voici ton lien pour acheter ${what} (${formatFC(l.price * l.qty)}) sur YA YO. Tu ne paies le vendeur qu’après la livraison : ${url}`;
}

/** Un code tapé ou collé : « yayo…/p/k7f2q9 », « K7F2Q9 » → « K7F2Q9 ». */
export function parseLinkCode(input: string): string | null {
  const m = input.trim().toUpperCase().match(/(?:\/P\/)?([A-HJ-NP-Z2-9]{6})\/?$/);
  return m?.[1] ?? null;
}

export type Period = '7d' | '30d' | '90d';
export const PERIOD_DAYS: Record<Period, number> = { '7d': 7, '30d': 30, '90d': 90 };

/** Les trois chiffres de « Mes liens de paiement » (maquette p. 46). */
export function linkStats(links: PayLink[], period: Period, now: string): { created: number; paid: number; collected: FC; recent: PayLink[] } {
  const from = new Date(now).getTime() - PERIOD_DAYS[period] * 86_400_000;
  const recent = links.filter((l) => new Date(l.createdAt).getTime() >= from).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const paid = recent.filter((l) => l.status === 'paid');
  return { created: recent.length, paid: paid.length, collected: paid.reduce((s, l) => s + (l.paidTotal ?? 0), 0), recent };
}

/** Temps restant d'un lien, en mots (« 23 h », « 12 min », « expiré »). */
export function timeLeft(expiresAt: string, now: string): string {
  const ms = new Date(expiresAt).getTime() - new Date(now).getTime();
  if (ms <= 0) return 'expiré';
  const min = Math.ceil(ms / 60_000);
  return min >= 60 ? `${Math.floor(min / 60)} h` : `${min} min`;
}
