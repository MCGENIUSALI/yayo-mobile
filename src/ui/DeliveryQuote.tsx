import { formatFC } from '@/domain/money';
import type { DeliveryQuote } from '@/store/serverDelivery';
import { space } from '@/theme/tokens';
import { SummaryRow } from './Commerce';
import { Card, Divider } from './Layout';
import { Text } from './Text';

/** C2b · One seller's price: flat fee, distance, duration, rush hour, rounding. Used by C2 and the payment link page. */
export function QuoteCard({ shop, quote: q }: { shop: string; quote: DeliveryQuote }) {
  const d = q.detail;
  const km = d.km.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return (
    <Card gap={space.sm}>
      <Text variant="labelM">{shop}</Text>
      <SummaryRow label="Forfait" value={formatFC(d.base)} />
      <SummaryRow label={`Distance · ${km} km`} value={formatFC(d.by_km)} />
      <SummaryRow label={`Durée du trajet · ${d.minutes} min`} value={formatFC(d.by_minute)} />
      {d.peak ? <SummaryRow label={`Heure de pointe (×${String(d.multiplier).replace('.', ',')})`} value={`+ ${formatFC(d.peak_extra)}`} /> : null}
      <Divider />
      <SummaryRow label="Livraison (arrondie au 500 FC)" value={formatFC(q.fee)} type="total" />
    </Card>
  );
}

/** « Prix garanti jusqu'à 17 h 05 » : the earliest expiry of the quotes. */
export function guaranteedUntil(quotes: DeliveryQuote[]): string {
  const first = Math.min(...quotes.map((q) => new Date(q.expiresAt).getTime()));
  const t = new Date(first);
  return `${t.getHours()} h ${String(t.getMinutes()).padStart(2, '0')}`;
}
