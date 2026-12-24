/**
 * Shared domain contracts for Buyer, Seller and Courier.
 * Status names follow the cahier des charges (§7.5.4 escrow, §7.6 logistics)
 * and the Figma components "Payment Status" / "Delivery Status".
 */

import type { ProductAttributes } from './taxonomy';

export type FC = number; // Congolese francs, always integers.

/** « credit » : commande réglée avec les gains d'affiliation (US-34). */
export type PaymentMethod = 'mobile_money' | 'cash' | 'card' | 'credit';
export type MobileMoneyOperator = 'M-Pesa' | 'Orange Money' | 'Airtel Money';

/** Escrow payment lifecycle (§7.5.4) + dispute (§7.5.6). */
export type PaymentStatus =
  | 'initiated'
  | 'pending'
  | 'held_in_escrow'
  | 'in_delivery'
  | 'delivered'
  | 'released'
  | 'failed'
  | 'refunded'
  | 'disputed';

/** Seller preparation (§7.6). */
export type SellerStatus = 'new' | 'preparing' | 'ready' | 'handed_over';

/** Courier mission (§7.6): Assignée, En collecte, En livraison, Livrée, Échec. */
export type DeliveryStatus = 'unassigned' | 'assigned' | 'picking_up' | 'delivering' | 'delivered' | 'failed';

export interface Shop {
  id: string;
  name: string;
  initials: string;
  area: string;
  verified: boolean;
  deliveryLead: string;
  /** Social handle shown on posts (without @). */
  handle?: string;
  /** Shop category shown on posts, e.g. "Électronique". */
  category?: string;
  /** Local require() of the shop's profile photo, or its URL on the server. */
  avatar?: number | string;
  /** Shop rating as shown on B5; computed from its products when absent. */
  rating?: number;
  reviews?: number;
  /** One-line description on B5, e.g. "Électronique et audio". */
  tagline?: string;
  /** Cash on delivery accepted (B3 filter "Paiement à la livraison"). */
  acceptsCash?: boolean;
  /** Part offerte à l'acheteur qui partage un produit de la boutique (%), null : pas d'affiliation. */
  affiliateRate?: number | null;
}

/** Top-level universe a product belongs to (E3 · Catégories). */
export type Department = 'electronique' | 'mode' | 'beaute' | 'maison';

export interface ColorOption {
  name: string;
  hex: string;
}

export interface Product {
  id: string;
  shopId: string;
  name: string;
  shortName: string;
  price: FC;
  compareAt?: FC;
  stock: number;
  rating: number;
  reviews: number;
  colors: ColorOption[];
  /** Background tint of the product photo, shown while the photo loads or if none is available. */
  tint: string;
  /** Local require() or remote URI. Optional until real catalogue photos are provided. */
  image?: number | string;
  /** Toutes les photos du produit, dans l'ordre du vendeur (la 1re = image). Absent = une seule photo. */
  images?: (number | string)[];
  description: string;
  department: Department;
  /** Product family, used for shop tabs (B5) and search, e.g. "Enceintes". */
  family: string;
  /** Chemin de taxonomie (US-02b), ex. « mode/chaussures/sneakers » ; déduit de family s'il manque. */
  category?: string;
  /** Pour qui, tailles, style, matière, état (filtres Mode et filtre État). */
  attributes?: ProductAttributes;
  /** Mise en ligne (tri « Nouveautés »). */
  createdAt?: string;
}

export interface CartLine {
  productId: string;
  color: string;
  qty: number;
}

export interface Address {
  id: string;
  /** "Maison", "Bureau", "Chez maman" (D14 "Nom de l’adresse"). */
  label: string;
  /** Line shown on C2, V6 and to the courier, built from the fields below. */
  line: string;
  /** "+243 81 234 5678": who answers the courier on site. */
  phone: string;
  city?: string;
  commune?: string;
  /** "Q. Matonge, 12 av. Kasa-Vubu" (D14 "Quartier, avenue et numéro"). */
  street?: string;
  /** "En face de la pharmacie" (D14 "Repère pour le livreur"). */
  landmark?: string;
  /** Point placé sur la carte (C2b « Point placé sur la carte »), pour le livreur et le prix à la distance. */
  point?: { lat: number; lng: number; accuracy?: number };
}

/** D18 · Pourquoi annules-tu ? */
export type CancelReason = 'wrong_item' | 'too_slow' | 'cheaper' | 'other';

/** D18–D19: cancelled by the buyer before the hand-over; prepaid money goes back to where it came from. */
export interface OrderCancellation {
  reason: CancelReason;
  note?: string;
  at: string;
  /** none: nothing was paid (cash on delivery); sent: YA YO sent the refund; received: the operator confirmed it. */
  refund: 'none' | 'sent' | 'received';
  refundedAt?: string;
}

/** D4 · Quel est le problème ? */
export type DisputeReason = 'not_received' | 'not_as_described' | 'missing_item' | 'other';

/** D4–D5 · Litige (§7.5.6): funds stay blocked until YA YO decides. */
export interface OrderDispute {
  /** "LT-0318". */
  id: string;
  reason: DisputeReason;
  description: string;
  /** Photos of the parcel received (local URIs or demo images). */
  photos: (number | string)[];
  openedAt: string;
  /** D5 "Ajouter une information". */
  notes: { text: string; at: string }[];
  /** Set by YA YO: the buyer is refunded, or the seller is paid. */
  decision?: { outcome: 'refund' | 'pay_seller'; at: string };
}

export interface DeliverySlot {
  id: string;
  label: string;
}

export interface OrderLine {
  productId: string;
  name: string;
  color: string;
  qty: number;
  unitPrice: FC;
}

export interface Courier {
  /** Courier account in the app (absent for the simulated YA YO fleet). */
  id?: string;
  name: string;
  initials: string;
  vehicle: string;
  rating: number;
}

/** Timestamps of the milestones shown in the buyer timeline (D2). */
export interface OrderMilestones {
  createdAt: string;
  paidAt?: string;
  preparedAt?: string;
  pickedUpAt?: string;
  /** Courier mission (L4–L8): accepted, then "Je suis arrivé". */
  acceptedAt?: string;
  arrivedAt?: string;
  deliveredAt?: string;
  releasedAt?: string;
  failedAt?: string;
  disputedAt?: string;
  cancelledAt?: string;
}

/**
 * One order per seller (multi-vendor cart → one parcel per seller,
 * hypothesis H-01). Orders from the same checkout share `checkoutId`.
 */
export interface Order {
  id: string;
  /** Server mode: the row id in Supabase (`id` stays the « YY-24880 » shown everywhere). */
  serverId?: string;
  checkoutId: string;
  shopId: string;
  lines: OrderLine[];
  itemsTotal: FC;
  deliveryFee: FC;
  discount: FC;
  total: FC;
  method: PaymentMethod;
  payment: PaymentStatus;
  seller: SellerStatus;
  delivery: DeliveryStatus;
  receiptCode: string;
  /** Server mode: V7 code the seller reads to the courier (demo: pickupCodeFor). */
  pickupCode?: string;
  addressId: string;
  slotId: string;
  courierNote?: string;
  /** Buyer account that paid (filters "Mes commandes"); absent for orders from outside the demo. */
  buyerId?: string;
  /** What the seller sees on V5/V6: first name + initial and commune, never the phone (V6). */
  buyer?: { name: string; commune: string };
  courier?: Courier;
  /** Courier mission, created when the parcel is ready and a courier is dispatched (L4). */
  mission?: Mission;
  /** Server mode: the shop's pick-up address, read for the courier's own missions. */
  pickupAddress?: string;
  /** Drop-off address of a buyer outside the demo account (the demo buyer uses `addressId`). */
  dropoff?: string;
  /** L9 · Incident declared by the courier; YA YO decides what happens next. */
  incident?: DeliveryIncident;
  /** D18 · Cancelled by the buyer. */
  cancellation?: OrderCancellation;
  /** D4 · Litige ouvert par l'acheteur. */
  dispute?: OrderDispute;
  cashCollected?: boolean;
  milestones: OrderMilestones;
}

export interface Mission {
  /** "M-5521", shown to the courier instead of the order number. */
  id: string;
  distanceKm: number;
  proposedAt: string;
  /** Couriers who refused it: it is never proposed to them again. */
  declinedBy: string[];
}

export type IncidentReason = 'absent' | 'refused' | 'address' | 'damaged';

export interface DeliveryIncident {
  reason: IncidentReason;
  /** Proof of passage (photo of the place). */
  photo: number | string;
  at: string;
}

export type CheckoutStatus = 'awaiting_confirmation' | 'pending' | 'succeeded' | 'failed' | 'expired';

export type PaymentFailureReason = 'insufficient_funds' | 'expired' | 'declined';

/** One payment for the whole checkout (all sub-orders are paid at once). */
export interface Checkout {
  id: string;
  orderIds: string[];
  amount: FC;
  method: PaymentMethod;
  operator?: MobileMoneyOperator;
  msisdn?: string;
  status: CheckoutStatus;
  attempt: number;
  requestedAt?: string;
  expiresAt?: string;
  /** Unpaid orders are kept 30 min after a failure (C6). */
  holdUntil?: string;
  failureReason?: PaymentFailureReason;
  /** Cart snapshot key: a retry is only allowed on an unchanged cart. */
  cartKey?: string;
}

/** Append-only event log: what happened, who did it, when. */
export interface DomainEvent {
  id: string;
  at: string;
  actor: 'buyer' | 'seller' | 'courier' | 'system' | 'payment_provider';
  type: string;
  orderId?: string;
  checkoutId?: string;
  detail?: string;
}

/* ---------- Social commerce (SC1–SC3) ---------- */

export type PostKind = 'video' | 'photo';

export interface Post {
  id: string;
  kind: PostKind;
  shopId: string;
  caption: string;
  /** Video: local require() of the clip, or a URI picked by the seller. Photo: unused. */
  video?: number | string;
  /** Images shown in the home feed card (carousel for photos, cover for videos). */
  media: (number | string)[];
  /** Video: first frame, shown while the clip loads. */
  poster?: number | string;
  /**
   * Mixed carousel (US-36): the clip of each slide, aligned on `media`, which keeps its image
   * (the photo, or the clip's cover). null = a photo. Absent = photos only.
   */
  clips?: (number | string | null)[];
  /** US-40 · Photo post: a track of the YA YO library, played (15 s extract) while the post is on screen. */
  music?: { trackId: string; start: number };
  /** Products tagged in the post, first one is featured. */
  productIds: string[];
  /** Counts before the current buyer's own like / save / repost. */
  likes: number;
  comments: number;
  saves: number;
  reposts: number;
  createdAt: string;
}
