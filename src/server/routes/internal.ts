import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { dayKeyFor } from '../../shared/daily';
import { createDailyPost } from '../core/post';

export const internal = new Hono();

internal.post('/menu/post-create', async (c) => {
  try {
    const post = await createDailyPost();
    return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` });
  } catch (e) {
    console.error('post-create failed', e);
    return c.json<UiResponse>({ showToast: 'Could not create the hunt post' }, 400);
  }
});

internal.post('/triggers/on-app-install', async (c) => {
  await createDailyPost();
  return c.json({ status: 'success' });
});

/** Daily cron: post today's hunt once. */
internal.post('/scheduler/daily-post', async (c) => {
  const day = dayKeyFor(new Date());
  if ((await redis.hSetNX('posted-days', day, '1')) !== 1) return c.json({ status: 'skipped' });
  try {
    const post = await createDailyPost(day);
    return c.json({ status: 'posted', postId: post.id });
  } catch (e) {
    await redis.hDel('posted-days', [day]);
    console.error('daily post failed', e);
    return c.json({ status: 'error' }, 500);
  }
});
