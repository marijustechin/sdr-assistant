/**
 * Injection tokens for mailbox acquisition collaborators. Interfaces cannot be
 * Nest providers, so the module binds these tokens to production adapters and
 * tests construct the service with fakes.
 */
export const MAILBOX_PERSISTENCE = 'MAILBOX_PERSISTENCE';

export const MAILBOX_READER_FACTORY = 'MAILBOX_READER_FACTORY';

export const MAILBOX_BODY_CIPHER = 'MAILBOX_BODY_CIPHER';

export const MAILBOX_SYNC_OPTIONS = 'MAILBOX_SYNC_OPTIONS';
