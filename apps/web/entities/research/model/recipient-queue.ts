import { z } from 'zod';

import {
  recipientSkipReasonSchema,
  recipientStatusSchema,
} from './first-contact';

/**
 * Wire shape of the prepared recipient queue.
 *
 * `publication` is the Stage 05 run the queue was prepared from. Once a
 * first-contact execution exists the queue is frozen to that run; a newer
 * publication is reported separately and never replaces the queue. `totals` are
 * global, `totalItems` is the filtered result count, and `items` is one page.
 */
export const recipientSelectionReasonSchema = z.enum([
  'SALES_DEPARTMENT',
  'GENERAL_MAILBOX',
  'INDIVIDUAL_CONTACT',
]);

export const recipientQueueStatusSchema = recipientStatusSchema;

export const recipientQueuePublicationSchema = z.object({
  runId: z.string().min(1),
  publishedAt: z.string(),
});

export const effectiveEmailSourceSchema = z.enum([
  'PREPARED',
  'NORMALIZED',
  'PROFILE_OWNED_ALTERNATIVE',
  'PROFILE_LISTED_CROSS_DOMAIN',
]);

export const recipientQueueItemSchema = z.object({
  id: z.string().min(1),
  companyName: z.string().nullable(),
  domain: z.string(),
  primaryEmail: z.string(),
  effectiveEmail: z.string().nullable(),
  effectiveEmailSource: effectiveEmailSourceSchema.nullable(),
  alternativeEmails: z.array(z.string()),
  selectionReason: recipientSelectionReasonSchema,
  status: recipientQueueStatusSchema,
  skipReason: recipientSkipReasonSchema.nullable(),
  lastAttemptAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const recipientQueueTotalsSchema = z.object({
  retainedCompanies: z.number().int().min(0),
  preparedRecipients: z.number().int().min(0),
  alternativeContacts: z.number().int().min(0),
});

export const recipientQueueSchema = z.object({
  publication: recipientQueuePublicationSchema.nullable(),
  prepared: z.boolean(),
  frozen: z.boolean(),
  newerPublication: recipientQueuePublicationSchema.nullable(),
  totals: recipientQueueTotalsSchema,
  items: z.array(recipientQueueItemSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalItems: z.number().int().min(0),
});

export type RecipientSelectionReason = z.infer<
  typeof recipientSelectionReasonSchema
>;
export type EffectiveEmailSource = z.infer<typeof effectiveEmailSourceSchema>;
export type RecipientQueueStatus = z.infer<typeof recipientQueueStatusSchema>;
export type RecipientSkipReason = z.infer<typeof recipientSkipReasonSchema>;
export type RecipientQueuePublication = z.infer<
  typeof recipientQueuePublicationSchema
>;
export type RecipientQueueItem = z.infer<typeof recipientQueueItemSchema>;
export type RecipientQueueTotals = z.infer<typeof recipientQueueTotalsSchema>;
export type RecipientQueue = z.infer<typeof recipientQueueSchema>;
