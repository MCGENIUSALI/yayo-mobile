import { describe, expect, it } from '@jest/globals';
import { keepOrder, rankFeed, scorePosts, type FeedSignals } from '../feedRanking';
import type { Post } from '../types';

const NOW = '2026-12-05T12:00:00.000Z';
const ago = (h: number) => new Date(Date.parse(NOW) - h * 3_600_000).toISOString();
const post = (id: string, shopId: string, hoursAgo: number, x: Partial<Post> = {}): Post => ({
  id,
  kind: 'photo',
  shopId,
  caption: id,
  media: [],
  productIds: [`${id}-prod`],
  likes: 0,
  comments: 0,
  saves: 0,
  reposts: 0,
  createdAt: ago(hoursAgo),
  ...x,
});
const none: FeedSignals = { following: [], liked: [], saved: [], reposted: [], commented: [], orders: {}, wishlist: [] };
const ids = (list: Post[]) => list.map((p) => p.id);

describe('feed ranking (Facebook-style)', () => {
  it('puts followed shops before discovery at equal freshness and engagement', () => {
    const list = [post('a', 'shop-a', 2), post('b', 'shop-b', 2)];
    expect(ids(rankFeed(list, { ...none, following: ['shop-b'] }, NOW))).toEqual(['b', 'a']);
  });

  it('a fresh post beats an old one from the same kind of shop', () => {
    const list = [post('old', 'shop-a', 96), post('new', 'shop-b', 1)];
    expect(ids(rankFeed(list, none, NOW))).toEqual(['new', 'old']);
  });

  it('comments and shares weigh more than likes', () => {
    const likes = post('likes', 'shop-a', 5, { likes: 40 });
    const talk = post('talk', 'shop-b', 5, { comments: 8, reposts: 2 });
    const s = scorePosts([likes, talk], none, NOW);
    expect(s.get('talk')!).toBeGreaterThan(s.get('likes')!);
  });

  it('learns affinity from orders, likes and favourites', () => {
    const list = [post('a', 'shop-a', 3), post('b', 'shop-b', 3), post('b-old', 'shop-b', 30)];
    expect(ids(rankFeed(list, { ...none, orders: { 'shop-b': 2 } }, NOW))[0]).toBe('b');
    expect(ids(rankFeed(list, { ...none, wishlist: ['b-old-prod'], liked: ['b-old'] }, NOW))[0]).toBe('b');
  });

  it('prefers the format the buyer interacts with', () => {
    const list = [post('photo', 'shop-a', 3), post('video', 'shop-b', 3, { kind: 'video' }), post('v-liked', 'shop-c', 80, { kind: 'video' })];
    expect(ids(rankFeed(list, { ...none, liked: ['v-liked'] }, NOW))[0]).toBe('video');
  });

  it('never shows two posts of the same shop in a row when another shop is available', () => {
    const list = [post('a1', 'shop-a', 1, { likes: 500 }), post('a2', 'shop-a', 1.5, { likes: 500 }), post('a3', 'shop-a', 2, { likes: 500 }), post('b1', 'shop-b', 20)];
    const out = rankFeed(list, { ...none, following: ['shop-a'] }, NOW);
    expect(ids(out).slice(0, 3)).toEqual(['a1', 'b1', 'a2']);
    for (let i = 1; i < out.length - 1; i++) expect(out[i]!.shopId === out[i - 1]!.shopId && out[i]!.shopId === out[i + 1]!.shopId).toBe(false);
  });

  it('is stable for the same inputs', () => {
    const list = [post('a', 'shop-a', 2), post('b', 'shop-b', 2), post('c', 'shop-c', 2)];
    expect(ids(rankFeed(list, none, NOW))).toEqual(ids(rankFeed([...list].reverse(), none, NOW)));
  });

  it('keeps the shown order while scrolling and puts new posts on top', () => {
    const a = post('a', 'shop-a', 1);
    const b = post('b', 'shop-b', 2);
    const c = post('c', 'shop-c', 0);
    expect(ids(keepOrder([], [b, a]))).toEqual(['b', 'a']);
    expect(ids(keepOrder(['b', 'a'], [a, b]))).toEqual(['b', 'a']);
    expect(ids(keepOrder(['b', 'a'], [c, a]))).toEqual(['c', 'a']);
  });
});
