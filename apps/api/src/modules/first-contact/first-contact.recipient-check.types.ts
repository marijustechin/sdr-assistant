import type {
  FirstContactDecision,
  RecipientSkipReason,
} from './first-contact.types.js';

export type RecipientCheckStatusValue = 'RUNNING' | 'COMPLETED' | 'FAILED';

export type RecipientCheckCategoryValue =
  | 'ELIGIBLE'
  | 'PREVIOUSLY_CONTACTED'
  | 'OTHER_EXCLUDED'
  | 'NOT_CHECKED';

export type RecipientCheckSummary = {
  readonly prepared: number;
  readonly checked: number;
  readonly previouslyContacted: number;
  readonly otherExcluded: number;
  readonly eligible: number;
  readonly notChecked: number;
};

export type RecipientCheckItemView = {
  readonly recipientId: string;
  readonly category: RecipientCheckCategoryValue;
  readonly decision: FirstContactDecision | null;
  readonly skipReason: RecipientSkipReason | null;
};

export type RecipientCheckView = {
  readonly id: string;
  readonly status: RecipientCheckStatusValue;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly lastProgressAt: string;
  readonly processedCount: number;
  readonly totalCount: number;
  readonly stale: boolean;
  readonly lastCheckedAt: string | null;
  readonly failureCode: string | null;
  readonly summary: RecipientCheckSummary | null;
  readonly items: readonly RecipientCheckItemView[];
};

export type RecipientCheckStateView = {
  readonly check: RecipientCheckView | null;
};
