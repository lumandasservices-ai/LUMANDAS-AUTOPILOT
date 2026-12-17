const fs = require('fs');
const path = require('path');
const { resetOwnerPassword } = require('../src/modules/owner-password-reset');

const workspace = path.resolve(__dirname, '..');
const authFolder = path.join(workspace, 'data', 'auth');

function verifyWorkspace() {
  if (process.cwd() !== workspace) {
    throw new Error('Run this command from the LUMANDA\'S AUTOPILOT workspace root.');
  }

  const packageJson = JSON.parse(
    fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')
  );
  if (packageJson.name !== 'lumandas-autopilot' ||
      !fs.existsSync(path.join(workspace, '.git')) ||
      !fs.existsSync(path.join(authFolder, 'owner.json'))) {
    throw new Error('This does not appear to be the initialized owner workspace.');
  }
}

function readHidden(prompt) {
  const input = process.stdin;
  const output = process.stdout;
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('Run recovery interactively in the Codespaces terminal; piped input is not accepted.');
  }

  return new Promise((resolve, reject) => {
    const wasRaw = input.isRaw;
    let value = '';
    let finished = false;

    function finish(error) {
      if (finished) return;
      finished = true;
      input.off('data', onData);
      input.setRawMode(wasRaw);
      output.write('\n');
      if (error) reject(error);
      else resolve(value);
    }

    function onData(chunk) {
      for (const character of chunk) {
        if (character === '\u0003') {
          finish(new Error('Password recovery cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = Array.from(value).slice(0, -1).join('');
        } else if (character >= ' ' && character !== '\u007f') {
          value += character;
        }
      }
    }

    output.write(prompt);
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.on('data', onData);
    input.resume();
  });
}

async function main() {
  verifyWorkspace();
  const password = await readHidden('New owner password (12+ characters): ');
  const confirmation = await readHidden('Confirm new password: ');
  if (password !== confirmation) {
    throw new Error('Passwords do not match. No account data was changed.');
  }

  const result = resetOwnerPassword({ folder: authFolder, password });
  if (!result.sessionKeyRotated) {
    console.error('Password reset completed; session versioning invalidated previous sessions, but the signing key could not be rotated.');
    return;
  }
  console.log('Owner password reset. Previous sessions are invalidated.');
}

main().catch(error => {
  console.error(error.message || 'Password recovery failed.');
  process.exitCode = 1;
});