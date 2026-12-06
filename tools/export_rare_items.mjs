// Writes docs/RARE_ITEMS.md: the full 1000-item catalogue plus the next 30 daily treasures.
//   node --experimental-strip-types tools/export_rare_items.mjs
import { writeFileSync } from 'node:fs';
import { MATERIALS, OBJECTS, RARE_ITEM_COUNT, rareItem, rareItemForDay } from '../src/shared/rareItems.ts';

const items = Array.from({ length: RARE_ITEM_COUNT }, (_, i) => rareItem(i));
const count = (t) => items.filter((i) => i.tier === t).length;
const label = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: '★ Mythic' };
let md = `# Hidden Hoard: 1000 rare items\n\n${OBJECTS.length} treasures × ${MATERIALS.length} materials = **${RARE_ITEM_COUNT} unique items**. One is hidden each day; none repeats for 1000 days.\n\n`;
md += `| Tier | Items |\n|---|---|\n| Rare | ${count('rare')} |\n| Epic | ${count('epic')} |\n| Legendary | ${count('legendary')} |\n| ★ Mythic | ${count('mythic')} |\n\n`;
md += `## ★ The 20 Mythic treasures\n\n` + items.filter((i) => i.tier === 'mythic').map((i) => `- **${i.name}** (${i.value}): ${i.lore}`).join('\n') + '\n\n';
md += `## Next 30 daily treasures\n\n| Date | Item | Tier | Value |\n|---|---|---|---|\n`;
for (let d = 0; d < 30; d++) {
  const key = new Date(Date.UTC(2026, 11, 5 + d)).toISOString().slice(0, 10), it = rareItemForDay(key);
  md += `| ${key} | ${it.name} | ${label[it.tier]} | ${it.value} |\n`;
}
for (const m of MATERIALS) {
  md += `\n## ${m.name}\n\n| # | Item | Tier | Value | Lore |\n|---|---|---|---|---|\n`;
  for (const it of items.filter((i) => i.material.id === m.id)) md += `| ${it.index + 1} | ${it.name} | ${label[it.tier]} | ${it.value} | ${it.lore} |\n`;
}
writeFileSync('docs/RARE_ITEMS.md', md);
console.log('wrote docs/RARE_ITEMS.md', items.length, 'items', { rare: count('rare'), epic: count('epic'), legendary: count('legendary'), mythic: count('mythic') }, 'unique names', new Set(items.map((i) => i.name)).size);
