export interface GoogleIdentity {
  subject: string;
  email: string;
  name?: string;
}

export interface UserProfile {
  id: string;
  subject: string;
  email: string;
  name?: string;
  admin: boolean;
}

export interface PasswordAccount extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

export interface NewPasswordAccount {
  email: string;
  name: string;
  passwordHash: string;
  passwordSalt: string;
  createdBy: string;
  admin: boolean;
}

export class DuplicatePasswordAccountError extends Error {
  constructor() {
    super('A password account with this email already exists');
    this.name = 'DuplicatePasswordAccountError';
  }
}

export default interface UserRepository {
  findOrCreateGoogleUser(identity: GoogleIdentity, bootstrapAdmin: boolean): Promise<UserProfile>;
  getProfileBySubject(subject: string): Promise<UserProfile | null>;
  findPasswordAccountByEmail(email: string): Promise<PasswordAccount | null>;
  createPasswordAccount(account: NewPasswordAccount): Promise<UserProfile>;
  isAdministrator(subject: string): Promise<boolean>;
}
