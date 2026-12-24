import { describe, expect, it } from '@jest/globals';
import { inDays, nextUntil, premiumPhase } from '../premium';

const now = new Date('2026-12-13T09:00:00Z');
const plus = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

describe('US-33d · phase de l’abonnement Premium', () => {
  it('sans date : jamais abonnée', () => {
    expect(premiumPhase(null, now)).toEqual({ kind: 'none' });
  });
  it('plus de 3 jours : actif, sans alerte', () => {
    expect(premiumPhase(plus(24 * 10), now)).toMatchObject({ kind: 'active', daysLeft: 10 });
  });
  it('3 jours ou moins : SV24 « se termine bientôt »', () => {
    expect(premiumPhase(plus(72), now)).toMatchObject({ kind: 'ending', daysLeft: 3 });
    expect(premiumPhase(plus(5), now)).toMatchObject({ kind: 'ending', daysLeft: 1 });
  });
  it('échéance passée : SV26 « terminé »', () => {
    expect(premiumPhase(plus(-1), now)).toMatchObject({ kind: 'expired' });
    expect(premiumPhase(now.toISOString(), now)).toMatchObject({ kind: 'expired' });
  });
  it('libellés de jours', () => {
    expect(inDays(3)).toBe('dans 3 jours');
    expect(inDays(1)).toBe('demain');
  });
});

describe('US-33d · nouvelle échéance après paiement', () => {
  it('payé avant la fin : le mois s’ajoute à la période en cours', () => {
    expect(nextUntil('2026-12-16T09:00:00Z', 'month', now).toISOString()).toBe('2027-01-16T09:00:00.000Z');
  });
  it('payé après la fin : la période part du jour du paiement', () => {
    expect(nextUntil('2026-12-01T09:00:00Z', 'year', now).toISOString()).toBe('2027-12-13T09:00:00.000Z');
  });
  it('jamais abonnée : à partir d’aujourd’hui', () => {
    expect(nextUntil(null, 'month', now).toISOString()).toBe('2027-01-13T09:00:00.000Z');
  });
});
