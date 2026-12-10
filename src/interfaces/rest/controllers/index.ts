import UseCases from "../../../application/use-cases";
import GenericController from './GenericController';
import UserController from './UserController';

export default interface Controllers {
  generic: GenericController;
  users: UserController;
}

export function initControllers(useCases: UseCases): Controllers {
  return {
    generic: new GenericController(useCases),
    users: new UserController(useCases),
  };
}