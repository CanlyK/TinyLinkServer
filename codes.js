// Short session-code generation for pairing.
//
// Codes are 6 characters drawn from an "unambiguous" alphabet: no 0/O, 1/I/L,
// so codes are easy to read aloud and type. Generated with crypto.randomInt for
// uniform, unpredictable values.

const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

function randomCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  }
  return code;
}

// Generate a code that is not already taken. `isTaken(code)` returns true if the
// code is in use. Retries on collision; with a 31^6 (~887M) space and only a
// handful of live sessions, collisions are astronomically rare, but we guard
// anyway.
function generateUniqueCode(isTaken) {
  let code = randomCode();
  while (isTaken(code)) {
    code = randomCode();
  }
  return code;
}

module.exports = { generateUniqueCode, ALPHABET, CODE_LENGTH };
