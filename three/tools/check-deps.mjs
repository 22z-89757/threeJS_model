import { readFileSync } from 'node:fs';

const { packages } = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const { dependencies, devDependencies } = packages[''];

// Vite's security fixes can also require a specific Rolldown version.
for (const name of [...Object.keys(dependencies), ...Object.keys(devDependencies), 'rolldown']) {
  const path = 'node_modules/' + name;
  try {
    const file = new URL('../' + path + '/package.json', import.meta.url);
    if (JSON.parse(readFileSync(file, 'utf8')).version !== packages[path].version) process.exit(1);
  } catch {
    process.exit(1);
  }
}
