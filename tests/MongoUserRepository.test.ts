import { Db } from 'mongodb';
import MongoUserRepository from '../src/infrastructure/repositories/MongoUserRepository';

const identity = {
  subject: 'google-subject',
  email: 'driver@example.com',
  name: 'Driver',
};

function createRepository(admin: boolean) {
  const updateOne = jest.fn().mockResolvedValue({ acknowledged: true });
  const findOne = jest.fn().mockResolvedValue({
    _id: { toString: () => 'profile-id' },
    ...identity,
    admin,
  });
  const collection = jest.fn().mockReturnValue({ updateOne, findOne });
  const repository = new MongoUserRepository({ collection } as unknown as Db);

  return { repository, updateOne };
}

describe('MongoUserRepository Google profiles', () => {
  it('creates new users as normal users by default', async () => {
    const { repository, updateOne } = createRepository(false);

    const profile = await repository.findOrCreateGoogleUser(identity, false);

    expect(updateOne).toHaveBeenCalledWith(
      { subject: identity.subject },
      {
        $set: expect.objectContaining({
          email: identity.email,
          name: identity.name,
          admin: false,
          updatedAt: expect.any(Date),
        }),
        $setOnInsert: expect.objectContaining({
          subject: identity.subject,
          createdAt: expect.any(Date),
        }),
      },
      { upsert: true },
    );
    expect(profile.admin).toBe(false);
  });

  it('grants admin status only when the server allowlist marks the user', async () => {
    const { repository, updateOne } = createRepository(true);

    const profile = await repository.findOrCreateGoogleUser(identity, true);

    const update = updateOne.mock.calls[0][1];
    expect(update.$set.admin).toBe(true);
    expect(profile.admin).toBe(true);
  });
});
