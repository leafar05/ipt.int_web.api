import { Request, Response } from 'express';
import { decodeJwt, jwtVerify } from 'jose';
import { createLocalSessionToken } from '../src/interfaces/rest/auth/sessionToken';
import { createGoogleAuthMiddleware } from '../src/interfaces/rest/auth/googleAuth';

jest.mock('jose', () => {
  class MockJOSEError extends Error {}
  class MockSignJWT {
    setProtectedHeader() { return this; }
    setIssuer() { return this; }
    setAudience() { return this; }
    setSubject() { return this; }
    setIssuedAt() { return this; }
    setExpirationTime() { return this; }
    sign() { return Promise.resolve('signed-local-session-token'); }
  }

  return {
    SignJWT: MockSignJWT,
    createRemoteJWKSet: jest.fn(() => ({})),
    decodeJwt: jest.fn(() => ({ iss: 'parkflow-api' })),
    errors: {
      JOSEError: MockJOSEError,
      JWKSTimeout: class extends MockJOSEError {},
      JWKSInvalid: class extends MockJOSEError {},
      JWKSMultipleMatchingKeys: class extends MockJOSEError {},
    },
    jwtVerify: jest.fn().mockResolvedValue({
      payload: {
        sub: 'local_test-user',
        email: 'user@example.com',
        name: 'Test User',
        auth_method: 'password',
      },
    }),
  };
});

const secretValue = 'test-secret-with-at-least-thirty-two-bytes';
const secret = new TextEncoder().encode(secretValue);

describe('local password session authentication', () => {
  afterEach(() => {
    delete process.env.AUTH_JWT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
  });

  it('accepts a valid API-signed password session', async () => {
    process.env.AUTH_JWT_SECRET = secretValue;
    process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
    const token = await createLocalSessionToken({
      id: 'profile-id',
      subject: 'local_test-user',
      email: 'user@example.com',
      name: 'Test User',
      admin: false,
    }, secret);
    expect(token).toBe('signed-local-session-token');
    jest.mocked(decodeJwt).mockReturnValue({ iss: 'parkflow-api' });
    const request = {
      header: jest.fn().mockReturnValue(`Bearer ${token}`),
    } as unknown as Request;
    const response = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    } as unknown as Response;
    const next = jest.fn();

    await createGoogleAuthMiddleware()(request, response, next);

    expect(request.auth).toEqual({
      subject: 'local_test-user',
      email: 'user@example.com',
      name: 'Test User',
      authProvider: 'password',
    });
    expect(response.status).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(jwtVerify).toHaveBeenCalledWith(
      token,
      secret,
      expect.objectContaining({
        issuer: 'parkflow-api',
        audience: 'parkflow-web',
        algorithms: ['HS256'],
      }),
    );
  });
});
