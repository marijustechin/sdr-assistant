import { z } from 'zod';

/**
 * Wire shapes of the first-contact execution API and the global suppression
 * list. Every payload the browser receives is parsed with these schemas; the
 * server functions parse the same shapes, so a contract drift is a value error,
 * never a render-time exception.
 */

export const firstContactStatusSchema = z.enum([
  'SCHEDULED',
  'PREFLIGHT',
  'RUNNING',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
  'FAILED',
]);

export const firstContactStartModeSchema = z.enum(['NOW', 'SCHEDULED']);

export const recipientStatusSchema = z.enum([
  'PREPARED',
  'ELIGIBLE',
  'SENDING',
  'SENT',
  'SKIPPED',
  'FAILED',
  'UNCERTAIN',
]);

export const recipientSkipReasonSchema = z.enum([
  'SUPPRESSED',
  'OPTED_OUT',
  'PRIOR_INBOUND',
  'PREVIOUSLY_CONTACTED',
  'PREVIOUS_CONTACT_UNVERIFIABLE',
  'ADDRESS_INVALID',
  'DUPLICATE',
  'ACCOUNT_UNAVAILABLE',
  'POLICY_BLOCKED',
  'UNRESOLVED_ATTEMPT',
]);

export const firstContactCountsSchema = z.object({
  PREPARED: z.number().int().min(0),
  ELIGIBLE: z.number().int().min(0),
  SENDING: z.number().int().min(0),
  SENT: z.number().int().min(0),
  SKIPPED: z.number().int().min(0),
  FAILED: z.number().int().min(0),
  UNCERTAIN: z.number().int().min(0),
});

export const mailboxAccountCoverageSchema = z.object({
  emailAccountId: z.string(),
  emailAddress: z.string(),
  enabled: z.boolean(),
  status: z.enum(['IDLE', 'RUNNING', 'FAILED', 'NOT_SYNCED']),
  sentFolderFound: z.boolean(),
  sentInitialSyncCompleted: z.boolean(),
  lastSuccessAt: z.string().nullable(),
  failureCode: z.string().nullable(),
});

export const mailboxCoverageSchema = z.object({
  complete: z.boolean(),
  failureCode: z.string().nullable(),
  accounts: z.array(mailboxAccountCoverageSchema),
});

export const coverageSnapshotSchema = z.object({
  capturedAt: z.string(),
  complete: z.boolean(),
  accounts: z.array(mailboxAccountCoverageSchema),
  messageCount: z.number().int().min(0).nullable(),
  threadCount: z.number().int().min(0).nullable(),
  outboundCount: z.number().int().min(0).nullable(),
  inboundCount: z.number().int().min(0).nullable(),
  firstMessageAt: z.string().nullable(),
  lastMessageAt: z.string().nullable(),
  limitations: z.array(z.string()),
  acknowledgedAt: z.string().nullable(),
});

export const firstContactExecutionSchema = z.object({
  id: z.string(),
  status: firstContactStatusSchema,
  startMode: firstContactStartModeSchema,
  scheduledAt: z.string(),
  intervalMinutes: z.number().int(),
  policyVersion: z.string(),
  coverageSnapshot: coverageSnapshotSchema.nullable(),
  coverageAcknowledgedAt: z.string().nullable(),
  inputFingerprint: z.string().nullable(),
  preflightCompletedAt: z.string().nullable(),
  historyRefreshedAt: z.string().nullable(),
  startedAt: z.string().nullable(),
  lastProgressAt: z.string().nullable(),
  nextSendAt: z.string().nullable(),
  stoppedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const firstContactReadinessSchema = z.object({
  researchCompleted: z.boolean(),
  publishedRunId: z.string().nullable(),
  recipientsPrepared: z.boolean(),
  recipientCount: z.number().int().min(0),
  account: z
    .object({
      id: z.string(),
      name: z.string(),
      emailAddress: z.string(),
      enabled: z.boolean(),
      smtpVerificationStatus: z.enum(['NOT_TESTED', 'VERIFIED', 'FAILED']),
    })
    .nullable(),
  initialEmailConfigured: z.boolean(),
  attachmentCount: z.number().int().min(0),
  policyConfigured: z.boolean(),
  blockingReasons: z.array(z.string()),
});

export const communicationReplyCategorySchema = z.enum([
  'INTERESTED',
  'QUESTION',
  'NEGATIVE',
  'AUTO_REPLY',
  'OPT_OUT',
  'OTHER',
]);

export const communicationReplyStatusSchema = z.enum([
  'PENDING',
  'ASSESSED',
  'FAILED',
]);

export const communicationReplyItemSchema = z.object({
  id: z.string(),
  category: communicationReplyCategorySchema.nullable(),
  summary: z.string().nullable(),
  optOut: z.boolean(),
  status: communicationReplyStatusSchema,
  failureCode: z.string().nullable(),
  companyName: z.string(),
  companyDomain: z.string(),
  fromAddress: z.string(),
  subject: z.string(),
  receivedAt: z.string().nullable(),
});

export const communicationReplySummarySchema = z.object({
  total: z.number().int().min(0),
  repliedCompanies: z.number().int().min(0),
  interested: z.number().int().min(0),
  questions: z.number().int().min(0),
  negative: z.number().int().min(0),
  autoReplies: z.number().int().min(0),
  optOuts: z.number().int().min(0),
  other: z.number().int().min(0),
  pending: z.number().int().min(0),
  failed: z.number().int().min(0),
});

export const communicationRepliesSchema = z.object({
  summary: communicationReplySummarySchema,
  items: z.array(communicationReplyItemSchema),
});

export const firstContactStateSchema = z.object({
  execution: firstContactExecutionSchema.nullable(),
  counts: firstContactCountsSchema,
  readiness: firstContactReadinessSchema,
  suppressionCount: z.number().int().min(0),
  coverage: mailboxCoverageSchema.nullable(),
  replies: communicationRepliesSchema,
});

export const suppressionScopeSchema = z.enum(['EMAIL', 'DOMAIN']);

export const suppressionReasonSchema = z.enum([
  'OPT_OUT',
  'MANUAL',
  'HARD_BOUNCE',
]);

export const firstContactSuppressionSchema = z.object({
  id: z.string(),
  scope: suppressionScopeSchema,
  value: z.string(),
  reason: suppressionReasonSchema,
  note: z.string().nullable(),
  sourceMessageId: z.string().nullable(),
  createdAt: z.string(),
});

export const firstContactSuppressionListSchema = z.array(
  firstContactSuppressionSchema,
);

export const removeSuppressionResultSchema = z.object({
  removed: z.boolean(),
});

export type FirstContactStatus = z.infer<typeof firstContactStatusSchema>;
export type FirstContactStartMode = z.infer<typeof firstContactStartModeSchema>;
export type FirstContactCounts = z.infer<typeof firstContactCountsSchema>;
export type MailboxAccountCoverage = z.infer<
  typeof mailboxAccountCoverageSchema
>;
export type MailboxCoverage = z.infer<typeof mailboxCoverageSchema>;
export type CoverageSnapshot = z.infer<typeof coverageSnapshotSchema>;
export type FirstContactExecution = z.infer<typeof firstContactExecutionSchema>;
export type FirstContactReadiness = z.infer<typeof firstContactReadinessSchema>;
export type FirstContactState = z.infer<typeof firstContactStateSchema>;
export type CommunicationReplyCategory = z.infer<
  typeof communicationReplyCategorySchema
>;
export type CommunicationReplyStatus = z.infer<
  typeof communicationReplyStatusSchema
>;
export type CommunicationReplyItem = z.infer<
  typeof communicationReplyItemSchema
>;
export type CommunicationReplySummary = z.infer<
  typeof communicationReplySummarySchema
>;
export type CommunicationReplies = z.infer<typeof communicationRepliesSchema>;
export type SuppressionScope = z.infer<typeof suppressionScopeSchema>;
export type SuppressionReason = z.infer<typeof suppressionReasonSchema>;
export type FirstContactSuppression = z.infer<
  typeof firstContactSuppressionSchema
>;

/** What the research page can render: the state or the read failure. */
export type FirstContactStateData =
  | { readonly state: 'ready'; readonly firstContact: FirstContactState }
  | { readonly state: 'error'; readonly message: string };

/** Already UTC ISO instants; the action converts the wall-clock input first. */
export type StartFirstContactRequest = {
  readonly mode: FirstContactStartMode;
  readonly scheduledAt: string | null;
  readonly intervalMinutes: number;
  readonly acknowledgeCoverage: boolean;
};
