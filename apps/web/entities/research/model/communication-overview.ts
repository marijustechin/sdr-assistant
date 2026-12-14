import { z } from 'zod';

export const communicationOverviewMailboxSchema = z.object({
  emailAccountId: z.string(),
  emailAddress: z.string(),
  status: z.enum(['IDLE', 'RUNNING', 'FAILED', 'NOT_SYNCED']),
  running: z.boolean(),
  lastSuccessAt: z.string().nullable(),
  failureCode: z.string().nullable(),
});

export const communicationOverviewResearchSchema = z.object({
  researchId: z.string(),
  emailsSent: z.number().int().min(0),
  repliedCompanies: z.number().int().min(0),
  interestedCompanies: z.number().int().min(0),
  communicationStarted: z.boolean(),
});

export const communicationOverviewSchema = z.object({
  summary: z.object({
    emailsSent: z.number().int().min(0),
    repliedCompanies: z.number().int().min(0),
    interestedCompanies: z.number().int().min(0),
  }),
  researches: z.array(communicationOverviewResearchSchema),
  mailboxes: z.array(communicationOverviewMailboxSchema),
  lastCheckAt: z.string().nullable(),
  allCheckedAt: z.string().nullable(),
  checkTimesDiffer: z.boolean(),
});

export const checkAllMailboxesResponseSchema = z.object({
  startedAt: z.string(),
  accounts: z.array(
    z.object({
      emailAccountId: z.string(),
      emailAddress: z.string(),
      status: z.enum(['STARTED', 'ALREADY_RUNNING', 'FAILED']),
    }),
  ),
});

export type CommunicationOverviewMailbox = z.infer<
  typeof communicationOverviewMailboxSchema
>;
export type CommunicationOverviewResearch = z.infer<
  typeof communicationOverviewResearchSchema
>;
export type CommunicationOverview = z.infer<typeof communicationOverviewSchema>;
export type CheckAllMailboxesResponse = z.infer<
  typeof checkAllMailboxesResponseSchema
>;
