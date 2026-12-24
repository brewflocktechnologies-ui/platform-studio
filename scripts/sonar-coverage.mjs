// Merges every package's coverage/lcov.info into coverage-sonar/lcov.info with paths from the repository root.
// Each package's report names files relative to the package, so SonarQube (run from the root) finds none of them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const packages = ['apps/dashboard', 'packages/embed', 'packages/embed-auth', 'packages/engine', 'packages/react'];
const merged = [];
for (const pkg of packages) {
  const file = join(pkg, 'coverage', 'lcov.info');
  if (!existsSync(file)) {
    console.warn(`no ${file}: run "pnpm test:coverage" first`);
    continue;
  }
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    merged.push(line.startsWith('SF:') ? `SF:${pkg}/${line.slice(3).replaceAll('\\', '/')}` : line);
  }
}
mkdirSync('coverage-sonar', { recursive: true });
writeFileSync(join('coverage-sonar', 'lcov.info'), merged.join('\n'));
console.log(`coverage-sonar/lcov.info: ${merged.filter((l) => l.startsWith('SF:')).length} files`);
