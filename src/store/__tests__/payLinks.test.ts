import { describe, expect, it, jest } from '@jest/globals';
import { formatFC } from '@/domain/money';
import { linkStats, linkUrl, parseLinkCode, shareMessage, timeLeft, type PayLink } from '@/domain/payLinks';
import { payLink, toLink, toPage } from '../serverPayLinks';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

const NOW = '2026-11-30T12:00:00.000Z';
const link = (p: Partial<PayLink>): PayLink => ({
  id: 'l', code: 'K7F2Q9', productId: 'p', productName: 'Robe wax', price: 65000, qty: 1, channel: 'whatsapp',
  status: 'sent', openedCount: 0, createdAt: NOW, expiresAt: '2026-12-01T12:00:00.000Z', ...p,
});

describe('liens de paiement', () => {
  it('adresse publique et code lu dans un lien collé', () => {
    expect(linkUrl('K7F2Q9', 'https://yayo-mobile.vercel.app/')).toBe('https://yayo-mobile.vercel.app/p/K7F2Q9');
    expect(parseLinkCode('https://yayo-mobile.vercel.app/p/k7f2q9')).toBe('K7F2Q9');
    expect(parseLinkCode('pas un code')).toBeNull();
  });

  it('le message partagé donne le prix et la protection, jamais un numéro', () => {
    const m = shareMessage({ productName: 'Robe wax', price: 65000, qty: 2, recipient: 'Aline' }, 'https://x/p/K7F2Q9', formatFC);
    expect(m).toContain('Bonjour Aline');
    expect(m).toContain('2 × Robe wax');
    expect(m).toContain(formatFC(130000));
    expect(m).toContain('après la livraison');
    expect(m).not.toMatch(/\+?243|\d{8,}/);
  });

  it('les trois chiffres de la période : créés, payés, encaissé', () => {
    const s = linkStats(
      [
        link({ id: 'a', status: 'paid', paidTotal: 70000 }),
        link({ id: 'b', status: 'opened' }),
        link({ id: 'c', status: 'paid', paidTotal: 99000, createdAt: '2026-10-01T00:00:00.000Z' }),
      ],
      '30d',
      NOW,
    );
    expect(s).toMatchObject({ created: 2, paid: 1, collected: 70000 });
    expect(timeLeft('2026-11-30T12:30:00.000Z', NOW)).toBe('30 min');
    expect(timeLeft('2026-11-30T11:00:00.000Z', NOW)).toBe('expiré');
  });

  it('la page et la liste suivent les lignes de la base', () => {
    const page = toPage(
      {
        code: 'K7F2Q9', status: 'opened', expires_at: NOW, qty: 1, variant_id: null, available: true,
        product: { id: 'p', name: 'Robe wax', price: 65000, compare_at: null, photo: 's/p.jpg', variants: [{ id: 'v', color: 'Rouge' }] },
        shop: { id: 's', name: 'Maison Lisanga', verified: true, commune: 'Gombe', accepts_cash: true },
        delivery_fee: 5000, cash_enabled: true,
      },
      (p) => `https://cdn/${p}`,
    );
    expect(page.product.photo).toBe('https://cdn/s/p.jpg');
    expect(page.shop.acceptsCash).toBe(true);
    expect(toLink({ id: 'l', code: 'K7F2Q9', product_id: 'p', product_name: 'Robe', price: 1, qty: 1, recipient: null, channel: 'sms', status: 'paid', opened_count: 3, created_at: NOW, expires_at: NOW, paid_at: NOW, paid_total: 6000 })).toMatchObject({ status: 'paid', paidTotal: 6000, recipient: undefined });
  });

  it('Mobile Money reste fermé tant que l’agrégateur n’est pas branché', async () => {
    const r = await payLink({ code: 'K7F2Q9', method: 'mobile_money' });
    expect(r).toMatchObject({ ok: false, code: 'PAYMENT_CLOSED' });
    // Plus de cash : refusé avant tout appel.
    expect(await payLink({ code: 'K7F2Q9', method: 'cash', momoOpen: true })).toMatchObject({ ok: false, code: 'PAYMENT_CLOSED' });
  });

  it('le devis de livraison à la distance est envoyé avec le paiement', async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const db = { rpc: async (fn: string, args: Record<string, unknown>) => (calls.push([fn, args]), { data: 'ck1', error: null }) } as never;
    expect(await payLink({ code: 'K7F2Q9', method: 'mobile_money', momoOpen: true, msisdn: '813456789', quoteIds: ['q1'] }, db)).toEqual({ ok: true, value: 'ck1' });
    expect(calls[0]).toEqual(['pay_payment_link', expect.objectContaining({ p_code: 'K7F2Q9', p_quotes: ['q1'], p_msisdn: '813456789' })]);
    await payLink({ code: 'K7F2Q9', method: 'mobile_money', momoOpen: true, msisdn: '813456789' }, db);
    expect(calls[1]?.[1]).toMatchObject({ p_quotes: null });
  });
});
