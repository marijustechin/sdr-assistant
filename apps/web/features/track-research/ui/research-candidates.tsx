'use client';

import { useMemo } from 'react';

import type {
  ResearchCandidate,
  ResearchResultView,
} from '@/entities/research/client';
import { toHttpUrl } from '@/shared/lib/url';

import { SourceLink } from './source-link';

function websiteHref(value: string): string | null {
  const direct = toHttpUrl(value);

  if (direct !== null) {
    return direct;
  }

  const trimmed = value.trim();

  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)
    ? toHttpUrl(`https://${trimmed}`)
    : null;
}

function relevanceTone(relevance: string): 'ok' | 'muted' | 'error' {
  return relevance === 'EXACT_PRODUCT' ? 'ok' : 'muted';
}

function CandidateWebsite({ website }: { website: string | null }) {
  if (website === null) {
    return <span className="muted">—</span>;
  }

  const href = websiteHref(website);

  if (href === null) {
    return <span>{website}</span>;
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="source-link"
      title={href}
    >
      {website}
    </a>
  );
}

function CandidateRow({ candidate }: { candidate: ResearchCandidate }) {
  return (
    <tr>
      <th scope="row">{candidate.name}</th>
      <td>
        <CandidateWebsite website={candidate.website} />
      </td>
      <td>{candidate.country ?? <span className="muted">—</span>}</td>
      <td>
        <span
          className={`status ${relevanceTone(candidate.proposedRelevance)}`}
        >
          <span className="dot" aria-hidden="true" />
          {candidate.proposedRelevance}
        </span>
      </td>
      <td>
        {candidate.evidenceUrls.length === 0 ? (
          <span className="muted">No evidence URL</span>
        ) : (
          <ul className="candidate-evidence">
            {candidate.evidenceUrls.map((url) => (
              <li key={url}>
                <SourceLink url={url} />
              </li>
            ))}
          </ul>
        )}
      </td>
    </tr>
  );
}

/**
 * The saved Research V2 companies as the model returned them.
 *
 * The classification badge is explicitly presented as a proposal. The table
 * does not merge duplicate rows, re-rank candidates or add verified status.
 */
export function ResearchCandidates({ result }: { result: ResearchResultView }) {
  const groups = useMemo(() => {
    const grouped = new Map<string, ResearchCandidate[]>();

    for (const candidate of result.candidates) {
      const key = candidate.section ?? 'Candidates';
      const current = grouped.get(key);

      if (current === undefined) {
        grouped.set(key, [candidate]);
      } else {
        current.push(candidate);
      }
    }

    return [...grouped.entries()];
  }, [result.candidates]);

  if (result.candidates.length === 0) {
    return (
      <section className="card">
        <h2>Companies</h2>
        <p>
          The research completed, but no structured candidate rows could be read
          from the model output. The model text is preserved in Overview.
        </p>
        {result.warnings.length > 0 && (
          <ul className="hint candidate-warnings">
            {result.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>Companies</h2>
        <span className="muted">
          {result.candidates.length} candidate
          {result.candidates.length === 1 ? '' : 's'}
        </span>
      </div>

      <p className="hint">
        Classifications are the model&apos;s proposals and have not been
        independently verified.
      </p>

      {result.warnings.length > 0 && (
        <ul className="hint candidate-warnings">
          {result.warnings.map((warning, index) => (
            <li key={`${warning}-${index}`}>{warning}</li>
          ))}
        </ul>
      )}

      {groups.map(([section, candidates]) => (
        <div key={section} className="candidate-group">
          <h3 className="candidate-section">{section}</h3>
          <div className="candidate-table-wrap">
            <table className="candidate-table">
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col">Website</th>
                  <th scope="col">Country</th>
                  <th scope="col">Proposed classification</th>
                  <th scope="col">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((candidate) => (
                  <CandidateRow key={candidate.key} candidate={candidate} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}
