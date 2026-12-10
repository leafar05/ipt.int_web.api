import { Collection, Db, Document } from 'mongodb';
import { randomUUID } from 'node:crypto';
import UserRepository, {
  DuplicatePasswordAccountError,
  GoogleIdentity,
  NewPasswordAccount,
  PasswordAccount,
  UserProfile,
} from '../../application/ports/UserRepository';

interface MongoUserDocument extends Document {
  subject: string;
  email: string;
  name?: string;
  admin: boolean;
  authProvider?: 'google' | 'password';
  passwordHash?: string;
  passwordSalt?: string;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

export default class MongoUserRepository implements UserRepository {
  constructor(private readonly database: Db) {}

  async initialize(): Promise<void> {
    await this.collection().createIndex({ subject: 1 }, { unique: true });
    await this.collection().createIndex(
      { email: 1 },
      { unique: true, partialFilterExpression: { authProvider: 'password' } },
    );
  }

  async findOrCreateGoogleUser(identity: GoogleIdentity, bootstrapAdmin: boolean): Promise<UserProfile> {
    const now = new Date();
    const changes: Partial<MongoUserDocument> = {
      email: identity.email,
      admin: bootstrapAdmin,
      authProvider: 'google',
      updatedAt: now,
    };
    const insertFields: Partial<MongoUserDocument> = {
      subject: identity.subject,
      createdAt: now,
    };
    if (identity.name !== undefined) changes.name = identity.name;

    try {
      await this.collection().updateOne(
        { subject: identity.subject },
        {
          $set: changes,
          $setOnInsert: insertFields,
        },
        { upsert: true },
      );
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) throw error;
      await this.collection().updateOne({ subject: identity.subject }, { $set: changes });
    }

    const user = await this.collection().findOne({ subject: identity.subject });
    if (!user) throw new Error('Google user profile could not be created');

    return {
      ...this.toProfile(user),
    };
  }

  async getProfileBySubject(subject: string): Promise<UserProfile | null> {
    const user = await this.collection().findOne({ subject });
    return user ? this.toProfile(user) : null;
  }

  async findPasswordAccountByEmail(email: string): Promise<PasswordAccount | null> {
    const user = await this.collection().findOne({ email, authProvider: 'password' });
    if (!user) return null;
    if (!user.passwordHash || !user.passwordSalt) {
      throw new Error('Password account is missing its credential hash');
    }

    return {
      ...this.toProfile(user),
      passwordHash: user.passwordHash,
      passwordSalt: user.passwordSalt,
    };
  }

  async createPasswordAccount(account: NewPasswordAccount): Promise<UserProfile> {
    const now = new Date();
    const user: MongoUserDocument = {
      subject: `local_${randomUUID()}`,
      email: account.email,
      name: account.name,
      admin: account.admin,
      authProvider: 'password',
      passwordHash: account.passwordHash,
      passwordSalt: account.passwordSalt,
      createdBy: account.createdBy,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const result = await this.collection().insertOne(user);
      user._id = result.insertedId;
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) throw error;
      throw new DuplicatePasswordAccountError();
    }

    return this.toProfile(user);
  }

  isAdministrator(subject: string): Promise<boolean> {
    return this.collection().findOne({ subject }, { projection: { admin: 1 } })
      .then((user) => user?.admin === true);
  }

  private collection(): Collection<MongoUserDocument> {
    return this.database.collection<MongoUserDocument>('user_profiles');
  }

  private toProfile(user: MongoUserDocument): UserProfile {
    return {
      id: user._id.toString(),
      subject: user.subject,
      email: user.email,
      name: user.name,
      admin: user.admin === true,
    };
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object'
      && error !== null
      && 'code' in error
      && error.code === 11000;
  }
}
