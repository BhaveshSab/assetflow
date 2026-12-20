import fs from 'node:fs';
import yaml from 'js-yaml';
const file = 'infra/docker-compose.yml';
const doc = yaml.load(fs.readFileSync(file, 'utf8'));
console.log(`# published ports from ${file}`);
let published = 0;
for (const [name, svc] of Object.entries(doc.services || {})) {
  const ports = svc.ports || [];
  for (const p of ports) {
    published++;
    const spec = typeof p === 'string' ? p : `${p.published}:${p.target}`;
    const host = spec.split(':')[0];
    const loopbackOnly = host === '127.0.0.1';
    console.log(`${name}: ${spec} ${loopbackOnly ? '(loopback only)' : '(public bind)'}`);
  }
  if (!ports.length) console.log(`${name}: no published ports`);
}
console.log(`total published port entries: ${published}`);
console.log('networks.backend.internal =', doc.networks?.backend?.internal);
