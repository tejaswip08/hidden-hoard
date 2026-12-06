# Hidden Hoard: build brief

A daily treasure-hunt game for Reddit, built for the **Reddit Game of the Day Hackathon** (Devpost).
**Deadline:** Dec 8, 2026, 6:00 PM PST (Dec 9, 7:30 AM IST). Aim to submit by Dec 7.

> "Hidden Hoard" is a working title. Rename it freely.

---

## 1. The pitch (one line)

Every day a new treasure (a red diamond, a gold ring, a jade egg…) is hidden somewhere in one cartoony scene. You get **90 seconds** to find it. Sell it for gems, then race other players to buy limited luxury items **before they sell out**, and show off your collection.

## 2. Core loop

1. **Briefing:** "Today's treasure: the Crimson Diamond. 90 seconds. Go."
2. **Hunt:** tap spots in the scene to search. You get 90 seconds and 12 searches. A sparkle hint appears at 30s and 60s to narrow the area.
3. **Found:** the treasure goes into your inventory with a value in gems. You can keep it (it shows on your shelf) or sell it for gems.
4. **Shop:** today's stock is limited (e.g. "Golden Crown, 25 left"). It's first come, first served. The pressure comes from things selling out, **never** from losing what you found.
5. **Showcase:** your trophy shelf, which other players can see, plus a live feed: "u/kiran just bought the Golden Crown".
6. **Not found in time?** You're done for the day. Come back tomorrow.

**One ranked hunt per user per day.**

## 3. Retention hooks (judges score "comes back daily" heavily)

- A new treasure every day. Yesterday's is gone forever, so owning it matters.
- **Streaks:** the rarest shop items need a streak (e.g. Dragon Ring requires a 5-day streak). Missing a day resets the streak, but **owned items never disappear**.
- Limited daily shop stock and a visible sell-out counter.
- Public feed and leaderboard (total collection value, and fastest finder today).
- "Tomorrow's treasure in 14:22:05" countdown on every end screen.

## 4. Hard scope rules (important)

- **ONE hand-made scene. No map generation, no procedural world, no scrolling forest.**
- The scene has **~16 predefined hiding spots** (hotspots stored as % coordinates). The daily seed picks today's spot, and a few other spots hold harmless decoys ("just a pebble").
- Art is **placeholder first**: flat shapes and simple SVG. The real art (Blender renders, exported as WebP) gets dropped in later without code changes. Put asset paths in one config file.
- Mobile first: design for a **390px-wide** viewport inside a Reddit post.
- If a feature threatens the deadline, cut it (see §11).

## 5. Tech stack

- **Devvit Web** (Reddit Developer Platform) with **Interactive Posts**. Start from Reddit's current official Devvit Web template, and **read the current Devvit docs before writing platform code**. Don't guess APIs from memory.
- Frontend: **React + TypeScript**.
- Server: Devvit Web server endpoints.
- Storage: **Devvit Redis**.
- Daily post: Devvit **scheduler** (verify in docs) posts a new hunt each day.
- Live feed: use Devvit realtime if available (check docs). Otherwise poll every few seconds.

## 6. Daily content (seeded, no hand-authoring per day)

- `dayKey = YYYY-MM-DD in UTC` (same day for everyone worldwide).
- `seed = hash(dayKey)`. From the seed, derive:
  - today's **treasure**: name, colour, rarity, gem value, picked from `items.ts` (a list of ~30 treasures: base type × colour × adjective)
  - the **hiding spot** index (0–15) and the **decoy** spots
  - the **shop stock**: 4 items picked from `shopItems.ts`, each with a price and stock count, with 1 item streak-locked
- All of this is computed **on the server**. The real hiding spot is **never sent to the client**.

## 7. Anti-cheat and fairness

- On "Start hunt" the server records `startedAt`.
- Each tap sends `{x%, y%}` to the server. The server checks whether it's within the hotspot radius, decrements searches, and enforces the 90s limit using server time.
- One ranked hunt per user per day (`played:{dayKey}` flag).
- Shop purchases are **atomic** (Redis transaction or check-and-decrement), so stock can never go below 0 and gems can never go negative.

## 8. Redis data model (suggested; adjust to Devvit's Redis API)

```
user:{id}:gems                 -> int
user:{id}:inventory            -> hash  itemId -> JSON {name, colour, value, foundOn}
user:{id}:streak               -> int
user:{id}:lastPlayedDay        -> dayKey
user:{id}:hunt:{dayKey}        -> JSON {startedAt, searchesLeft, found, foundAtMs}
shop:{dayKey}:stock            -> hash  shopItemId -> remaining
feed:recent                    -> list (capped at 50) of {user, action, item, ts}
lb:collectionValue             -> sorted set  userId -> total value
lb:fastest:{dayKey}            -> sorted set  userId -> foundAtMs
```

## 9. Screens

1. **Briefing:** today's treasure card (big, glowing), "90 seconds · 12 searches", streak, "Start hunt".
2. **Hunt:** the scene fills the top ~60%. Timer pill, searches left, a tap ripple on each search, decoy reactions ("just a pebble!"), sparkle hints at 30s and 60s.
3. **Found / Failed:** a celebration or "the treasure slipped away…", time taken, "faster than X% of hunters", then **Keep** or **Sell for N gems**.
4. **Shop:** 4 items with price, live stock counter ("7 left"), a SOLD OUT state, a streak-locked item with a lock icon, and your gem balance.
5. **Collection:** a trophy shelf grid of everything you own, including past days' treasures.
6. **Feed and leaderboard:** "u/x bought the Golden Crown 2m ago", top collectors, fastest today.

The first screen must explain the game in **under 5 seconds**. Judges play the demo post cold.

## 10. Visual style: cartoony, toy-like, cosy night glow

- Deep navy ground `#1B1F3B`, cards in cream `#FFF1DC`
- Ink outline `#22183A`, **3px** on cards, buttons and icons
- Accents: amber `#FFC94D` (timer, primary buttons), mint `#7ED6C4`, coral `#FF6B6B`
- Font: **Fredoka** (Google Fonts), 500–700
- Buttons: rounded (14px+), ink outline, hard drop shadow `0 4px 0 #22183A`, and press-down on tap
- Soft warm radial glow behind the treasure and the hotspots. No other gradients.
- Touch targets ≥ 44px, text contrast ≥ 4.5:1, icons as inline SVG (no emoji in UI chrome)

## 11. Build plan

**Day 1 (Dec 5): core loop, placeholder art**
- Devvit Web template running in a test subreddit
- Seed → treasure / spot / shop generation (server)
- Hunt screen with server-validated taps, timer, searches, found/failed

**Day 2 (Dec 6): economy**
- Inventory, keep/sell, gems
- Shop with atomic limited stock, sold-out state
- Streaks and the streak-locked item

**Day 3 (Dec 7): social and polish**
- Collection shelf, purchase feed, leaderboards
- Daily scheduled post, countdown to tomorrow
- Drop in Blender art, sounds (search tap, found, sold out)

**Day 4 (Dec 8): ship**
- Phone testing and bug fixes
- Public demo post in the subreddit
- 1–2 minute demo video and Devpost write-up, then submit

**If short on time, cut in this order:** sounds, then fastest-finder leaderboard, then decoys, then the streak-locked item.
**Never cut:** the daily treasure, the 90s hunt, limited shop stock, the collection shelf, the feed.

## 12. Submission checklist (confirm against the Devpost rules page)

- [ ] App built on Devvit Web, installed in a subreddit
- [ ] Public demo post that works for a first-time player
- [ ] Devpost page: what it is, how to play, how it was built
- [ ] Demo video
- [ ] Code repo link, if the rules require one

## 13. How to work with me (instructions for Claude)

- Start by setting up the project and the Day 1 tasks. Show me the file structure before writing a lot of code.
- Check the current Devvit docs for anything platform-specific instead of assuming.
- Keep all tunable numbers (timer, searches, hotspot radius, prices, stock) in one `config.ts`.
- Use placeholder art behind a single `assets.ts` map so I can swap in Blender renders.
- Ask me before adding anything outside this brief.
