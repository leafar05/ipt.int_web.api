import { NextFunction, Request, RequestHandler, Response } from 'express';
import { DuplicatePasswordAccountError } from '../../../application/ports/UserRepository';
import UseCases from '../../../application/use-cases';
import { hashPassword, verifyPassword } from '../auth/passwords';
import { createLocalSessionToken, loadLocalTokenSecret } from '../auth/sessionToken';

const dummyPasswordHash = '0'.repeat(128);
const dummyPasswordSalt = '0'.repeat(32);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @openapi
 * components:
 *   schemas:
 *     UserProfile:
 *       type: object
 *       required: [id, subject, email, admin]
 *       properties:
 *         id: { type: string }
 *         subject: { type: string }
 *         email: { type: string, format: email }
 *         name: { type: string }
 *         admin: { type: boolean }
 * /auth/login:
 *   post:
 *     summary: Sign in with an administrator-created email and password account
 *     tags: [Authentication]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email }
 *               password: { type: string, minLength: 12 }
 *     responses:
 *       200: { description: A signed session token }
 *       401: { description: Invalid email or password }
 *       429: { description: Too many login attempts }
 * /auth/me:
 *   get:
 *     summary: Get or create the authenticated user's profile
 *     tags: [Authentication]
 *     responses:
 *       200:
 *         description: Authenticated user profile
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/UserProfile' }
 *       401: { description: A valid Google ID token is required }
 * /admin/accounts:
 *   post:
 *     summary: Create a password account as an administrator
 *     tags: [Administration]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, name, password]
 *             properties:
 *               email: { type: string, format: email }
 *               name: { type: string, maxLength: 80 }
 *               password: { type: string, minLength: 12, maxLength: 128 }
 *     responses:
 *       201: { description: Password account created; administrator access is granted only to allowlisted emails }
 *       403: { description: Administrator access required }
 *       409: { description: An account with this email already exists }
 */
export default class UserController {
  private readonly adminEmails: Set<string>;
  private readonly tokenSecret: Uint8Array | undefined;

  constructor(
    private readonly useCases: UseCases,
    adminEmails = process.env.ADMIN_EMAILS ?? '',
    tokenSecret = loadLocalTokenSecret(),
  ) {
    this.tokenSecret = tokenSecret;
    this.adminEmails = new Set(
      adminEmails.split(',').map((email) => email.trim().toLocaleLowerCase()).filter(Boolean),
    );
  }

  login = async (request: Request, response: Response): Promise<void> => {
    if (!this.tokenSecret) {
      response.status(503).json({ error: 'Password sign-in is not configured on this API' });
      return;
    }

    const body = this.objectBody(request.body);
    const email = typeof body.email === 'string' ? body.email.trim().toLocaleLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!emailPattern.test(email) || password.length < 1 || password.length > 128) {
      await verifyPassword(password.slice(0, 128), dummyPasswordHash, dummyPasswordSalt);
      response.status(401).json({ error: 'Email ou palavra-passe inválidos.' });
      return;
    }

    const account = await this.useCases.users.findPasswordAccountByEmail(email);
    const passwordMatches = await verifyPassword(
      password,
      account?.passwordHash ?? dummyPasswordHash,
      account?.passwordSalt ?? dummyPasswordSalt,
    );
    if (!account || !passwordMatches) {
      response.status(401).json({ error: 'Email ou palavra-passe inválidos.' });
      return;
    }

    response.json({
      token: await createLocalSessionToken(account, this.tokenSecret),
    });
  };

  requireAdmin: RequestHandler = async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    if (!request.auth) {
      response.status(401).json({ error: 'A valid session is required' });
      return;
    }
    if (!await this.useCases.users.isAdministrator(request.auth.subject)) {
      response.status(403).json({ error: 'Administrator access is required' });
      return;
    }
    next();
  };

  createPasswordAccount = async (request: Request, response: Response): Promise<void> => {
    if (!this.tokenSecret) {
      response.status(503).json({ error: 'Password sign-in is not configured on this API' });
      return;
    }

    const body = this.objectBody(request.body);
    const email = typeof body.email === 'string' ? body.email.trim().toLocaleLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!emailPattern.test(email)) throw new Error('Introduz um endereço de email válido.');
    if (name.length < 1 || name.length > 80) throw new Error('O nome deve ter entre 1 e 80 caracteres.');
    if (password.length < 12 || password.length > 128) {
      throw new Error('A palavra-passe deve ter entre 12 e 128 caracteres.');
    }
    if (!request.auth) {
      response.status(401).json({ error: 'A valid session is required' });
      return;
    }
    const createdBy = request.auth.subject;

    const credentials = await hashPassword(password);
    try {
      const profile = await this.useCases.users.createPasswordAccount({
        email,
        name,
        ...credentials,
        createdBy,
        admin: this.adminEmails.has(email),
      });
      response.status(201).json(profile);
    } catch (error) {
      if (!(error instanceof DuplicatePasswordAccountError)) throw error;
      response.status(409).json({ error: 'Já existe uma conta com este email.' });
    }
  };

  me = async (request: Request, response: Response): Promise<void> => {
    const identity = request.auth;
    if (!identity) {
      response.status(401).json({ error: 'A Google ID token is required' });
      return;
    }

    const profile = identity.authProvider === 'password'
      ? await this.useCases.users.getProfileBySubject(identity.subject)
      : await this.useCases.users.findOrCreateGoogleUser(
        identity,
        this.adminEmails.has(identity.email.toLocaleLowerCase()),
      );
    if (!profile) {
      response.status(401).json({ error: 'The account is no longer available' });
      return;
    }
    response.json(profile);
  };

  private objectBody(body: unknown): Record<string, unknown> {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new Error('Request body must be a JSON object');
    }
    return body as Record<string, unknown>;
  }
}
