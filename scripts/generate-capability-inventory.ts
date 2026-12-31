// Regenerates docs/CAPABILITY_INVENTORY.md from src/lab/capabilityInventory.ts.
// Run: npx vite-node scripts/generate-capability-inventory.ts
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CAPABILITY_INVENTORY, countByStatus, inventoryDomains, SOURCES } from '../src/lab/capabilityInventory';

const lines: string[] = [];
const counts = countByStatus();
lines.push('# Master capability inventory', '');
lines.push('Generated from `src/lab/capabilityInventory.ts` by `scripts/generate-capability-inventory.ts`. Edit the data file, then regenerate. The test `src/lab/capabilityInventory.test.ts` enforces the evidence rules.', '');
lines.push('Status meanings: **functional** = interaction works and a test file covers it; **modelled** = a tested solver, behavioural, or analytic model, not a physical equivalent; **partial** = some of the item works, the limitation says what is missing; **planned** = not implemented, no test claims.', '');
lines.push(`Totals: ${CAPABILITY_INVENTORY.length} items · functional ${counts.functional} · modelled ${counts.modelled} · partial ${counts.partial} · planned ${counts.planned}. **No item is marked validated** against hardware, datasheets, or physical instruments.`, '');
for (const domain of inventoryDomains()) {
  lines.push(`## ${domain}`, '');
  lines.push('| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const item of CAPABILITY_INVENTORY.filter((candidate) => candidate.domain === domain)) {
    const tests = item.tests.length ? item.tests.map((file) => `\`${file}\``).join('<br>') : '—';
    const yes = (flag: boolean) => (flag ? 'yes' : 'no');
    lines.push(`| \`${item.id}\` | ${item.title} | ${item.status} | ${item.level} | ${yes(item.researched)} | ${yes(item.implemented)} | ${yes(item.tested)} | ${tests} | ${item.limitations} |`);
  }
  lines.push('');
}
lines.push('## Research references', '');
lines.push('Each reference is recorded with its licence. Only concepts and public behaviour are used; no third-party source code is copied into this project.', '');
for (const [key, value] of Object.entries(SOURCES)) lines.push(`- \`${key}\`: ${value}`);
lines.push('');
lines.push('## Adding a discovery', '');
lines.push('1. Add an item to `CAPABILITY_INVENTORY` with its domain, level, sources, and limitations.');
lines.push('2. Set `implemented` and `tested` only when code and a test file exist. Set `status` to `planned` otherwise.');
lines.push('3. Run `npx vite-node scripts/generate-capability-inventory.ts`, then `npx vitest run src/lab/capabilityInventory.test.ts`.', '');
writeFileSync(resolve(process.cwd(), 'docs/CAPABILITY_INVENTORY.md'), lines.join('\n'));
console.log(`wrote docs/CAPABILITY_INVENTORY.md (${CAPABILITY_INVENTORY.length} items)`);
