const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const folder = path.resolve(__dirname, '../data/auth');
const file = path.join(folder, 'owner.json');
const sessionKey = path.join(folder, 'session.key');

fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
if (!fs.existsSync(sessionKey)) {
  fs.writeFileSync(
    sessionKey,
    crypto.randomBytes(64).toString('hex'),
    { mode: 0o600, flag: 'wx' }
  );
}

if (fs.existsSync(file)) {
  console.log('Owner account already exists.');
  process.exit(0);
}

const password = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');

if (password.length < 12) {
  console.error('Password must contain at least 12 characters.');
  process.exit(1);
}

const salt = crypto.randomBytes(32).toString('hex');
const hash = crypto.scryptSync(password, salt, 64).toString('hex');

fs.writeFileSync(file, JSON.stringify({
  username: 'owner',
  salt,
  hash
}, null, 2), { mode: 0o600, flag: 'wx' });

console.log('Private owner account created successfully');
