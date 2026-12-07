![Hidden Hoard](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/thumbnail.jpg)

# 💎 Hidden Hoard

### A new treasure is buried in the forest every day. You get **two digs** to find it.

**A daily 3D treasure hunt played right inside a Reddit post.** Everyone on the subreddit hunts the *same* treasure in the *same* forest on the *same* day, then shows off their finds on the leaderboard and in the comments.

- ▶ **Play:** [r/HiddenHoard](https://www.reddit.com/r/HiddenHoard)
- 🧩 **Devvit app:** [developers.reddit.com/apps/hiddenhoard](https://developers.reddit.com/apps/hiddenhoard)
- 🏆 **Devpost:** [devpost.com/software/hidden-hoard](https://devpost.com/software/hidden-hoard)
- 💻 **Code:** [github.com/tejaswip08/hidden-hoard](https://github.com/tejaswip08/hidden-hoard)

Built with three.js, React, TypeScript, Redis, Hono and Blender.

---

## ✨ At a glance

| 🗓️ Daily | 💎 1,000 treasures | ⛏️ 2 digs | 🏆 Show off |
|---|---|---|---|
| New treasure and post every day at 00:00 UTC | 40 objects × 25 materials, Rare to Mythic | 8 glowing spots, only one is real | Leaderboards and trophy cabinets |

## 📸 Screenshots

**The daily post:** today's treasure, your streak and a live countdown.

![Daily post card](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/1_welcome_card.jpg)

**The Goddess Fountain:** the crossroads at the heart of the forest.

![Goddess Fountain](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/3_crossroads_fountain.jpg)

**The Witch's Hut:** keep away, she steals from your bag.

![Witch's Hut](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/4_witch_hut.jpg)

**Fast loading:** compressed 3D, straight into the forest.

![Loading screen](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/2_loading.jpg)

**Hall of Hoarders:** four boards with gold, silver and bronze podiums.

![Leaderboard](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/5_leaderboard.jpg)

**Trophy cabinets:** browse any hunter's collection.

![Trophy cabinet](https://raw.githubusercontent.com/tejaswip08/hidden-hoard/main/docs/screenshots/6_trophy_cabinet.jpg)

## 🎮 How to play

1. **Open today's post and tap "Start the hunt".** The card shows today's treasure and its rarity, how many people are hunting, your streak, and a live countdown to the next treasure.
2. **Walk the forest.** Drag anywhere on the screen to move. The minimap in the corner shows home, the shops, the dig spots and the healing mushrooms. Tap it to open the full map.
3. **Find the glowing spots.** Each day **8 spots glow** beside rocks, trees, ruins and landmarks. Only one hides the treasure; the others are decoys or empty.
4. **Dig.** Stand on a glowing spot and tap **Dig**. You get **2 free digs** a day, so choose carefully.
5. **Keep it, bag it or sell it.** Put the treasure on your home shelf, carry it in your bag (5 slots), or sell it at the Gem Shop for gems.
6. **Show it off.** Share your result as a comment, and climb the leaderboard.

A full hunt takes about 3 to 5 minutes.

### 🌲 Around the forest

- **Goddess Fountain:** the crossroads at the heart of the forest, where every path begins.
- **Loot and potions:** coins, jewels and potions lie along the paths. Potions can make you faster, hide you from the witch, give an extra dig, or fade away decoy spots.
- **Healing mushrooms:** walk over one to restore your health. Your health shows as a coloured ring around your hero (green, then yellow, then flashing red).
- **The Witch's Hut:** keep away. If the witch catches you she steals from your bag, or your gems if the bag is empty. If she defeats you, your hunt is over until tomorrow.
- **Gem Shop:** sell treasures, buy what other players have listed (see who sold each one), or trade a treasure for extra digs.
- **Home:** your cottage. Your treasure shelf and potion shelf live here, and you can sleep inside, safe from the witch.
- **Day and night:** the forest follows your local time, from sunrise to a firefly-lit night.

## 💎 1,000 treasures

Every daily treasure is one of **40 objects** in one of **25 materials** (for example *Ember Feather* or *Celestial Crown*). That makes 1,000 treasures, each with its own story.

| Rarity | Share | Value |
|---|---|---|
| Rare | 50% | ◆ 35 – 75 |
| Epic | 30% | ◆ 56 – 120 |
| Legendary | 18% | ◆ 88 – 188 |
| Mythic | 2% | ◆ 160 – 300 |

The order is shuffled with a secret kept on the server, so nobody can predict tomorrow's treasure. The "Tomorrow" card only shows a mystery chest and a countdown.

## 🏆 Leaderboard: the Hall of Hoarders

Tap **🏆 Leaderboard** in the top-right corner. There are four boards, each with a gold, silver and bronze podium for the top three:

- **⚡ Today:** fastest to find today's treasure.
- **🔥 Streak:** most days hunted in a row.
- **💎 Hoard:** the most valuable treasure shelf.
- **🏆 Finds:** most treasures ever found.

Your own rank is always pinned at the bottom.

**Trophy cabinets:** tap any hunter to see their treasure shelf, with their most valuable treasure on display as the "crown jewel". Filter the cabinet by rarity (All, Mythic, Legendary, Epic, Rare). Cabinets are read-only.

## 🔁 The daily loop

- **One day, one hunt.** The treasure and the glowing spots change every day at 00:00 UTC, and a new post goes up automatically.
- **Past days are locked.** Yesterday's post shows "This hunt has ended", so everyone plays today's hunt together.
- **Streaks.** Play on consecutive days to build your streak.
- **Same hunt for everyone.** The day's spots are the same for every player. Which one hides the treasure is kept secret on the server, so it can't be looked up.
- **Share your result.** One tap posts a spoiler-free comment: whether you found it, your dig trail (💎 🪤 🕳️) and your streak. It never reveals where the treasure was.

## 💾 Progress is saved

Everything is stored on Reddit (Devvit Redis) under your Reddit account: gems, bag, treasure shelf, potion shelf, streak, today's hunt, health, pickups, and whether you are asleep in the cottage. Close the post and continue later on any device.

## 🛡️ Moderator setup

- Install the app on your subreddit. The first hunt post is created on install.
- The scheduler creates a new post every day. Moderators can also post one from the subreddit menu: **"Post today's Hidden Hoard"**.

## 🛠️ Built with

- [Devvit Web](https://developers.reddit.com/) (Reddit Developer Platform), Hono server, Redis
- React and three.js
- Blender, for the terrain, forest layout and asset preparation
- Models compressed with glTF-Transform and meshopt, so the game loads quickly

## 🙏 Credits

- **KayKit Forest Nature Pack** by Kay Lousberg ([kaylousberg.com](https://www.kaylousberg.com)), CC0.
- **Hero, cottage, Gem Shop, Witch's Hut, witch, Pet Shop and Goddess Fountain:** generated with [Meshy](https://www.meshy.ai) (Meshy 6), used under **CC BY 4.0**, then prepared in Blender.
- Font: [Fredoka](https://fonts.google.com/specimen/Fredoka) (SIL Open Font License).
- Everything else (the forest, the terrain, rivers, UI and game design) was made for this game.

---

*Made for Reddit's Game of the Day Hackathon · See you at tomorrow's dig ⛏️*
