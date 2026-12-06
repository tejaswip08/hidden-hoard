/**
 * Every art asset the game loads, in one place. Rebuild the models with
 * `npm run assets` (Blender, tools/blender/build_assets.py); swap paths here to
 * drop in new renders without code changes.
 */
export const ASSETS = {
  terrain: 'models/terrain.glb',
  mushroom: 'models/healing_mushroom.glb',
  props: 'models/props.glb',
  approvedTrees: 'models/approved_trees.glb',
  beechTrees: 'models/lime_beech.glb',
  house: 'models/house.glb',
  /** Meshy witch's hut and witch (CC BY 4.0), prepared by tools/blender/prepare_meshy_prop.py */
  witchHouse: 'models/witch_house.glb',
  witch: 'models/witch.glb',
  /** brilliant-cut gems and minted coins for the daily loot (tools/blender/build_loot.py) */
  loot: 'models/loot.glb',
  /** floating island underside, roots, waterfalls, distant islands (tools/blender/build_sky_island.py) */
  skyIsland: 'models/sky_island.glb',
  /** forest scenery beyond the map edge (tools/blender/build_outer_forest.py) */
  outerForest: 'models/outer_forest.glb',
  outerForestData: 'models/outer_forest.json',
  /** storybook street lamp made in Blender (tools/blender/build_street_lamp.py) */
  streetLamp: 'models/street_lamp.glb',
  /** Meshy gem shop (CC BY 4.0), prepared by tools/blender/prepare_gem_shop.py */
  gemShop: 'models/gem_shop.glb',
  petShop: 'models/pet_shop.glb',
  fountain: 'models/goddess_fountain.glb',
  hero: 'models/adventurer.glb',
  treasures: 'models/treasures.glb',
  /** Float32 ground heights from Blender (grid in shared/config.ts heightfield) */
  heights: 'models/heights.bin',
  /** mesh names inside props.glb */
  propMeshes: {
    /** fluffy canopies, tinted per tree in the game; same variants as the trunks */
    canopies: ['canopy_0', 'canopy_1', 'canopy_2', 'canopy_3', 'canopy_4', 'canopy_5', 'canopy_6', 'canopy_7', 'canopy_8'],
    farCanopies: ['canopy_far_0', 'canopy_far_1', 'canopy_far_2', 'canopy_far_3', 'canopy_far_4', 'canopy_far_5', 'canopy_far_6', 'canopy_far_7', 'canopy_far_8'],
    trunks: ['trunk_0', 'trunk_1', 'trunk_2', 'trunk_3', 'trunk_4', 'trunk_5', 'trunk_6', 'trunk_7', 'trunk_8'],
    pines: ['pine_0', 'pine_1'],
    bush: 'bush_0',
    rocks: ['rock_0', 'rock_1', 'rock_2'],
    stone: 'stone',
    fern: 'fern',
    flower: 'flower',
    grass: 'grass',
    leafLitter: 'leaf_litter',
    gravel: 'bank_gravel',
    landmarks: { hut: 'landmark_hut', temple: 'landmark_temple', ruin: 'landmark_ruin' },
    bridge: 'landmark_bridge',
    /** abandoned-forest props: layout `props[].m` -> mesh `prop_<m>` */
    propPrefix: 'prop_',
    /** props that glow at night-ish: they get a soft additive halo */
    glowing: { lantern_post: [0.66, 1.88, 0, '#FFD27A', 1.6], crystal: [0, 0.8, 0, '#7FF3FF', 2.2], campfire: [0, 0.4, 0, '#FF9A3D', 2.4] },
  },

  /** animation clip names inside adventurer.glb */
  clips: { idle: 'Idle', walk: 'Walk', run: 'Run', search: 'Search', cheer: 'Cheer', sad: 'Sad' },
} as const;
