import express, { RequestHandler } from 'express';
import type Controllers from '../src/interfaces/rest/controllers';
import createRoutes from '../src/interfaces/rest/routes';

describe('administrator route protection', () => {
  it('protects shared class collections and preserves user-owned entity routes', async () => {
    const genericHandler: RequestHandler = (_request, response) => {
      response.status(200).json({ ok: true });
    };
    const list = jest.fn(genericHandler);
    const listStudent = jest.fn(genericHandler);
    const requireAdmin: RequestHandler = (_request, response) => {
      response.status(403).json({ error: 'Administrator access is required' });
    };
    const controller = {
      generic: {
        list,
        count: genericHandler,
        get: genericHandler,
        create: genericHandler,
        update: genericHandler,
        delete: genericHandler,
        listParkingSettings: genericHandler,
        createParkingSettings: genericHandler,
        updateParkingSettings: genericHandler,
        listStudent,
        countStudent: genericHandler,
        getStudent: genericHandler,
        createStudent: genericHandler,
        updateStudent: genericHandler,
        deleteStudent: genericHandler,
      },
      users: {
        login: genericHandler,
        me: genericHandler,
        requireAdmin,
        createPasswordAccount: genericHandler,
      },
    } as unknown as Controllers;
    const authenticate: RequestHandler = (_request, _response, next) => next();
    const app = express();
    app.use(createRoutes(controller, authenticate));
    const server = app.listen(0);

    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });

    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server did not start');
      const baseUrl = `http://127.0.0.1:${address.port}`;

      const classResponse = await fetch(`${baseUrl}/classes/parking_sessions/page`);
      expect(classResponse.status).toBe(403);
      expect(list).not.toHaveBeenCalled();

      const userResponse = await fetch(`${baseUrl}/parking_sessions/page`);
      expect(userResponse.status).toBe(200);
      expect(listStudent).toHaveBeenCalledTimes(1);

      const settingsResponse = await fetch(`${baseUrl}/parking_settings/page`);
      expect(settingsResponse.status).toBe(200);

      const settingsWriteResponse = await fetch(`${baseUrl}/parking_settings`, { method: 'POST' });
      expect(settingsWriteResponse.status).toBe(403);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  });
});
