const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEFAULT_FOLDER = path.resolve(__dirname, '../../data/auth');

function readOwner(folder = DEFAULT_FOLDER) {
  const owner = JSON.parse(
    fs.readFileSync(path.join(folder, 'owner.json'), 'utf8')
  );

  if (typeof owner.username !== 'string' ||
      typeof owner.salt !== 'string' ||
      typeof owner.hash !== 'string' ||
      !/^[a-f0-9]{128}$/i.test(owner.hash) ||
      (owner.sessionVersion !== undefined &&
       (!Number.isSafeInteger(owner.sessionVersion) ||
        owner.sessionVersion < 0))) {
    throw new Error('Owner account data is invalid; recovery stopped.');
  }

  return owner;
}

function getOwnerSessionVersion(folder = DEFAULT_FOLDER) {
  const version = readOwner(folder).sessionVersion;
  return Number.isSafeInteger(version) ? version : 0;
}

function isSessionCurrent(session, ownerSessionVersion) {
  return session?.authenticated === true &&
    session.ownerSessionVersion === ownerSessionVersion;
}

function validatePassword(password) {
  if (typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 1024) {
    throw new Error('Password must contain 12 to 1024 characters.');
  }
}

function stagePrivateFile(file, contents) {
  const temporary = `${file}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  let descriptor;
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(descriptor, contents);
    fs.fsyncSync(descriptor);
  } catch (error) {
    if (descriptor !== undefined) {
      try {
        fs.closeSync(descriptor);
      } catch {
        // Continue cleanup after a failed write.
      }
    }
    try {
      fs.unlinkSync(temporary);
    } catch {
      // The temporary path may not have been created.
    }
    throw error;
  }
  try {
    fs.closeSync(descriptor);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch {
      // Best-effort cleanup of an incomplete recovery file.
    }
    throw error;
  }
  return temporary;
}

function resetOwnerPassword({ folder = DEFAULT_FOLDER, password }) {
  validatePassword(password);

  const ownerFile = path.join(folder, 'owner.json');
  const sessionKeyFile = path.join(folder, 'session.key');
  const owner = readOwner(folder);
  const salt = crypto.randomBytes(32).toString('hex');
  const currentVersion = getOwnerSessionVersion(folder);
  if (currentVersion >= Number.MAX_SAFE_INTEGER) {
    throw new Error('Owner session version cannot be safely advanced.');
  }
  const sessionVersion = currentVersion + 1;
  const updatedOwner = {
    ...owner,
    salt,
    hash: crypto.scryptSync(password, salt, 64).toString('hex'),
    sessionVersion
  };

  let ownerTemporary;
  let keyTemporary;
  try {
    ownerTemporary = stagePrivateFile(
      ownerFile,
      `${JSON.stringify(updatedOwner, null, 2)}\n`
    );
    keyTemporary = stagePrivateFile(
      sessionKeyFile,
      `${crypto.randomBytes(64).toString('hex')}\n`
    );

    fs.renameSync(ownerTemporary, ownerFile);
    ownerTemporary = null;
    fs.chmodSync(ownerFile, 0o600);

    let sessionKeyRotated = false;
    try {
      fs.renameSync(keyTemporary, sessionKeyFile);
      keyTemporary = null;
      fs.chmodSync(sessionKeyFile, 0o600);
      sessionKeyRotated = true;
    } catch {
      // Session versioning still invalidates all previously authenticated sessions.
    }

    return { sessionVersion, sessionKeyRotated };
  } finally {
    for (const temporary of [ownerTemporary, keyTemporary]) {
      if (temporary) {
        try {
          fs.unlinkSync(temporary);
        } catch {
          // Temporary recovery files are best-effort cleanup only.
        }
      }
    }
  }
}

module.exports = {
  readOwner,
  getOwnerSessionVersion,
  isSessionCurrent,
  resetOwnerPassword
};