import { Request, Response } from 'express';
import UseCases from '../src/application/use-cases';
import { hashPassword, verifyPassword } from '../src/interfaces/rest/auth/passwords';
import UserController from '../src/interfaces/rest/controllers/UserController';

jest.mock('jose', () => {
  class MockSignJWT {
    setProtectedHeader() { return this; }
    setIssuer() { return this; }
    setAudience() { return this; }
    setSubject() { return this; }
    setIssuedAt() { return this; }
    setExpirationTime() { return this; }
    sign() { return Promise.resolve('signed-test-token'); }
  }

  return { SignJWT: MockSignJWT };
});

describe('UserController profile registration', () => {
  it('creates an administrator profile only for an allowlisted verified email', async () => {
    const findOrCreateGoogleUser = jest.fn().mockResolvedValue({
      id: 'profile-id',
      subject: 'google-subject',
      email: 'admin@example.com',
      admin: true,
    });
    const controller = new UserController({
      users: { findOrCreateGoogleUser },
    } as unknown as UseCases, 'Admin@example.com');
    const json = jest.fn();

    await controller.me(
      {
        auth: { subject: 'google-subject', email: 'admin@example.com' },
      } as Request,
      { json } as unknown as Response,
    );

    expect(findOrCreateGoogleUser).toHaveBeenCalledWith(
      { subject: 'google-subject', email: 'admin@example.com' },
      true,
    );
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ admin: true }));
  });

  it('defaults authenticated users outside the allowlist to normal', async () => {
    const findOrCreateGoogleUser = jest.fn().mockResolvedValue({
      id: 'profile-id',
      subject: 'google-subject',
      email: 'user@example.com',
      admin: false,
    });
    const controller = new UserController({
      users: { findOrCreateGoogleUser },
    } as unknown as UseCases, 'admin@example.com');

    await controller.me(
      {
        auth: { subject: 'google-subject', email: 'user@example.com' },
      } as Request,
      { json: jest.fn() } as unknown as Response,
    );

    expect(findOrCreateGoogleUser).toHaveBeenCalledWith(
      { subject: 'google-subject', email: 'user@example.com' },
      false,
    );
  });

  it('authenticates password accounts and issues a signed API session', async () => {
    const password = 'a-secure-test-password';
    const credentials = await hashPassword(password);
    const account = {
      id: 'profile-id',
      subject: 'local_test-user',
      email: 'user@example.com',
      name: 'Test User',
      admin: false,
      ...credentials,
    };
    const findPasswordAccountByEmail = jest.fn().mockResolvedValue(account);
    const secret = new TextEncoder().encode('test-secret-with-at-least-thirty-two-bytes');
    const controller = new UserController({
      users: { findPasswordAccountByEmail },
    } as unknown as UseCases, '', secret);
    const json = jest.fn();

    await controller.login(
      { body: { email: ' USER@example.com ', password } } as Request,
      { json } as unknown as Response,
    );

    const token = json.mock.calls[0][0].token as string;
    expect(token).toBe('signed-test-token');
    expect(json.mock.calls[0][0]).not.toHaveProperty('passwordHash');
  });

  it('returns a generic authentication error for incorrect passwords', async () => {
    const credentials = await hashPassword('a-secure-test-password');
    const status = jest.fn().mockReturnThis();
    const json = jest.fn();
    const controller = new UserController({
      users: {
        findPasswordAccountByEmail: jest.fn().mockResolvedValue({
          id: 'profile-id',
          subject: 'local_test-user',
          email: 'user@example.com',
          admin: false,
          ...credentials,
        }),
      },
    } as unknown as UseCases, '', new TextEncoder().encode('test-secret-with-at-least-thirty-two-bytes'));

    await controller.login(
      { body: { email: 'user@example.com', password: 'wrong-password' } } as Request,
      { status, json } as unknown as Response,
    );

    expect(status).toHaveBeenCalledWith(401);
    expect(json).toHaveBeenCalledWith({ error: 'Email ou palavra-passe inválidos.' });
  });

  it('creates normal accounts with a password hash rather than storing plaintext', async () => {
    const createPasswordAccount = jest.fn().mockImplementation(async (account) => ({
      id: 'profile-id',
      subject: 'local_test-user',
      email: account.email,
      name: account.name,
      admin: false,
    }));
    const controller = new UserController({
      users: { createPasswordAccount },
    } as unknown as UseCases, '', new TextEncoder().encode('test-secret-with-at-least-thirty-two-bytes'));
    const status = jest.fn().mockReturnThis();
    const json = jest.fn();
    const password = 'another-secure-password';
    const request = {
      body: { email: 'new@example.com', name: 'New User', password },
      auth: { subject: 'google-admin', email: 'admin@example.com', authProvider: 'google' },
    } as Request;

    await controller.createPasswordAccount(request, { status, json } as unknown as Response);

    const savedAccount = createPasswordAccount.mock.calls[0][0];
    expect(savedAccount).not.toHaveProperty('password');
    expect(await verifyPassword(password, savedAccount.passwordHash, savedAccount.passwordSalt)).toBe(true);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ admin: false }));
    expect(status).toHaveBeenCalledWith(201);
  });

  it('grants password administrator access only to an allowlisted email', async () => {
    const createPasswordAccount = jest.fn().mockResolvedValue({
      id: 'profile-id',
      subject: 'local_admin-user',
      email: 'admin@example.com',
      admin: true,
    });
    const controller = new UserController({
      users: { createPasswordAccount },
    } as unknown as UseCases, 'Admin@example.com', new TextEncoder().encode('test-secret-with-at-least-thirty-two-bytes'));

    await controller.createPasswordAccount(
      {
        body: {
          email: 'admin@example.com',
          name: 'Admin',
          password: 'a-secure-test-password',
        },
        auth: { subject: 'google-admin', email: 'admin@example.com', authProvider: 'google' },
      } as Request,
      {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      } as unknown as Response,
    );

    expect(createPasswordAccount.mock.calls[0][0]).toEqual(expect.objectContaining({
      email: 'admin@example.com',
      admin: true,
    }));
  });

  it('rejects admin-only actions for normal users', async () => {
    const isAdministrator = jest.fn().mockResolvedValue(false);
    const controller = new UserController({
      users: { isAdministrator },
    } as unknown as UseCases);
    const status = jest.fn().mockReturnThis();
    const json = jest.fn();
    const next = jest.fn();

    await controller.requireAdmin(
      {
        auth: { subject: 'normal-user', email: 'user@example.com', authProvider: 'google' },
      } as Request,
      { status, json } as unknown as Response,
      next,
    );

    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({ error: 'Administrator access is required' });
    expect(next).not.toHaveBeenCalled();
  });
});
