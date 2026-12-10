import { SignJWT } from 'jose';
import { UserProfile } from '../../../application/ports/UserRepository';

export const localAuthIssuer = 'parkflow-api';
export const localAuthAudience = 'parkflow-web';

export function loadLocalTokenSecret(environment: NodeJS.ProcessEnv = process.env): Uint8Array | undefined {
  const secret = environment.AUTH_JWT_SECRET;
  if (!secret) return undefined;
  if (Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('AUTH_JWT_SECRET must contain at least 32 bytes');
  }

  return new TextEncoder().encode(secret);
}

export function createLocalSessionToken(profile: UserProfile, secret: Uint8Array): Promise<string> {
  return new SignJWT({
    email: profile.email,
    name: profile.name,
    auth_method: 'password',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(localAuthIssuer)
    .setAudience(localAuthAudience)
    .setSubject(profile.subject)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(secret);
}
