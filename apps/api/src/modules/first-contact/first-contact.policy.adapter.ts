import { Injectable } from '@nestjs/common';

import type { FirstContactPolicyGate } from './first-contact.ports.js';
import type { PolicyDecision } from './first-contact.types.js';

const DENIED: PolicyDecision = {
  allowed: false,
  code: 'POLICY_NOT_CONFIGURED',
  message:
    'No approved jurisdiction-specific sending policy is configured, so first-contact sending is disabled.',
};

/** Research-scoped policy availability, with the global gate as fallback. */
export function isPolicyConfiguredFor(
  policy: FirstContactPolicyGate,
  researchId: string,
): boolean {
  return policy.isConfiguredFor?.(researchId) ?? policy.isConfigured();
}

/**
 * Production default: fail closed.
 *
 * Real commercial activation requires a separately approved, jurisdiction-
 * specific sending policy. Until such a policy is supplied, every launch and
 * every send is denied even if the execution core were wired into the
 * application.
 */
@Injectable()
export class UnconfiguredFirstContactPolicyGate
  implements FirstContactPolicyGate
{
  isConfigured(): boolean {
    return false;
  }

  version(): string {
    return 'first-contact-v1';
  }

  messageFooter(): string | null {
    return null;
  }

  assertLaunchAllowed(): PolicyDecision {
    return DENIED;
  }

  assertSendAllowed(): PolicyDecision {
    return DENIED;
  }
}
