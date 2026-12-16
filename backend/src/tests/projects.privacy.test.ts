import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { redisCache } from '../config/redis.js';

type Row = Record<string, any>;

function makeSupabaseMock(state: { users: Row[]; projects: Row[]; milestones: Row[]; project_files: Row[]; proposals: Row[] }) {
  return (table: string) => {
    const ctx: any = { table, filters: [] as Array<(r: Row) => boolean>, _or: null as any, _order: null as any, _range: null as any, _select: '*', _count: false };
    const api: any = {
      select(sel?: string, opts?: any) {
        ctx._select = sel || '*';
        ctx._count = !!opts?.count;
        return api;
      },
      eq(col: string, val: any) { ctx.filters.push((r: Row) => r[col] === val); return api; },
      neq(col: string, val: any) { ctx.filters.push((r: Row) => r[col] !== val); return api; },
      in(col: string, vals: any[]) { ctx.filters.push((r: Row) => vals.includes(r[col])); return api; },
      is(col: string, val: any) { ctx.filters.push((r: Row) => (val === null ? r[col] == null : r[col] === val)); return api; },
      or(expr: string) {
        // Minimal parser for patterns used by controller:
        // visibility.is.null,visibility.neq.private,client_id.eq.ID,...
        const parts = expr.split(',');
        ctx._or = (r: Row) => parts.some((p) => {
          const mIsNull = p.match(/^([a-z_]+)\.is\.null$/);
          if (mIsNull) return r[mIsNull[1]] == null;
          const mNeq = p.match(/^([a-z_]+)\.neq\.(.+)$/);
          if (mNeq) return r[mNeq[1]] !== mNeq[2];
          const mEq = p.match(/^([a-z_]+)\.eq\.(.+)$/);
          if (mEq) return String(r[mEq[1]]) === mEq[2];
          return false;
        });
        return api;
      },
      order() { return api; },
      range() { return api; },
      maybeSingle: async () => {
        const rows = run();
        return { data: rows[0] || null, error: null };
      },
      single: async () => {
        const rows = run();
        if (!rows[0]) return { data: null, error: { message: 'not found' } };
        return { data: rows[0], error: null };
      },
      then: (resolve: any, reject: any) => {
        try {
          const rows = run();
          const payload: any = { data: rows, error: null };
          if (ctx._count) payload.count = rows.length;
          return Promise.resolve(payload).then(resolve, reject);
        } catch (e) {
          return Promise.reject(e).then(resolve, reject);
        }
      },
    };

    function run() {
      let rows = [...((state as any)[table] || [])];
      for (const f of ctx.filters) rows = rows.filter(f);
      if (ctx._or) rows = rows.filter(ctx._or);
      // emulate select join used in listing: client:client_id(...), freelancer:freelancer_id(...)
      if (table === 'projects' && typeof ctx._select === 'string' && ctx._select.includes('client:client_id')) {
        rows = rows.map((p) => ({
          ...p,
          client: state.users.find(u => u.id === p.client_id) ? { stellar_address: state.users.find(u => u.id === p.client_id)!.stellar_address } : null,
          freelancer: state.users.find(u => u.id === p.freelancer_id) ? { stellar_address: state.users.find(u => u.id === p.freelancer_id)!.stellar_address } : null,
        }));
      }
      return rows;
    }


    return api;
  };
}

describe('Private project visibility + cache safety', () => {
  const ownerAddress = 'GOWNERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const otherAddress = 'GOTHERRAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const ownerToken = jwt.sign({ sub: ownerAddress, role: 'user' }, env.jwtSecret, { expiresIn: '1h' });
  const otherToken = jwt.sign({ sub: otherAddress, role: 'user' }, env.jwtSecret, { expiresIn: '1h' });

  const state = {
    users: [
      { id: 'u-owner', stellar_address: ownerAddress },
      { id: 'u-other', stellar_address: otherAddress },
      { id: 'u-freelancer', stellar_address: 'GFREELAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
      { id: 'u-arbiter', stellar_address: 'GARBITAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    ],
    projects: [
      { id: 'pub-1', title: 'Public', visibility: 'public', client_id: 'u-owner', freelancer_id: null, arbiter_id: null },
      { id: 'priv-1', title: 'Secret', visibility: 'private', client_id: 'u-owner', freelancer_id: 'u-freelancer', arbiter_id: 'u-arbiter' },
    ],
    milestones: [],
    project_files: [],
    proposals: [],
  };

  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.spyOn(supabase, 'from').mockImplementation(makeSupabaseMock(state) as any);
    vi.spyOn(redisCache, 'isReady').mockReturnValue(true);
    vi.spyOn(redisCache, 'get').mockImplementation(async (key: string) => store.get(key) || null);
    vi.spyOn(redisCache, 'set').mockImplementation(async (key: string, value: string) => { store.set(key, value); });
    vi.spyOn(redisCache, 'delByPattern').mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('anonymous GET /api/projects excludes private projects', async () => {
    const res = await request(app).get('/api/projects?page=1&limit=10');
    expect(res.status).toBe(200);
    const ids = (res.body.projects || []).map((p: any) => p.id);
    expect(ids).toContain('pub-1');
    expect(ids).not.toContain('priv-1');
  });

  it('owner sees own private project in listing; non-participant does not', async () => {
    const ownerRes = await request(app).get('/api/projects?page=1&limit=10').set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerRes.status).toBe(200);
    const ownerIds = (ownerRes.body.projects || []).map((p: any) => p.id);
    expect(ownerIds).toContain('priv-1');

    const otherRes = await request(app).get('/api/projects?page=1&limit=10').set('Authorization', `Bearer ${otherToken}`);
    expect(otherRes.status).toBe(200);
    const otherIds = (otherRes.body.projects || []).map((p: any) => p.id);
    expect(otherIds).not.toContain('priv-1');
  });

  it('private project detail: owner 200, anonymous/non-participant 404, and no Redis leak/HIT', async () => {
    const ownerRes = await request(app).get('/api/projects/priv-1').set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.project?.id).toBe('priv-1');
    expect(ownerRes.headers['x-cache']).toBe('BYPASS'); // authenticated/private must not use shared cache

    // Same URL anonymously must not receive cached owner response
    const anonRes = await request(app).get('/api/projects/priv-1');
    expect(anonRes.status).toBe(404);
    expect(anonRes.headers['x-cache']).not.toBe('HIT');
    expect(JSON.stringify(anonRes.body)).not.toContain('Secret');

    // Non-participant also denied
    const otherRes = await request(app).get('/api/projects/priv-1').set('Authorization', `Bearer ${otherToken}`);
    expect(otherRes.status).toBe(404);
    expect(otherRes.headers['x-cache']).toBe('BYPASS');
  });

  it('anonymous public project detail can be cached', async () => {
    const first = await request(app).get('/api/projects/pub-1');
    expect(first.status).toBe(200);
    expect(first.headers['x-cache']).toBe('MISS');

    const second = await request(app).get('/api/projects/pub-1');
    expect(second.status).toBe(200);
    expect(second.headers['x-cache']).toBe('HIT');
  });
});
