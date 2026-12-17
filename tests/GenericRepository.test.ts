import { Db } from 'mongodb';
import MongoGenericRepository from '../src/infrastructure/repositories/MongoGenericRepository';

describe('MongoGenericRepository', () => {
  it('uses collection names supplied by the shared routes', async () => {
    const cursor = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      toArray: jest.fn().mockResolvedValue([]),
    };
    const collection = { find: jest.fn().mockReturnValue(cursor) };
    const database = {
      collection: jest.fn().mockReturnValue(collection),
    } as unknown as Db;
    const repository = new MongoGenericRepository(database);

    await repository.getPage('music', { filters: {}, page: 1, size: 10 });

    expect(database.collection).toHaveBeenCalledWith('music');

    await repository.getPage('car', { filters: {}, page: 1, size: 10 });

    expect(database.collection).toHaveBeenCalledWith('car');
  });
});
