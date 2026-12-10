import GenericRepository from './GenericRepository';
import UserRepository from './UserRepository';

export default interface Repositories {
  generic: GenericRepository;
  users: UserRepository;
}

export function initRepositories(genericRepository: GenericRepository, userRepository: UserRepository): Repositories {
  return {
    generic: genericRepository,
    users: userRepository,
  };
}