import type { AppState } from './state';

/**
 * D6 · Alertes de l'acheteur, tirées du journal des événements : celui de l'app
 * en démo, celui de la base (order_events) en mode serveur, relu en temps réel.
 * Seules les commandes dont le compte est l'acheteur comptent : un vendeur ou un
 * livreur voit les siennes dans son propre espace.
 */

export type NoticeKind = 'secured' | 'payment_failed' | 'ready' | 'on_the_way' | 'cancelled' | 'dispute' | 'dispute_decided' | 'refund' | 'delivered';

export interface Notice {
  id: string;
  at: string;
  kind: NoticeKind;
  title: string;
  body: string;
  orderId?: string;
}

export function buyerNotices(state: AppState, accountId: string | undefined): Notice[] {
  const out: Notice[] = [];
  const mine = (orderId: string | undefined) => {
    const o = orderId ? state.orders[orderId] : undefined;
    return !!o && (!accountId || !o.buyerId || o.buyerId === accountId);
  };
  for (const e of state.events) {
    const order = e.orderId ? state.orders[e.orderId] : undefined;
    const ref = order ? `#${order.id}` : '';
    const push = (kind: NoticeKind, title: string, body: string, orderId = e.orderId) => out.push({ id: e.id, at: e.at, kind, title, body, orderId });
    switch (e.type) {
      case 'payment.held_in_escrow': {
        const ck = e.checkoutId ? state.checkouts[e.checkoutId] : undefined;
        const first = ck?.orderIds[0];
        if (!mine(first)) break;
        push('secured', 'Paiement sécurisé', 'YA YO garde tes fonds jusqu’à la livraison.', first);
        break;
      }
      case 'payment.failed': {
        const ck = e.checkoutId ? state.checkouts[e.checkoutId] : undefined;
        // Le paiement n'est lisible que par son acheteur ; en démo, on garde l'alerte telle quelle.
        if (ck?.orderIds.length && !mine(ck.orderIds[0])) break;
        push('payment_failed', 'Paiement non abouti', 'Aucun montant n’a été débité. Tu peux réessayer.', undefined);
        break;
      }
      case 'seller.mark_ready':
        if (mine(e.orderId)) push('ready', `Commande ${ref} prête`, 'Le vendeur a préparé ton colis. Un livreur arrive.');
        break;
      case 'courier.collect':
        if (mine(e.orderId)) push('on_the_way', `Commande ${ref} en route`, 'Prépare ton code de réception.');
        break;
      case 'buyer.cancel':
        if (mine(e.orderId)) push('cancelled', `Commande ${ref} annulée`, 'YA YO a lancé ton remboursement.');
        break;
      case 'buyer.dispute':
        if (mine(e.orderId)) push('dispute', `Litige ouvert sur ${ref}`, 'Les fonds restent bloqués. Décision de YA YO sous 72 h.');
        break;
      case 'dispute.decide':
        if (mine(e.orderId))
          push('dispute_decided', `Litige de ${ref} tranché`, order?.dispute?.decision?.outcome === 'refund' || e.detail === 'refund' ? 'Tu es remboursé.' : 'YA YO a payé le vendeur.');
        break;
      case 'refund.received':
        if (mine(e.orderId)) push('refund', `Remboursement de ${ref} reçu`, 'Le montant est revenu sur ton moyen de paiement.');
        break;
      case 'courier.confirm_delivery':
        if (mine(e.orderId)) push('delivered', `Commande ${ref} livrée`, 'Le vendeur a été payé par YA YO.');
        break;
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** Sans date de lecture enregistrée (première ouverture), seules les alertes des dernières 48 h comptent. */
const FIRST_LOOK_MS = 48 * 3600 * 1000;

/** Alertes arrivées depuis la dernière ouverture de l'onglet Alertes. */
export function unreadNotices(list: Notice[], seenAt: string | undefined, now: string): number {
  const since = seenAt ?? new Date(new Date(now).getTime() - FIRST_LOOK_MS).toISOString();
  return list.filter((n) => n.at > since).length;
}
