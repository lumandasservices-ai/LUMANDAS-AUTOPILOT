const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const {
  getOwnerSessionVersion,
  isSessionCurrent,
  readOwner,
  resetOwnerPassword
} = require('./owner-password-reset');

function createAuthFolder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumandas-recovery-'));
  const folder = path.join(root, 'auth');
  fs.mkdirSync(folder, { mode: 0o700 });
  const salt = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(path.join(folder, 'owner.json'), JSON.stringify({
    username: 'owner',
    salt,
    hash: crypto.scryptSync('previous test password', salt, 64).toString('hex'),
    customSetting: 'preserve-me'
  }), { mode: 0o600 });
  fs.writeFileSync(path.join(folder, 'session.key'), 'a'.repeat(128), {
    mode: 0o600
  });
  fs.writeFileSync(path.join(root, 'business-data.json'), '{"keep":true}');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, folder };
}

test('password recovery changes only the owner password and invalidates old sessions', t => {
  const { root, folder } = createAuthFolder(t);
  const previousSession = { authenticated: true, ownerSessionVersion: 0 };
  const oldKey = fs.readFileSync(path.join(folder, 'session.key'), 'utf8');

  const result = resetOwnerPassword({
    folder,
    password: 'a new long test password'
  });
  const owner = readOwner(folder);
  const actualHash = crypto.scryptSync(
    'a new long test password', owner.salt, 64
  ).toString('hex');

  assert.equal(owner.username, 'owner');
  assert.equal(owner.customSetting, 'preserve-me');
  assert.equal(owner.hash, actualHash);
  assert.equal(owner.sessionVersion, 1);
  assert.equal(result.sessionVersion, 1);
  assert.equal(result.sessionKeyRotated, true);
  assert.notEqual(fs.readFileSync(path.join(folder, 'session.key'), 'utf8'), oldKey);
  assert.equal(getOwnerSessionVersion(folder), 1);
  assert.equal(isSessionCurrent(previousSession, owner.sessionVersion), false);
  assert.equal(isSessionCurrent({
    authenticated: true,
    ownerSessionVersion: 1
  }, owner.sessionVersion), true);
  assert.equal(fs.readFileSync(path.join(root, 'business-data.json'), 'utf8'), '{"keep":true}');
  assert.equal(fs.statSync(path.join(folder, 'owner.json')).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.join(folder, 'session.key')).mode & 0o777, 0o600);
});

test('password recovery rejects weak passwords without changing owner data', t => {
  const { folder } = createAuthFolder(t);
  const before = fs.readFileSync(path.join(folder, 'owner.json'), 'utf8');

  assert.throws(
    () => resetOwnerPassword({ folder, password: 'short' }),
    /12 to 1024 characters/
  );
  assert.equal(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'), before);
});

test('local recovery rejects non-interactive input before touching the account', () => {
  const script = path.resolve(__dirname, '../../scripts/reset-owner-password.js');
  const result = spawnSync(process.execPath, [script], {
    cwd: path.resolve(__dirname, '../..'),
    input: 'do-not-read-this-password\n',
    encoding: 'utf8'
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Run recovery interactively/);
  assert.equal(result.stdout.includes('do-not-read-this-password'), false);
});