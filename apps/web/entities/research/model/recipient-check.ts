import { z } from 'zod';

import { recipientSkipReasonSchema } from './first-contact';

export const recipientCheckStatusSchema = z.enum([
  'RUNNING',
  'COMPLETED',
  'FAILED',
]);

export const recipientCheckCategorySchema = z.enum([
  'ELIGIBLE',
  'PREVIOUSLY_CONTACTED',
  'OTHER_EXCLUDED',
  'NOT_CHECKED',
]);

export const recipientCheckDecisionSchema = z.enum([
  'NO_EVIDENCE',
  'SAME_SUBJECT',
  'SIMILAR_SUBJECT',
  'DIFFERENT_SUBJECT',
  'SAME_PRODUCT',
  'DIFFERENT_PRODUCT',
  'UNCERTAIN',
  'INVALID',
  'INBOUND_ONLY',
  'SUPPRESSED',
]);

export const recipientCheckSummarySchema = z.object({
  prepared: z.number().int().min(0),
  checked: z.number().int().min(0),
  previouslyContacted: z.number().int().min(0),
  otherExcluded: z.number().int().min(0),
  eligible: z.number().int().min(0),
  notChecked: z.number().int().min(0),
});

export const recipientCheckItemSchema = z.object({
  recipientId: z.string().min(1),
  category: recipientCheckCategorySchema,
  decision: recipientCheckDecisionSchema.nullable(),
  skipReason: recipientSkipReasonSchema.nullable(),
});

export const recipientCheckSchema = z.object({
  id: z.string().min(1),
  status: recipientCheckStatusSchema,
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  lastProgressAt: z.string(),
  processedCount: z.number().int().min(0),
  totalCount: z.number().int().min(0),
  stale: z.boolean(),
  lastCheckedAt: z.string().nullable(),
  failureCode: z.string().nullable(),
  summary: recipientCheckSummarySchema.nullable(),
  items: z.array(recipientCheckItemSchema),
});

export const recipientCheckStateSchema = z.object({
  check: recipientCheckSchema.nullable(),
});

export type RecipientCheckStatus = z.infer<typeof recipientCheckStatusSchema>;
export type RecipientCheckCategory = z.infer<
  typeof recipientCheckCategorySchema
>;
export type RecipientCheckDecision = z.infer<
  typeof recipientCheckDecisionSchema
>;
export type RecipientCheckSummary = z.infer<typeof recipientCheckSummarySchema>;
export type RecipientCheckItem = z.infer<typeof recipientCheckItemSchema>;
export type RecipientCheck = z.infer<typeof recipientCheckSchema>;
export type RecipientCheckState = z.infer<typeof recipientCheckStateSchema>;
