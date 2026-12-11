// Read-only, bounded check of known local secrets, reachable Git blobs and logs.
// This is evidence for the audit, not a claim of exhaustive secret detection.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parseEnv } = require('node:util');
const root = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 64 * 1024 * 1024 });
const args = process.argv.slice(2); const environments = [path.join(root, '.env')]; const logs = [];
for (let i = 0; i < args.length; i += 2) {
  if (!args[i + 1] || !['--extra-env', '--logs'].includes(args[i])) throw new Error('Use --extra-env <path> or --logs <path>.');
  (args[i] === '--extra-env' ? environments : logs).push(path.resolve(args[i + 1]));
}
const secrets = environments.flatMap(file => Object.entries(parseEnv(fs.readFileSync(file, 'utf8')))
  .filter(([key, value]) => (key.endsWith('PASSWORD') || key === 'JWT_SECRET') && value).map(([, value]) => value));
if (secrets.length < 5) throw new Error('Expected configured credentials; refusing an incomplete known-secret check.');
function inspect(buffer, label) {
  const text = buffer.toString('utf8');
  if (secrets.some(secret => text.includes(secret))) throw new Error(`Known private value found in ${label}; contents withheld.`);
  if (/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/.test(text)) throw new Error(`JWT-shaped value found in ${label}; contents withheld.`);
  if (/\$2[aby]\$\d{2}\$[A-Za-z0-9./]{53}/.test(text)) throw new Error(`Password hash found in ${label}; contents withheld.`);
}
function privateFilename(name) { const base = path.basename(name); return (base === '.env' || base.startsWith('.env.')) && !base.endsWith('.example'); }
const files = [...new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard').toString().split('\0').filter(Boolean))];
for (const file of files) {
  if (privateFilename(file)) throw new Error('Private environment file tracked or not ignored.');
  if (fs.existsSync(path.join(root, file))) inspect(fs.readFileSync(path.join(root, file)), file);
}
const objects = git('rev-list', '--objects', '--all').toString().trim().split('\n');
for (const item of objects) { const name = item.slice(41); if (name && privateFilename(name)) throw new Error('Private environment file found in reachable history.'); }
const ids = objects.map(line => line.split(' ')[0]);
const batch = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: ids.join('\n') + '\n', maxBuffer: 64 * 1024 * 1024 });
let cursor = 0; let blobs = 0;
while (cursor < batch.length) {
  const end = batch.indexOf(10, cursor); const [id, type, length] = batch.subarray(cursor, end).toString().split(' ');
  const size = Number(length); if (!Number.isSafeInteger(size)) throw new Error('Invalid Git object response.');
  cursor = end + 1;
  if (type === 'blob') { inspect(batch.subarray(cursor, cursor + size), `Git blob ${id}`); blobs++; }
  cursor += size + 1;
}
for (const file of logs) inspect(fs.readFileSync(file), path.basename(file));
console.log(JSON.stringify({ worktreeFiles: files.length, reachableCommits: Number(git('rev-list', '--count', '--all').toString()),
  reachableBlobs: blobs, serviceLogFiles: logs.length, configuredSecretValues: secrets.length,
  knownSecretMatches: 0, jwtShapedMatches: 0, bcryptHashMatches: 0, privateEnvFilesInHistory: 0,
  limitation: 'Known configured values and common token/hash patterns only; not proof that every possible secret format is absent.' }, null, 2));
