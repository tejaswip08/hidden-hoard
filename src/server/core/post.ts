import { reddit, redis } from '@devvit/web/server';
import { dailyContent, dayKeyFor } from '../../shared/daily';

/** the server's private secret: decides each day's item and which glowing spot hides it. Made once, kept in Redis. */
let cachedSecret = '';
export const serverSecret = async () => {
  if (cachedSecret) return cachedSecret;
  let s = await redis.get('game-secret');
  if (!s) {
    const fresh = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
    await redis.set('game-secret', fresh, { nx: true });
    s = (await redis.get('game-secret')) ?? fresh;
  }
  return (cachedSecret = s);
};

/** which day a hunt post belongs to (a post only plays on its own day) */
export const postDayKey = (postId: string) => `post-day:${postId}`;

/** the newest daily post, so an ended post can send players straight to today's hunt */
export const LATEST_POST = 'latest-post';
export const latestPostUrl = async (): Promise<string | null> => {
  try { const v = await redis.get(LATEST_POST); return v ? (JSON.parse(v) as { url: string }).url : null; } catch { return null; }
};

export const createDailyPost = async (dayKey = dayKeyFor(new Date())) => {
  const { treasure } = dailyContent(dayKey, await serverSecret());
  const post = await reddit.submitCustomPost({
    title: `Hidden Hoard · ${dayKey}: find the ${treasure.name}!`,
    textFallback: { text: `Today's treasure is hidden in the forest. 90 seconds to find it.` },
    postData: { dayKey },
  });
  await redis.set(postDayKey(post.id), dayKey);
  await redis.set(LATEST_POST, JSON.stringify({ dayKey, url: `https://www.reddit.com${post.permalink}` }));
  return post;
};

/** the day of the post being viewed: saved at creation; older posts fall back to the date in their title */
export const dayOfPost = async (postId: string | undefined): Promise<string | null> => {
  if (!postId) return null;
  const saved = await redis.get(postDayKey(postId));
  if (saved) return saved;
  try {
    const m = (await reddit.getPostById(postId as `t3_${string}`)).title.match(/\d{4}-\d{2}-\d{2}/);
    if (m) { await redis.set(postDayKey(postId), m[0]); return m[0]; }
  } catch (e) { console.error('post day lookup failed', e); }
  return null;
};
