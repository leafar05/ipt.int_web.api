import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const saltLength = 16;
const hashLength = 64;

function derivePasswordHash(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, hashLength, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<{ passwordHash: string; passwordSalt: string }> {
  const salt = randomBytes(saltLength);
  const hash = await derivePasswordHash(password, salt);
  return { passwordHash: hash.toString('hex'), passwordSalt: salt.toString('hex') };
}

export async function verifyPassword(password: string, passwordHash: string, passwordSalt: string): Promise<boolean> {
  const expectedHash = Buffer.from(passwordHash, 'hex');
  const salt = Buffer.from(passwordSalt, 'hex');
  if (expectedHash.length !== hashLength || salt.length !== saltLength) {
    throw new Error('Password account contains an invalid credential hash');
  }

  const actualHash = await derivePasswordHash(password, salt);
  return timingSafeEqual(actualHash, expectedHash);
}
