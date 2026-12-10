import GenericUseCases from './GenericUseCases';
import UserUseCases from './UserUseCases';
import Repositories from '../ports';

export default interface UseCases {
  generic: GenericUseCases;
  users: UserUseCases;
}

export function initUseCases(repositories: Repositories): UseCases {
  return {
    generic: new GenericUseCases(repositories.generic),
    users: new UserUseCases(repositories.users),
  };
}