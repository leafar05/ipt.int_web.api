import UserRepository, {
  GoogleIdentity,
  NewPasswordAccount,
  PasswordAccount,
  UserProfile,
} from '../ports/UserRepository';

export default class UserUseCases {
  constructor(private readonly repository: UserRepository) {}

  findOrCreateGoogleUser(identity: GoogleIdentity, bootstrapAdmin: boolean): Promise<UserProfile> {
    return this.repository.findOrCreateGoogleUser(identity, bootstrapAdmin);
  }

  getProfileBySubject(subject: string): Promise<UserProfile | null> {
    return this.repository.getProfileBySubject(subject);
  }

  findPasswordAccountByEmail(email: string): Promise<PasswordAccount | null> {
    return this.repository.findPasswordAccountByEmail(email);
  }

  createPasswordAccount(account: NewPasswordAccount): Promise<UserProfile> {
    return this.repository.createPasswordAccount(account);
  }

  isAdministrator(subject: string): Promise<boolean> {
    return this.repository.isAdministrator(subject);
  }
}
