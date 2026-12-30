import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StrKey } from '@stellar/stellar-sdk';
import request from 'supertest';
import { fakeSupabase } from './helpers/fakeSupabase.js';
import { ARBITER, CLIENT, FREELANCER, OUTSIDER, USERS, bearer } from './helpers/actors.js';

const CONTRACT_ESCROW = StrKey.encodeContract(Buffer.alloc(32, 0x44));
const CONTRACT_OTHER = StrKey.encodeContract(Buffer.alloc(32, 0x55));
const CONTRACT_FORGED = StrKey.encodeContract(Buffer.alloc(32, 0x66));

vi.mock('../config/supabase.js', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase.js');
  return { supabase: fakeSupabase };
});

const { app } = await import('../app.js');
const { logger } = await import('../shared/utils/logger.js');

const PROJECT_ID = 'proj-341';

function seed(project: Record<string, any> = {}) {
  fakeSupabase.reset({
    users: USERS,
    projects: [
      {
        id: PROJECT_ID,
        title: 'Escrowed build',
        client_id: 'user-client',
        freelancer_id: null,
        arbiter_id: null,
        status: 'draft',
        contract_id: null,
        project_id_onchain: null,
        ...project,
      },
    ],
  });
}

const patch = (as: string | null, body: Record<string, any>, role?: string) => {
  const req = request(app).patch(`/api/projects/${PROJECT_ID}`).send(body);
  return as ? req.set('Authorization', bearer(as, role)) : req;
};

const project = () => fakeSupabase.row('projects', PROJECT_ID)!;

describe('PATCH /api/projects/:id — participant RBAC (#341)', () => {
  beforeEach(() => seed());

  it('rejects unauthenticated callers with 401', async () => {
    const res = await patch(null, { status: 'cancelled' });
    expect(res.status).toBe(401);
  });

  it('returns 404 for an unknown project', async () => {
    const res = await request(app)
      .patch('/api/projects/does-not-exist')
      .set('Authorization', bearer(CLIENT))
      .send({ status: 'open' });
    expect(res.status).toBe(404);
  });

  it('rejects a non-participant wallet with 403, leaves the row untouched, and audit-logs it', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const res = await patch(OUTSIDER, { status: 'cancelled', freelancer_address: OUTSIDER });

    expect(res.status).toBe(403);
    expect(project().status).toBe('draft');
    expect(project().freelancer_id).toBeNull();
    expect(warn.mock.calls.some(([msg]) => String(msg).includes('[AUDIT]') && String(msg).includes(OUTSIDER))).toBe(true);
    warn.mockRestore();
  });

  it('blocks an outsider from hijacking freelancer_address or forging project_id_onchain', async () => {
    for (const body of [{ freelancer_address: OUTSIDER }, { project_id_onchain: 999 }, { arbiter_address: OUTSIDER }]) {
      const res = await patch(OUTSIDER, body);
      expect(res.status).toBe(403);
    }
    expect(project()).toMatchObject({ freelancer_id: null, project_id_onchain: null, arbiter_id: null });
  });

  it.each([
    ['freelancer_address', { freelancer_address: OUTSIDER }],
    ['arbiter_address', { arbiter_address: ARBITER }],
    ['contract_id', { contract_id: CONTRACT_FORGED }],
    ['project_id_onchain', { project_id_onchain: 42 }],
  ])('restricts %s binding to the client (freelancer gets 403)', async (_field, body) => {
    seed({ freelancer_id: 'user-freelancer', status: 'open' });
    const res = await patch(FREELANCER, body);
    expect(res.status).toBe(403);
  });

  it('lets the client bind escrow metadata while the project is draft', async () => {
    const res = await patch(CLIENT, {
      status: 'in_progress',
      freelancer_address: FREELANCER,
      arbiter_address: ARBITER,
      contract_id: CONTRACT_ESCROW,
      project_id_onchain: 7,
    });

    expect(res.status).toBe(200);
    expect(project()).toMatchObject({
      status: 'in_progress',
      freelancer_id: 'user-freelancer',
      arbiter_id: 'user-arbiter',
      contract_id: CONTRACT_ESCROW,
      project_id_onchain: 7,
    });
  });

  it('rejects the client assigning themselves as freelancer or arbiter', async () => {
    expect((await patch(CLIENT, { freelancer_address: CLIENT })).status).toBe(400);
    expect((await patch(CLIENT, { arbiter_address: CLIENT })).status).toBe(400);
  });
});

describe('PATCH /api/projects/:id — write-once on-chain bindings (#341)', () => {
  const bound = { status: 'in_progress', freelancer_id: 'user-freelancer', contract_id: CONTRACT_ESCROW, project_id_onchain: 7 };

  it('prevents overwriting project_id_onchain once bound (409)', async () => {
    seed(bound);
    const res = await patch(CLIENT, { project_id_onchain: 8 });
    expect(res.status).toBe(409);
    expect(project().project_id_onchain).toBe(7);
  });

  it('prevents overwriting contract_id once bound (409)', async () => {
    seed(bound);
    const res = await patch(CLIENT, { contract_id: CONTRACT_OTHER });
    expect(res.status).toBe(409);
    expect(project().contract_id).toBe(CONTRACT_ESCROW);
  });

  it('prevents reassigning the freelancer after escrow starts (409)', async () => {
    seed(bound);
    const res = await patch(CLIENT, { freelancer_address: OUTSIDER });
    expect(res.status).toBe(409);
    expect(project().freelancer_id).toBe('user-freelancer');
  });

  it('accepts an idempotent re-send of identical bindings (proposal-accept flow)', async () => {
    // updateProposalStatus has already set freelancer + onchain id; the dashboard then re-sends them.
    seed({ status: 'in_progress', freelancer_id: 'user-freelancer', project_id_onchain: 7, contract_id: null });
    const res = await patch(CLIENT, {
      status: 'in_progress',
      freelancer_address: FREELANCER,
      contract_id: CONTRACT_ESCROW,
      project_id_onchain: '7',
    });
    expect(res.status).toBe(200);
    expect(project()).toMatchObject({ contract_id: CONTRACT_ESCROW, project_id_onchain: 7, freelancer_id: 'user-freelancer' });
  });

  it('refuses to bind on-chain metadata on a terminal project', async () => {
    seed({ status: 'cancelled' });
    expect((await patch(CLIENT, { project_id_onchain: 3 })).status).toBe(409);
  });
});

describe('PATCH /api/projects/:id — status state machine (#341)', () => {
  it('rejects arbitrary status strings with 400', async () => {
    seed();
    const res = await patch(CLIENT, { status: 'hacked' });
    expect(res.status).toBe(400);
  });

  it.each([
    ['completed', 'in_progress'],
    ['cancelled', 'open'],
    ['draft', 'completed'],
    ['disputed', 'in_progress'],
    ['in_progress', 'open'],
  ])('rejects illegal transition %s -> %s with 409', async (from, to) => {
    seed({ status: from, freelancer_id: 'user-freelancer' });
    const res = await patch(CLIENT, { status: to });
    expect(res.status).toBe(409);
    expect(project().status).toBe(from);
  });

  it.each([
    ['draft', 'open', CLIENT],
    ['open', 'cancelled', CLIENT],
    ['in_progress', 'disputed', CLIENT],
    ['in_progress', 'disputed', FREELANCER],
    ['in_progress', 'completed', FREELANCER],
    ['disputed', 'completed', ARBITER],
  ])('allows %s -> %s for an authorized participant', async (from, to, actor) => {
    seed({ status: from, freelancer_id: 'user-freelancer', arbiter_id: 'user-arbiter' });
    const res = await patch(actor, { status: to });
    expect(res.status).toBe(200);
    expect(project().status).toBe(to);
  });

  it('only the client may cancel; the freelancer gets 403', async () => {
    seed({ status: 'in_progress', freelancer_id: 'user-freelancer' });
    expect((await patch(FREELANCER, { status: 'cancelled' })).status).toBe(403);
  });

  it('the assigned arbiter may not raise a dispute', async () => {
    seed({ status: 'in_progress', freelancer_id: 'user-freelancer', arbiter_id: 'user-arbiter' });
    expect((await patch(ARBITER, { status: 'disputed' })).status).toBe(403);
  });

  it('a platform arbiter may resolve a disputed project but not touch an active one', async () => {
    seed({ status: 'in_progress', freelancer_id: 'user-freelancer' });
    expect((await patch(OUTSIDER, { status: 'completed' }, 'arbiter')).status).toBe(403);

    seed({ status: 'disputed', freelancer_id: 'user-freelancer' });
    expect((await patch(OUTSIDER, { status: 'completed' }, 'arbiter')).status).toBe(200);
  });

  it('treats re-sending the current status as a no-op', async () => {
    seed({ status: 'in_progress', freelancer_id: 'user-freelancer' });
    const res = await patch(CLIENT, { status: 'in_progress' });
    expect(res.status).toBe(200);
    expect(fakeSupabase.log.some((l) => l.table === 'projects' && l.op === 'update')).toBe(false);
  });
});
