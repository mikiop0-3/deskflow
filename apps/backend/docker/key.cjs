// The API and migration job each mount their own project-local key volume.
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { readFileSync, writeFileSync, linkSync, unlinkSync } = require('node:fs');

function loadKey(path) {
  try {
    return readFileSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  // Concurrent migration commands must all use the same fully written key.
  const temp = path + '.' + randomUUID();
  writeFileSync(temp, randomBytes(32), { mode: 0o600, flag: 'wx' });
  try {
    linkSync(temp, path);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    unlinkSync(temp);
  }
  return readFileSync(path);
}

function derive(key, purpose) {
  if (key.length !== 32) throw new Error('Invalid local key. Restore the original key volume.');
  if (!['ADMIN', 'AGENT', 'EMPLOYEE', 'JWT'].includes(purpose)) throw new Error('Unknown credential.');
  return createHmac('sha256', key).update('deskflow/v1/' + purpose).digest('hex');
}

if (require.main === module) {
  const key = loadKey('/run/deskflow-local/key');
  process.stdout.write(derive(key, process.argv[2]));
}
module.exports = { loadKey, derive };
