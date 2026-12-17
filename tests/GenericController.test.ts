import { Request, Response } from 'express';
import UseCases from '../src/application/use-cases';
import GenericController from '../src/interfaces/rest/controllers/GenericController';

describe('GenericController shared collections', () => {
  it('uses the same entity collection for every authenticated user', async () => {
    const list = jest.fn().mockResolvedValue([]);
    const json = jest.fn();
    const useCases = { generic: { list, count: jest.fn() } } as unknown as UseCases;
    const controller = new GenericController(useCases);
    const response = { json } as unknown as Response;

    await controller.listStudent(
      {
        auth: { subject: 'google-subject_456', email: 'student@ipt.pt' },
        params: { entity: 'music' },
        query: {},
      } as Request<{ entity: string }>,
      response,
    );
    await controller.listStudent(
      {
        auth: { subject: 'google-subject_123', email: 'student@ipt.pt' },
        params: { entity: 'car' },
        query: {},
      } as Request<{ entity: string }>,
      response,
    );

    expect(list).toHaveBeenNthCalledWith(1, 'music', {
      filters: {}, sort: undefined, page: 1, size: 20,
    });
    expect(list).toHaveBeenNthCalledWith(2, 'car', {
      filters: {}, sort: undefined, page: 1, size: 20,
    });
  });

  it('passes pagination, scalar filters, and sort to the list use case', async () => {
    const list = jest.fn().mockResolvedValue([{ id: 'station-1' }]);
    const json = jest.fn();
    const controller = new GenericController({ generic: { list } } as unknown as UseCases);

    await controller.listStudent(
      {
        auth: { subject: '20178', email: 'student@ipt.pt' },
        params: { entity: 'station' },
        query: { page: '2', size: '5', status: '1', sort: 'location:asc' },
      } as unknown as Request<{ entity: string }>,
      { json } as unknown as Response,
    );

    expect(list).toHaveBeenCalledWith('station', {
      filters: { status: '1' },
      sort: 'location:asc',
      page: 2,
      size: 5,
    });
    expect(json).toHaveBeenCalledWith({ data: [{ id: 'station-1' }], page: 2, size: 5 });
  });

  it('counts records using the same filters and ignores pagination and sort', async () => {
    const count = jest.fn().mockResolvedValue(7);
    const json = jest.fn();
    const controller = new GenericController({ generic: { count } } as unknown as UseCases);

    await controller.countStudent(
      {
        auth: { subject: '20178', email: 'student@ipt.pt' },
        params: { entity: 'car' },
        query: { page: '3', size: '10', sort: 'cost:desc', status: '1' },
      } as unknown as Request<{ entity: string }>,
      { json } as unknown as Response,
    );

    expect(count).toHaveBeenCalledWith('car', {
      page: '3', size: '10', sort: 'cost:desc', status: '1',
    });
    expect(json).toHaveBeenCalledWith({ count: 7 });
  });

  it('passes array and nested-object filters through as Mongo-compatible predicates', async () => {
    const list = jest.fn().mockResolvedValue([]);
    const controller = new GenericController({ generic: { list } } as unknown as UseCases);

    await controller.listStudent(
      {
        auth: { subject: '20178', email: 'student@ipt.pt' },
        params: { entity: 'station' },
        query: { status: ['1', '2'], coord: { lat: '38.7' } },
      } as unknown as Request<{ entity: string }>,
      { json: jest.fn() } as unknown as Response,
    );

    expect(list).toHaveBeenCalledWith('station', expect.objectContaining({
      filters: { status: ['1', '2'], coord: { lat: '38.7' } },
    }));
  });

  it('preserves allowlisted Mongo operators and parses ISO dates for comparisons', async () => {
    const list = jest.fn().mockResolvedValue([]);
    const controller = new GenericController({ generic: { list } } as unknown as UseCases);

    await controller.listStudent(
      {
        auth: { subject: '20178', email: 'student@ipt.pt' },
        params: { entity: 'charge' },
        query: {
          filter: {
            location: { $exists: 'true' },
            timestamp: { $gt: '2026-01-02' },
          },
        },
      } as unknown as Request<{ entity: string }>,
      { json: jest.fn() } as unknown as Response,
    );

    expect(list).toHaveBeenCalledWith('charge', expect.objectContaining({
      filters: {
        filter: {
          location: { $exists: 'true' },
          timestamp: { $gt: '2026-01-02' },
        },
      },
    }));
  });

  it('passes ISO date filter values unchanged to the Mongo repository', async () => {
    const list = jest.fn().mockResolvedValue([]);
    const controller = new GenericController({ generic: { list } } as unknown as UseCases);

    await controller.listStudent(
      {
        auth: { subject: '20178', email: 'student@ipt.pt' },
        params: { entity: 'charge' },
        query: {
          filter: {
            timestamp: '2026-01-02T12:30:00.000Z',
            createdOn: '2026-01-02',
            label: '2026-01-02-not-a-date',
          },
        },
      } as unknown as Request<{ entity: string }>,
      { json: jest.fn() } as unknown as Response,
    );

    expect(list).toHaveBeenCalledWith('charge', expect.objectContaining({
      filters: {
        filter: {
          timestamp: '2026-01-02T12:30:00.000Z',
          createdOn: '2026-01-02',
          label: '2026-01-02-not-a-date',
        },
      },
    }));
  });

});