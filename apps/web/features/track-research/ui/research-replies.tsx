import type { CommunicationReplies } from '@/entities/research/client';
import { formatDateTime } from '@/shared/lib/format';

import {
  COMMUNICATION_REPLY_CATEGORY_TONES,
  replyCategoryLabel,
} from '../model/replies';

type ResearchRepliesProps = {
  readonly replies: CommunicationReplies;
};

/**
 * Read-only reply list for one research.
 *
 * Replies are linked and interpreted automatically after mailbox
 * synchronization. This view never offers a reply action and is not a mailbox
 * client.
 */
export function ResearchReplies({ replies }: ResearchRepliesProps) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Replies</h2>
          <p className="muted">
            Linked replies to this research&apos;s initial email.
          </p>
        </div>
        {replies.summary.pending > 0 && (
          <span className="muted">
            {replies.summary.pending} waiting for interpretation
          </span>
        )}
      </div>

      {replies.items.length === 0 ? (
        <p className="muted">
          No replies linked yet. New replies are processed automatically after
          the mailbox is synchronized.
        </p>
      ) : (
        <ul className="contact-list">
          {replies.items.map((item) => {
            const tone =
              item.category === null
                ? item.status === 'FAILED'
                  ? 'error'
                  : 'muted'
                : COMMUNICATION_REPLY_CATEGORY_TONES[item.category];

            return (
              <li key={item.id} className="contact-row">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="contact-company">{item.companyName}</p>
                    <p className="muted">{item.companyDomain}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.optOut && (
                      <span className="status error">
                        <span className="dot" aria-hidden="true" />
                        Opt-out registered
                      </span>
                    )}
                    <span className={`status ${tone}`}>
                      <span className="dot" aria-hidden="true" />
                      {item.status === 'FAILED'
                        ? 'Interpretation failed'
                        : replyCategoryLabel(item.category)}
                    </span>
                  </div>
                </div>

                <p className="company-subtitle">Reply</p>
                <p>{item.subject}</p>
                <p className="muted">
                  {item.fromAddress} ·{' '}
                  {item.receivedAt === null
                    ? 'date unavailable'
                    : formatDateTime(item.receivedAt)}
                </p>

                {item.summary !== null ? (
                  <p>{item.summary}</p>
                ) : item.status === 'PENDING' ? (
                  <p className="hint">Waiting for interpretation.</p>
                ) : (
                  <p className="hint">
                    The reply could not be interpreted
                    {item.failureCode === null ? '' : ` (${item.failureCode})`}.
                    It will be retried after the next mailbox synchronization.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
