import { describe, expect, it } from '@jest/globals';
import { htmlToText, kinshasaDay, parseBccUsdRate, parseFrenchNumber } from '../bcc';

describe('Taux du jour de la BCC', () => {
  it('lit les nombres à la française', () => {
    expect(parseFrenchNumber('2 267,0000')).toBe(2267);
    expect(parseFrenchNumber('2.258,33')).toBe(2258.33);
    expect(parseFrenchNumber('2267.5')).toBe(2267.5);
  });

  it('page d’accueil : « 1 USD = … CDF » et la date du cours', () => {
    const html = `<div class="fx"><span>1 USD</span> = <strong>2&nbsp;267,0000</strong> CDF
      <small>+0,09 % 1jr</small><small>+0,19 % 2jrs</small><time>21/12/2026</time> cours indicatif</div>`;
    expect(parseBccUsdRate(html)).toEqual({ cdfPerUsd: 2267, rateDate: '2026-12-21' });
  });

  it('tableau des cours : colonne Moyen de la ligne USD', () => {
    const html = `<h2>Marché officiel des changes 27/10/2026</h2><table>
      <tr><td>UGX</td><td>Shilling ougandais</td><td>0,6100</td></tr>
      <tr><td>USD</td><td>Dollar américain</td><td>2 258,3300</td><td>2 207,4000</td><td>2 309,2600</td><td>0.25 %</td></tr>
      <tr><td>XAF</td><td>Franc CFA (CEMAC)</td><td>3,9800</td></tr></table>`;
    expect(parseBccUsdRate(html)).toEqual({ cdfPerUsd: 2258.33, rateDate: '2026-10-27' });
  });

  it('refuse une page sans cours ou un cours aberrant', () => {
    expect(parseBccUsdRate('<p>Maintenance</p>')).toBeNull();
    expect(parseBccUsdRate('<p>1 USD = 12,5000 CDF</p>')).toBeNull();
  });

  it('retire scripts et balises', () => {
    expect(htmlToText('<script>var USD=1</script><b>a</b>&nbsp;b')).toBe(' a b');
  });

  it('jour à Kinshasa (UTC+1)', () => {
    expect(kinshasaDay(new Date('2026-12-19T23:30:00Z'))).toBe('2026-12-20');
  });
});
