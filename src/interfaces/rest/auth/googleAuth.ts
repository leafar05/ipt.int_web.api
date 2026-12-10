import { NextFunction, Request, RequestHandler, Response } from 'express';
import { createRemoteJWKSet, decodeJwt, errors, jwtVerify } from 'jose';
import { loadLocalTokenSecret, localAuthAudience, localAuthIssuer } from './sessionToken';

export interface GoogleAuthConfig {
  clientId: string;
}

export interface AuthenticatedUser {
  subject: string;
  email: string;
  name?: string;
  hostedDomain?: string;
  authProvider: 'google' | 'password';
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

export function loadGoogleAuthConfig(environment: NodeJS.ProcessEnv = process.env): GoogleAuthConfig {
  const clientId = environment.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID must be the Google OAuth web client ID');
  }

  return { clientId };
}

export function createGoogleAuthMiddleware(config = loadGoogleAuthConfig()): RequestHandler {
  const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  const localTokenSecret = loadLocalTokenSecret();

  return async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    const authorization = request.header('authorization');
    const idToken = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!idToken) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      response.status(401).json({ error: 'A Google ID token is required' });
      return;
    }

    let unverifiedIssuer: unknown;
    try {
      unverifiedIssuer = decodeJwt(idToken).iss;
    } catch {
      unverifiedIssuer = undefined;
    }

    if (unverifiedIssuer === localAuthIssuer) {
      if (!localTokenSecret) {
        response.status(503).json({ error: 'Password sign-in is not configured' });
        return;
      }

      try {
        const { payload } = await jwtVerify(idToken, localTokenSecret, {
          issuer: localAuthIssuer,
          audience: localAuthAudience,
          algorithms: ['HS256'],
        });
        const subject = payload.sub;
        const email = payload.email;
        if (
          typeof subject !== 'string' ||
          typeof email !== 'string' ||
          payload.auth_method !== 'password'
        ) {
          response.status(401).json({ error: 'Invalid or expired session token' });
          return;
        }

        request.auth = {
          subject,
          email,
          name: typeof payload.name === 'string' ? payload.name : undefined,
          authProvider: 'password',
        };
        next();
      } catch (error) {
        if (error instanceof errors.JOSEError) {
          response.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
          response.status(401).json({ error: 'Invalid or expired session token' });
          return;
        }

        console.error('Password session verification failed:', error);
        response.status(503).json({ error: 'Unable to verify session token' });
      }
      return;
    }

    let payload;
    try {
      ({ payload } = await jwtVerify(idToken, jwks, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: config.clientId,
      }));
    } catch (error) {
      if (error instanceof errors.JWKSTimeout
        || error instanceof errors.JWKSInvalid
        || error instanceof errors.JWKSMultipleMatchingKeys) {
        console.error('Google signing-key verification failed:', error);
        response.status(503).json({ error: 'Unable to verify ID token' });
        return;
      }

      if (error instanceof errors.JOSEError) {
        response.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
        response.status(401).json({ error: 'Invalid or expired Google ID token' });
        return;
      }

      console.error('Google ID token verification failed:', error);
      response.status(503).json({ error: 'Unable to verify ID token' });
      return;
    }

    const subject = payload.sub;
    const email = payload.email;
    const hostedDomain = payload.hd;
    if (
      typeof subject !== 'string' ||
      typeof email !== 'string' ||
      payload.email_verified !== true ||
      !email.toLocaleLowerCase().endsWith('@ipt.pt') ||
      (hostedDomain !== undefined && hostedDomain !== 'ipt.pt')
    ) {
      response.status(403).json({ error: 'A Google-verified account is required' });
      return;
    }

    request.auth = {
      subject,
      email,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      hostedDomain: typeof hostedDomain === 'string' ? hostedDomain : undefined,
      authProvider: 'google',
    };
    next();
  };
}
