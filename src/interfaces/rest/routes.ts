import { RequestHandler, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import Controllers from './controllers';

export default function createRoutes(controller: Controllers, authenticate: RequestHandler): Router {
  const router = Router();

  router.post('/auth/login', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiadas tentativas de login. Tenta novamente mais tarde.' },
  }), controller.users.login);

  router.use(authenticate);

  router.get('/auth/me', controller.users.me);
  router.post('/admin/accounts', controller.users.requireAdmin, controller.users.createPasswordAccount);

  router.get('/:entity/page', controller.generic.listStudent);
  router.get('/:entity/count', controller.generic.countStudent);
  router.get('/:entity/:id', controller.generic.getStudent);
  router.post('/:entity', controller.generic.createStudent);
  router.put('/:entity/:id', controller.generic.updateStudent);
  router.delete('/:entity/:id', controller.generic.deleteStudent);

  return router;
}