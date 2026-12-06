/** Every tunable number lives here. */
export const CONFIG = {
  /** hearts shown in the status bar = free digs per day */
  lives: 2,
  searches: 2,
  /** spots that glow each day (the treasure, the decoys and empty ones); only these can be dug */
  glowingSpots: 8,
  /** gems for one extra dig at the Gem Shop, once the free digs are used up */
  digPrice: 200,
  /** digs received for trading in one treasure (from the bag or the home shelf) at the Gem Shop */
  digsPerItem: 5,
  /** world units: how close the hero must stand to a hiding spot to search it */
  searchRadius: 2.2,
  /** hint sparkles appear after each spent life, narrowing the area */
  hintAt: [] as number[],
  hintRadius: [6.5, 3.6],
  decoys: 4,
  startingGems: 0,
  walkSpeed: 3.4,
  runSpeed: 6.4,
  heroRadius: 0.38,
  /** the Blender hero is ~1.04 units tall; trees are ~6 m */
  heroScale: 1.75,
  /** ground heightfield written by Blender (public/models/heights.bin) */
  heightfield: { x0: -60, z0: -52, step: 0.5, nx: 241, nz: 209 },
  feedLength: 50,
  /** minimap: on-screen size (px), metres shown from the centre, and fog-of-war over unexplored land */
  minimap: { size: 132, radius: 32, fog: true, revealRadius: 15 },
  /** TESTING ONLY: shows a Reset button that wipes your progress. Set false before launch. */
  devReset: false,
  /** on-screen FPS meter (testing; set false before launch) */
  showFps: false,
  /** treasures a player can carry in the bag before selling them at the Gem Shop */
  bagSize: 5,
  /** buying from the Gem Shop costs value x this (so selling and buying back is never free) */
  shopMarkup: 1.25,
  /** the witch: gems she takes when your bag is empty, and how often she can rob you (ms) */
  witchGemTheft: 15,
  witchCooldownMs: 30_000,
} as const;
