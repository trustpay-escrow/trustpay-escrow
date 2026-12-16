import { z } from 'zod';
import { StrKey } from '@stellar/stellar-sdk';

/**
 * Normalizes a Stellar account address to its canonical uppercase form (#342).
 * Returns null when the value is not a valid Ed25519 `G...` public key.
 */
export function normalizeStellarAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return StrKey.isValidEd25519PublicKey(normalized) ? normalized : null;
}

/** Optional Stellar `G...` public key, normalized to uppercase; empty string is treated as absent. */
const optionalStellarAddress = (label: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx): string | undefined => {
      if (v === undefined || v.trim() === '') return undefined;
      const normalized = normalizeStellarAddress(v);
      if (!normalized) {
        ctx.addIssue({ code: 'custom', message: `${label} must be a valid Stellar G... public key` });
        return z.NEVER;
      }
      return normalized;
    });

export const projectSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters').max(200, 'Title is too long'),
  description: z.string().optional(),
  category: z.string().min(1, 'Category is required'),
  custom_category: z.string().optional(),
  budget: z.number().positive('Budget must be greater than 0'),
  deadline: z.string().optional(),
  visibility: z.string().optional(),
  attachments: z.array(z.any()).optional(),
  /**
   * Ignored as a source of truth: the client is always the authenticated wallet (#342).
   * If supplied it must match the session address, otherwise the request is rejected with 403.
   */
  client_address: optionalStellarAddress('Client wallet address'),
  freelancer_address: optionalStellarAddress('Freelancer wallet address'),
  status: z.string().optional(),
  contract_id: z.string().optional(),
  project_id_onchain: z.union([z.number(), z.string(), z.bigint()]).optional(),
  token: z.enum(['USDC', 'EURC', 'XLM', 'PYUSD']).optional().default('USDC'),
  token_address: z.string().optional(),
  yield_enabled: z.boolean().optional().default(false),
  estimated_yield: z.number().optional().default(0),
  blend_pool_address: z.string().optional(),
  retainer_config: z.any().optional(),
  milestones: z.array(z.any()).optional()
});

export type ProjectFormData = z.infer<typeof projectSchema>;

export const PROJECT_STATUSES = ['draft', 'open', 'in_progress', 'disputed', 'completed', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const updateProjectSchema = z.object({
  status: z.enum(PROJECT_STATUSES).optional(),
  contract_id: z.string().min(1).optional(),
  project_id_onchain: z.union([z.number(), z.string().min(1), z.bigint()]).optional(),
  freelancer_address: z.string().min(1).optional(),
  arbiter_address: z.string().min(1).optional(),
});

export type UpdateProjectData = z.infer<typeof updateProjectSchema>;

export const milestoneSchema = z.object({
  title: z.string().min(2, 'Title must be at least 2 characters').max(150, 'Title is too long'),
  description: z.string().optional(),
  amount: z.number().positive('Amount must be greater than 0'),
  due_date: z.string().optional(),
  start_date: z.string().optional(),
  depends_on: z.array(z.number().int().nonnegative()).optional(),
  milestone_index: z.number().int().nonnegative('Order must be a non-negative integer').optional(),
  revision_limit: z.number().int().nonnegative('Revision limit must be non-negative').optional().default(0),
  deliverable_type: z.string().optional(),
});

export const milestoneArraySchema = z.array(milestoneSchema);
export type MilestoneFormData = z.infer<typeof milestoneSchema>;

export const proposalSchema = z.object({
  project_id: z.string().min(1, 'Project ID is required'),
  freelancer_address: z.string().min(1, 'Freelancer wallet address is required'),
  cover_note: z.string().min(5, 'Cover note must be at least 5 characters'),
  portfolio_url: z.string().url('Invalid portfolio URL').optional().or(z.literal('')),
});

export type ProposalFormData = z.infer<typeof proposalSchema>;

export const updateProposalStatusSchema = z.object({
  status: z.union([z.literal('accepted'), z.literal('denied'), z.literal('pending')]),
  project_id_onchain: z.union([z.number(), z.string(), z.bigint()]).optional(),
  escrow_tx_hash: z.string().optional(),
  assign_tx_hash: z.string().optional(),
});

export type UpdateProposalStatusData = z.infer<typeof updateProposalStatusSchema>;

export const updateMilestoneStatusSchema = z.object({
  status: z.union([
    z.literal('pending'),
    z.literal('submitted'),
    z.literal('in_revision'),
    z.literal('approved'),
    z.literal('disputed'),
  ]),
  actor_address: z.string().optional(),
  deliverable_hash: z.string().optional(),
  deliverable_url: z.string().optional(),
  deliverable_notes: z.string().optional(),
  revision_note: z.string().optional(),
});

export type UpdateMilestoneStatusData = z.infer<typeof updateMilestoneStatusSchema>;

export const requestRevisionSchema = z.object({
  revision_note: z.string().min(3, 'Revision note must be at least 3 characters'),
  revision_checklist: z.array(z.string().min(1)).max(12).optional(),
  revision_attachments: z
    .array(
      z.object({
        name: z.string().min(1),
        size: z.number().nonnegative().optional(),
        type: z.string().optional(),
        url: z.string().min(1),
      })
    )
    .max(3)
    .optional(),
  actor_address: z.string().optional(),
});

export type RequestRevisionData = z.infer<typeof requestRevisionSchema>;

export const counterOfferMilestoneSchema = z.object({
  milestone_index: z.number().int().nonnegative(),
  title: z.string().min(1).max(200).optional(),
  amount: z.number().positive('Counter-offer amounts must be greater than 0'),
  due_date: z.string().optional(),
});

export const counterOfferSchema = z.object({
  action: z.enum(['counter', 'accept', 'decline']),
  milestones: z
    .array(counterOfferMilestoneSchema)
    .min(1)
    .max(60)
    .refine(
      (terms) => new Set(terms.map((t) => t.milestone_index)).size === terms.length,
      { message: 'Counter-offer milestone_index values must be unique' }
    )
    .optional(),
  note: z.string().max(2000).optional(),
  /** @deprecated Ignored by the server: the actor is always the authenticated wallet (#345). */
  actor_address: z.string().optional(),
});

export type CounterOfferData = z.infer<typeof counterOfferSchema>;
