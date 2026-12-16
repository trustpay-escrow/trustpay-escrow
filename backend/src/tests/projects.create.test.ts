import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { fakeSupabase } from './helpers/fakeSupabase.js';
import { CLIENT, FREELANCER, OUTSIDER, USERS, bearer } from './helpers/actors.js';

vi.mock('../config/supabase.js', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase.js');
  return { supabase: fakeSupabase };
});

const { app } = await import('../app.js');

const baseBody = {
  title: 'Escrowed build',
  description: 'Build the thing',
  category: 'Development',
  budget: 500,
};

const create = (as: string | null, body: Record<string, any>) => {
  const req = request(app).post('/api/projects').send({ ...baseBody, ...body });
  return as ? req.set('Authorization', bearer(as)) : req;
};

const projects = () => fakeSupabase.table('projects');
const userIdFor = (address: string) =>
  fakeSupabase.table('users').find((u) => u.stellar_address === address)?.id;

describe('POST /api/projects — client binding (#342)', () => {
  beforeEach(() => fakeSupabase.reset({ users: USERS, projects: [] }));

  it('rejects unauthenticated callers with 401', async () => {
    const res = await create(null, { client_address: CLIENT });
    expect(res.status).toBe(401);
    expect(projects()).toHaveLength(0);
  });

  it('rejects a spoofed client_address with 403 and creates nothing', async () => {
    const res = await create(OUTSIDER, { client_address: CLIENT });

    expect(res.status).toBe(403);
    expect(projects()).toHaveLength(0);
  });

  it('binds the project to the authenticated wallet', async () => {
    const res = await create(CLIENT, { client_address: CLIENT });

    expect(res.status).toBe(201);
    expect(res.body.project.client_address).toBe(CLIENT);
    expect(projects()).toHaveLength(1);
    expect(projects()[0].client_id).toBe('user-client');
  });

  it('derives the client from the session when client_address is omitted', async () => {
    const res = await create(CLIENT, {});

    expect(res.status).toBe(201);
    expect(projects()[0].client_id).toBe('user-client');
  });

  it('accepts a lower-case client_address that matches the session', async () => {
    const res = await create(CLIENT, { client_address: CLIENT.toLowerCase() });

    expect(res.status).toBe(201);
    expect(projects()[0].client_id).toBe('user-client');
  });

  it('rejects malformed Stellar addresses with 400', async () => {
    expect((await create(CLIENT, { client_address: 'not-a-key' })).status).toBe(400);
    expect((await create(CLIENT, { freelancer_address: 'GABC' })).status).toBe(400);
    expect(projects()).toHaveLength(0);
  });

  it('rejects a self-escrow project where client and freelancer are the same wallet', async () => {
    const res = await create(CLIENT, { freelancer_address: CLIENT });

    expect(res.status).toBe(400);
    expect(projects()).toHaveLength(0);
  });

  it('upserts a new client user row for a first-time wallet without duplicating it', async () => {
    fakeSupabase.reset({ users: [], projects: [] });

    expect((await create(CLIENT, {})).status).toBe(201);
    expect((await create(CLIENT, {})).status).toBe(201);

    const clientRows = fakeSupabase.table('users').filter((u) => u.stellar_address === CLIENT);
    expect(clientRows).toHaveLength(1);
    expect(clientRows[0].role).toBe('client');
    expect(projects().every((p) => p.client_id === clientRows[0].id)).toBe(true);
  });

  it('upserts the freelancer user row and keeps existing roles intact', async () => {
    const res = await create(CLIENT, { freelancer_address: FREELANCER });

    expect(res.status).toBe(201);
    expect(projects()[0].freelancer_id).toBe('user-freelancer');
    expect(fakeSupabase.table('users').find((u) => u.id === 'user-freelancer')?.role).toBe('user');
  });
});

describe('POST /api/projects — no arbitrary-user fallback (#342)', () => {
  beforeEach(() =>
    fakeSupabase.reset({
      // An unrelated user that the old `.limit(1)` fallback would have picked.
      users: [{ id: 'user-unrelated', stellar_address: OUTSIDER, role: 'client' }],
      projects: [],
    })
  );

  it('returns an error instead of assigning ownership when the client upsert fails', async () => {
    fakeSupabase.failNext('users', 'upsert');

    const res = await create(CLIENT, {});

    expect(res.status).toBe(500);
    expect(projects()).toHaveLength(0);
    expect(fakeSupabase.log.some((l) => l.table === 'users' && l.op === 'limit')).toBe(false);
    expect(userIdFor(CLIENT)).toBeUndefined();
  });

  it('returns an error when the client row cannot be read back', async () => {
    fakeSupabase.failNext('users', 'select');

    const res = await create(CLIENT, {});

    expect(res.status).toBe(500);
    expect(projects()).toHaveLength(0);
  });

  it('returns an error when the freelancer upsert fails and creates no project', async () => {
    // First upsert (client) succeeds; queue the failure for the freelancer upsert.
    const original = fakeSupabase.takeFailure.bind(fakeSupabase);
    let upserts = 0;
    vi.spyOn(fakeSupabase, 'takeFailure').mockImplementation((table, op) => {
      if (table === 'users' && op === 'upsert' && ++upserts === 2) {
        return { code: '23505', message: 'simulated failure' };
      }
      return original(table, op);
    });

    const res = await create(CLIENT, { freelancer_address: FREELANCER });

    expect(res.status).toBe(500);
    expect(projects()).toHaveLength(0);
    vi.restoreAllMocks();
  });
});
