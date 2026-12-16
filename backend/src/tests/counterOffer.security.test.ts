import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { fakeSupabase } from './helpers/fakeSupabase.js';
import { CLIENT, FREELANCER, OUTSIDER, USERS, bearer } from './helpers/actors.js';

vi.mock('../config/supabase.js', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase.js');
  return { supabase: fakeSupabase };
});

const { app } = await import('../app.js');

const PROJECT_ID = 'proj-345';
const PROPOSAL_ID = 'prop-345';

const draftMilestones = [
  { id: 'ms-0', project_id: PROJECT_ID, milestone_index: 0, title: 'Design', amount: 100, status: 'pending' },
  { id: 'ms-1', project_id: PROJECT_ID, milestone_index: 1, title: 'Build', amount: 200, status: 'pending' },
];

function seed(opts: { project?: Record<string, any>; proposal?: Record<string, any>; milestones?: any[] } = {}) {
  fakeSupabase.reset({
    users: USERS,
    projects: [
      {
        id: PROJECT_ID,
        title: 'Negotiated build',
        budget: 300,
        client_id: 'user-client',
        freelancer_id: null,
        project_id_onchain: null,
        status: 'open',
        ...opts.project,
      },
    ],
    proposals: [
      {
        id: PROPOSAL_ID,
        project_id: PROJECT_ID,
        freelancer_address: FREELANCER,
        status: 'pending',
        negotiation_status: 'none',
        counter_offer: null,
        ...opts.proposal,
      },
    ],
    milestones: opts.milestones ?? draftMilestones.map((m) => ({ ...m })),
  });
}

const counterBy = (by: 'client' | 'freelancer', milestones = [{ milestone_index: 0, amount: 150 }, { milestone_index: 1, amount: 250 }]) => ({
  proposal: {
    negotiation_status: 'countered',
    counter_offer: {
      proposed_by: by,
      milestones,
      total: milestones.reduce((s, m) => s + m.amount, 0),
    },
  },
});

const negotiate = (as: string, body: Record<string, any>) =>
  request(app)
    .patch(`/api/proposals/${PROPOSAL_ID}/counter-offer`)
    .set('Authorization', bearer(as))
    .send(body);

const project = () => fakeSupabase.row('projects', PROJECT_ID)!;
const proposal = () => fakeSupabase.row('proposals', PROPOSAL_ID)!;
const milestones = () =>
  [...fakeSupabase.table('milestones')].sort((a, b) => a.milestone_index - b.milestone_index);

describe('Counter-offer actor identity (#345)', () => {
  beforeEach(() => seed());

  it('rejects unauthenticated callers with 401', async () => {
    const res = await request(app)
      .patch(`/api/proposals/${PROPOSAL_ID}/counter-offer`)
      .send({ action: 'counter', milestones: [{ milestone_index: 0, amount: 1 }] });
    expect(res.status).toBe(401);
  });

  it('rejects outsiders with 403 even when they spoof actor_address as the client', async () => {
    const res = await negotiate(OUTSIDER, {
      action: 'counter',
      actor_address: CLIENT,
      milestones: [{ milestone_index: 0, amount: 1 }],
    });
    expect(res.status).toBe(403);
    expect(proposal().counter_offer).toBeNull();
  });

  it('derives proposed_by from the authenticated wallet, ignoring a spoofed actor_address', async () => {
    const res = await negotiate(FREELANCER, {
      action: 'counter',
      actor_address: CLIENT,
      milestones: [{ milestone_index: 0, amount: 30000 }],
    });
    expect(res.status).toBe(200);
    expect(proposal().counter_offer.proposed_by).toBe('freelancer');
    expect(proposal().counter_offer.proposed_by_address).toBe(FREELANCER);
  });

  it('rejects duplicate milestone indices in counter terms', async () => {
    const res = await negotiate(CLIENT, {
      action: 'counter',
      milestones: [{ milestone_index: 0, amount: 1 }, { milestone_index: 0, amount: 2 }],
    });
    expect(res.status).toBe(400);
  });
});

describe('Counter-offer turn-taking (#345)', () => {
  it('blocks the freelancer from accepting their own 100x counter-offer', async () => {
    seed(counterBy('freelancer', [{ milestone_index: 0, amount: 10000 }, { milestone_index: 1, amount: 20000 }]));
    const res = await negotiate(FREELANCER, { action: 'accept', actor_address: CLIENT });

    expect(res.status).toBe(403);
    expect(project()).toMatchObject({ budget: 300, freelancer_id: null, status: 'open' });
    expect(milestones().map((m) => m.amount)).toEqual([100, 200]);
  });

  it('blocks the client from accepting their own counter-offer', async () => {
    seed(counterBy('client'));
    expect((await negotiate(CLIENT, { action: 'accept' })).status).toBe(403);
  });

  it('blocks self-decline too', async () => {
    seed(counterBy('client'));
    expect((await negotiate(CLIENT, { action: 'decline' })).status).toBe(403);
    expect(proposal().negotiation_status).toBe('countered');
  });

  it('lets the counterparty decline', async () => {
    seed(counterBy('client'));
    const res = await negotiate(FREELANCER, { action: 'decline' });
    expect(res.status).toBe(200);
    expect(proposal().negotiation_status).toBe('declined');
  });

  it('lets the counterparty accept and locks in the terms exactly once', async () => {
    seed(counterBy('freelancer'));
    const res = await negotiate(CLIENT, { action: 'accept' });
    expect(res.status).toBe(200);
    expect(project()).toMatchObject({ budget: 400, freelancer_id: 'user-freelancer', status: 'in_progress' });
    expect(milestones().map((m) => m.amount)).toEqual([150, 250]);

    const again = await negotiate(CLIENT, { action: 'accept' });
    expect(again.status).toBe(409);
  });

  it('returns 400 when there is no pending counter-offer', async () => {
    seed();
    expect((await negotiate(CLIENT, { action: 'accept' })).status).toBe(400);
  });
});

describe('Counter-offer escrow lock (#345)', () => {
  it('blocks accepting once project_id_onchain is funded', async () => {
    seed({ ...counterBy('freelancer'), project: { project_id_onchain: 12 } });
    const res = await negotiate(CLIENT, { action: 'accept' });
    expect(res.status).toBe(409);
    expect(project().budget).toBe(300);
    expect(milestones().map((m) => m.amount)).toEqual([100, 200]);
  });

  it('blocks new counter-offers once project_id_onchain is funded', async () => {
    seed({ project: { project_id_onchain: 12 } });
    const res = await negotiate(FREELANCER, { action: 'counter', milestones: [{ milestone_index: 0, amount: 999 }] });
    expect(res.status).toBe(409);
  });

  it('blocks negotiation on a project already assigned to another freelancer', async () => {
    seed({ ...counterBy('client'), project: { freelancer_id: 'user-outsider' } });
    expect((await negotiate(FREELANCER, { action: 'accept' })).status).toBe(409);
  });
});

describe('Counter-offer milestone reconciliation (#345)', () => {
  it('inserts milestones for indices added by the counter-offer', async () => {
    seed(
      counterBy('freelancer', [
        { milestone_index: 0, amount: 100 },
        { milestone_index: 1, amount: 200 },
        { milestone_index: 2, amount: 300 },
      ])
    );
    const res = await negotiate(CLIENT, { action: 'accept' });
    expect(res.status).toBe(200);
    expect(milestones().map((m) => [m.milestone_index, m.amount, m.status])).toEqual([
      [0, 100, 'pending'],
      [1, 200, 'pending'],
      [2, 300, 'pending'],
    ]);
    expect(milestones()[2].title).toBe('Milestone 3');
    expect(project().budget).toBe(600);
  });

  it('removes draft milestones for indices dropped by the counter-offer', async () => {
    seed(counterBy('client', [{ milestone_index: 0, amount: 250 }]));
    const res = await negotiate(FREELANCER, { action: 'accept' });
    expect(res.status).toBe(200);
    expect(milestones().map((m) => [m.milestone_index, m.amount])).toEqual([[0, 250]]);
  });

  it('refuses to rewrite or drop a milestone that is no longer pending', async () => {
    seed({
      ...counterBy('client', [{ milestone_index: 0, amount: 250 }]),
      milestones: [draftMilestones[0], { ...draftMilestones[1], status: 'submitted' }].map((m) => ({ ...m })),
    });
    const res = await negotiate(FREELANCER, { action: 'accept' });
    expect(res.status).toBe(409);
    expect(proposal().negotiation_status).toBe('countered');
    expect(milestones()).toHaveLength(2);
  });
});
