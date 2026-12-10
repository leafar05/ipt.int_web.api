import { MongoClient } from 'mongodb';
import Repositories from '../../application/ports';
import MongoGenericRepository from '../repositories/MongoGenericRepository';
import MongoUserRepository from '../repositories/MongoUserRepository';

export default async function createMongoRepository(uri: string): Promise<{
    repositories: Repositories;
    close: () => Promise<void>;
}> {
    if (!uri) throw new Error('MONGODB_URI is required');

    const client = new MongoClient(uri);
    await client.connect();
    const database = client.db(process.env.MONGODB_DATABASE || 'generic_api');
    const users = new MongoUserRepository(database);
    await users.initialize();

    return {
        repositories: { generic: new MongoGenericRepository(database), users },
        close: () => client.close(),
    };
}