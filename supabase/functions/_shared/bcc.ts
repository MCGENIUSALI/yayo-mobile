// Taux de change USD → CDF publié chaque jour par la Banque Centrale du Congo (www.bcc.cd).
// La BCC n'a pas d'API : on lit sa page d'accueil (« 1 USD = 2 267,0000 CDF · 21/12/2026 cours indicatif »)
// et, à défaut, le tableau « Cours officiels par devise » (colonne Moyen) de /marche-des-changes/cours-de-change.
// Code pur (sans Deno) pour être testé par jest.

export const BCC_PAGES = ['https://www.bcc.cd/', 'https://www.bcc.cd/marche-des-changes/cours-de-change'] as const;

/** En dehors de cette plage, on refuse la lecture (page changée, autre devise lue par erreur). */
export const BCC_RATE_MIN = 500;
export const BCC_RATE_MAX = 20000;

export interface BccRate {
  /** Francs congolais pour 1 dollar (cours indicatif / moyen de la BCC). */
  cdfPerUsd: number;
  /** Jour de valeur du cours affiché par la BCC (AAAA-MM-JJ), ou null s'il n'est pas lisible. */
  rateDate: string | null;
}

/** HTML → texte d'une ligne : balises retirées, entités courantes décodées, espaces fusionnés. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .replace(/&#8239;|&#x202f;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\s+/g, ' ');
}

/** « 2 267,0000 » ou « 2.267,0000 » → 2267 ; « 2267.5 » → 2267.5. */
export function parseFrenchNumber(raw: string): number {
  const s = raw.replace(/\s/g, '');
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return Number(normalized);
}

const NUMBER = String.raw`(\d{1,2}[ .]?\d{3}(?:[.,]\d{1,4})?)`;
const DATE = /(\d{2})\/(\d{2})\/(20\d{2})/;

function dateNear(text: string, from: number): string | null {
  const m = DATE.exec(text.slice(from, from + 250));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Lit le cours USD dans une page de la BCC ; null si introuvable ou hors plage. */
export function parseBccUsdRate(html: string): BccRate | null {
  const text = htmlToText(html);
  const patterns = [
    // Page d'accueil : « 1 USD = 2 267,0000 CDF »
    new RegExp(String.raw`1 ?USD ?= ?${NUMBER} ?CDF`, 'i'),
    // Tableau des cours : « USD Dollar américain 2 258,3300 2 207,4000 … » (première colonne = Moyen)
    new RegExp(String.raw`\bUSD\b ?Dollar am[ée]ricain ?${NUMBER}`, 'i'),
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const rate = parseFrenchNumber(m[1]!);
    if (!Number.isFinite(rate) || rate < BCC_RATE_MIN || rate > BCC_RATE_MAX) continue;
    // Date affichée juste après le cours (accueil), sinon « Marché officiel des changes JJ/MM/AAAA » (tableau).
    const official = /March[ée] officiel des changes ?(\d{2}\/\d{2}\/20\d{2})/i.exec(text);
    const rateDate = dateNear(text, m.index) ?? (official ? dateNear(official[1]!, 0) : null);
    return { cdfPerUsd: Math.round(rate * 10000) / 10000, rateDate };
  }
  return null;
}

/** Jour courant à Kinshasa (UTC+1), AAAA-MM-JJ : date retenue si la page n'en affiche pas. */
export function kinshasaDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}
