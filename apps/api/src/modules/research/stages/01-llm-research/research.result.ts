/**
 * Deterministic construction of the persisted Research V2 result.
 *
 * The model returns Markdown. This module extracts the candidate tables without
 * calling a model again, without changing the prompt or request, and without
 * reclassifying anything: a classification token is copied verbatim from the
 * model's own table cell or section heading.
 *
 * A parsing failure is never fatal for persistence. The caller always stores the
 * complete original provider response; this module also returns the complete
 * model text, so an unparsed answer remains visible.
 */

export const RESEARCH_RESULT_SCHEMA_VERSION = 2;
export const RESEARCH_RESULT_COMPLETED_THROUGH = '01-llm-research';

export type ResearchCandidate = {
  /** The model's section heading that contained the row, when one exists. */
  section: string | null;
  name: string;
  website: string | null;
  country: string | null;
  /** Copied verbatim from the model output; never inferred. */
  proposedRelevance: string;
  evidenceUrls: string[];
};

export type ResearchParseSummary = {
  /** Data rows examined in candidate-bearing tables. */
  tableRows: number;
  candidateRows: number;
  unreadableRows: number;
  /** Tables recognised as candidate tables. */
  candidateTables: number;
  /** Candidate-like tables skipped because their structure could not be read. */
  unparsedCandidateTables: number;
};

export type ResearchStats = {
  durationMs: number;
  searchCount: number;
  model: string | null;
  providerStatus: string | null;
  usage: Record<string, unknown> | null;
  toolUsage: Record<string, unknown> | null;
  responseCreatedAt: string | null;
  responseCompletedAt: string | null;
};

export type ResearchResult = {
  schemaVersion: typeof RESEARCH_RESULT_SCHEMA_VERSION;
  completedThrough: typeof RESEARCH_RESULT_COMPLETED_THROUGH;
  summary: string;
  companies: ResearchCandidate[];
  parse: ResearchParseSummary;
  stats: ResearchStats;
  warnings: string[];
};

export type ParsedCandidates = {
  companies: ResearchCandidate[];
  parse: ResearchParseSummary;
  warnings: string[];
};

const CLASSIFICATION_TOKENS = [
  'EXACT_PRODUCT',
  'PRODUCT_CATEGORY',
  'UNKNOWN',
  'POTENTIAL_BUYER',
  'NOT_RELEVANT',
] as const;

const CLASSIFICATION_PATTERN = new RegExp(
  `\\b(${CLASSIFICATION_TOKENS.join('|')})\\b`,
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function cleanCell(value: string): string {
  return value.replace(/\*\*/g, '').replace(/`/g, '').trim();
}

function nullableCell(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }

  const cleaned = cleanCell(value);

  return cleaned === '' || cleaned === '—' || cleaned === '-' ? null : cleaned;
}

function classificationToken(value: string): string | null {
  const match = CLASSIFICATION_PATTERN.exec(cleanCell(value));

  return match?.[1] ?? null;
}

function splitRow(line: string): string[] {
  const cells = line.split('|');

  if (cells[0]?.trim() === '') {
    cells.shift();
  }

  if (cells[cells.length - 1]?.trim() === '') {
    cells.pop();
  }

  return cells.map((cell) => cell.trim());
}

function isSeparatorRow(cells: readonly string[]): boolean {
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{2,}:?$/.test(cell.trim()))
  );
}

function normalizeHeader(value: string): string {
  return cleanCell(value).toLowerCase().replace(/\s+/g, ' ').trim();
}

const COMPANY_IDENTITY_WORDS = new Set([
  'company',
  'candidate',
  'operator',
  'supplier',
  'seller',
  'business',
  'organisation',
  'organization',
]);

function isCompanyHeader(value: string): boolean {
  const words = normalizeHeader(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = words.replace(/ name$/, '');

  if (COMPANY_IDENTITY_WORDS.has(base)) {
    return true;
  }

  const parts = base.split(' ');

  if (
    parts.length === 2 &&
    COMPANY_IDENTITY_WORDS.has(parts[0] ?? '') &&
    COMPANY_IDENTITY_WORDS.has(parts[1] ?? '')
  ) {
    return true;
  }

  return (
    parts.length === 3 &&
    parts[1] === 'or' &&
    COMPANY_IDENTITY_WORDS.has(parts[0] ?? '') &&
    COMPANY_IDENTITY_WORDS.has(parts[2] ?? '')
  );
}

function extractUrls(value: string): string[] {
  const matches = value.match(/https?:\/\/[^\s<>"']+/g) ?? [];
  const urls: string[] = [];
  const seen = new Set<string>();

  for (const match of matches) {
    const url = match.replace(/[),.;]+$/, '');

    if (url !== '' && !seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  }

  return urls;
}

type TableBlock = {
  heading: string | null;
  classification: string | null;
  rows: string[][];
};

type ColumnLayout = {
  company: number;
  combined: number;
  website: number;
  country: number;
  relevance: number;
  evidence: number;
};

function tableLayout(header: readonly string[]): ColumnLayout {
  const normalized = header.map(normalizeHeader);

  return {
    company: normalized.findIndex((cell) => isCompanyHeader(cell)),
    combined: normalized.findIndex((cell) =>
      /(company|candidate|operator|supplier|seller).*website.*country/.test(
        cell,
      ),
    ),
    website: normalized.findIndex((cell) =>
      /^(website|website url|web site)$/.test(cell),
    ),
    country: normalized.findIndex((cell) =>
      /^(country|target country)$/.test(cell),
    ),
    relevance: normalized.findIndex((cell) =>
      /proposed relevance|^relevance$|proposed classification|^classification$/.test(
        cell,
      ),
    ),
    evidence: normalized.findIndex((cell) =>
      /evidence|documented|commercial relevance|commercial activity/.test(cell),
    ),
  };
}

function candidateLikeTableReason(
  layout: ColumnLayout,
  table: TableBlock,
): string | null {
  const hasIdentity = layout.company >= 0 || layout.combined >= 0;
  const hasClassificationSource =
    layout.relevance >= 0 || table.classification !== null;
  const structuralSignals = [
    layout.website >= 0,
    layout.country >= 0,
    layout.evidence >= 0,
  ].filter(Boolean).length;

  if (hasIdentity && hasClassificationSource) {
    return null;
  }

  if (hasClassificationSource && !hasIdentity && structuralSignals >= 1) {
    return 'no recognised company column';
  }

  if (
    hasIdentity &&
    !hasClassificationSource &&
    (structuralSignals >= 2 || layout.evidence >= 0)
  ) {
    return 'no proposed relevance column or classified section heading';
  }

  if (!hasIdentity && !hasClassificationSource && structuralSignals >= 3) {
    return 'no recognised company column and no proposed relevance column or classified section heading';
  }

  return null;
}

function collectTables(text: string): TableBlock[] {
  const lines = text.split(/\r?\n/);
  const tables: TableBlock[] = [];
  let heading: string | null = null;
  let sectionClassification: string | null = null;
  let current: string[][] | null = null;
  let currentHeading: string | null = null;
  let currentClassification: string | null = null;

  function flush(): void {
    if (current !== null && current.length > 0) {
      tables.push({
        heading: currentHeading,
        classification: currentClassification,
        rows: current,
      });
    }

    current = null;
    currentHeading = null;
    currentClassification = null;
  }

  for (const line of lines) {
    const headingMatch = /^(#{2,3})\s+(.+)$/.exec(line);

    if (headingMatch !== null) {
      flush();
      heading = headingMatch[2].trim();

      const token = classificationToken(heading);

      if (headingMatch[1] === '##') {
        sectionClassification = token;
      } else if (token !== null) {
        sectionClassification = token;
      }

      continue;
    }

    if (line.startsWith('|')) {
      if (current === null) {
        current = [];
        currentHeading = heading;
        currentClassification = sectionClassification;
      }

      current.push(splitRow(line));
      continue;
    }

    flush();
  }

  flush();

  return tables;
}

function rowIdentity(
  cells: readonly string[],
  layout: ColumnLayout,
): { name: string; website: string | null; country: string | null } | null {
  if (layout.combined >= 0) {
    const combined = cleanCell(cells[layout.combined] ?? '');
    const parts = combined.split(/\s+·\s+/);
    const name = parts[0]?.trim() ?? '';

    if (name === '') {
      return null;
    }

    return {
      name,
      website: nullableCell(parts[1]),
      country: parts.length >= 3 ? nullableCell(parts.slice(2).join(' · ')) : null,
    };
  }

  if (layout.company < 0) {
    return null;
  }

  const name = cleanCell(cells[layout.company] ?? '');

  if (name === '') {
    return null;
  }

  return {
    name,
    website:
      layout.website >= 0 ? nullableCell(cells[layout.website]) : null,
    country:
      layout.country >= 0 ? nullableCell(cells[layout.country]) : null,
  };
}

/**
 * Extracts the model's candidate rows from its Markdown.
 *
 * Tables without a company column and without a classification source are not
 * candidate tables and are ignored. A table with a classification column may
 * supply the token per row; otherwise the token comes from the section heading.
 * No missing token is replaced with a guessed class.
 */
export function parseResearchCandidates(text: string): ParsedCandidates {
  const emptyParse = (): ResearchParseSummary => ({
    tableRows: 0,
    candidateRows: 0,
    unreadableRows: 0,
    candidateTables: 0,
    unparsedCandidateTables: 0,
  });
  const empty: ParsedCandidates = {
    companies: [],
    parse: emptyParse(),
    warnings: [],
  };

  try {
    const companies: ResearchCandidate[] = [];
    const warnings: string[] = [];
    const unreadableReasons = new Map<string, number>();
    let tableRows = 0;
    let unreadableRows = 0;
    let candidateTables = 0;
    let unparsedCandidateTables = 0;

    for (const table of collectTables(text)) {
      if (table.rows.length < 2) {
        continue;
      }

      const header = table.rows[0] ?? [];
      const layout = tableLayout(header);
      const hasIdentity = layout.company >= 0 || layout.combined >= 0;
      const hasClassificationSource =
        layout.relevance >= 0 || table.classification !== null;

      if (!hasIdentity || !hasClassificationSource) {
        const reason = candidateLikeTableReason(layout, table);

        if (reason !== null) {
          unparsedCandidateTables += 1;
          const dataRows = table.rows
            .slice(1)
            .filter((row) => !isSeparatorRow(row));
          const headerLabel = header
            .map((cell) => cleanCell(cell))
            .join(' | ')
            .slice(0, 300);

          warnings.push(
            `A candidate-like table could not be parsed and was skipped: ${reason} (${dataRows.length} data row${dataRows.length === 1 ? '' : 's'}; header: "${headerLabel}").`,
          );
        }

        continue;
      }

      candidateTables += 1;
      const dataRows = table.rows
        .slice(1)
        .filter((row) => !isSeparatorRow(row));

      for (const cells of dataRows) {
        tableRows += 1;

        const rowToken =
          layout.relevance >= 0
            ? classificationToken(cells[layout.relevance] ?? '')
            : null;
        const token = rowToken ?? table.classification;
        const identity = rowIdentity(cells, layout);
        const reasons: string[] = [];

        if (token === null) {
          reasons.push('missing or unrecognised proposed relevance');
        }

        if (identity === null) {
          reasons.push('missing company name');
        }

        if (token === null || identity === null) {
          unreadableRows += 1;
          const reason = reasons.join('; ');
          unreadableReasons.set(
            reason,
            (unreadableReasons.get(reason) ?? 0) + 1,
          );
          continue;
        }

        const evidenceCell =
          layout.evidence >= 0
            ? (cells[layout.evidence] ?? '')
            : (cells[cells.length - 1] ?? '');

        companies.push({
          section: table.heading,
          name: identity.name,
          website: identity.website,
          country: identity.country,
          proposedRelevance: token,
          evidenceUrls: extractUrls(evidenceCell),
        });
      }
    }

    if (text.trim() === '') {
      warnings.push('No model text was returned.');
    } else if (tableRows === 0) {
      warnings.push('No candidate table was found in the model output.');
    }

    if (unreadableRows > 0) {
      const reasons = [...unreadableReasons.entries()]
        .map(([reason, count]) => `${reason} (${count})`)
        .join('; ');

      warnings.push(
        `${unreadableRows} candidate row${unreadableRows === 1 ? '' : 's'} could not be parsed (${reasons}).`,
      );
    }

    return {
      companies,
      parse: {
        tableRows,
        candidateRows: companies.length,
        unreadableRows,
        candidateTables,
        unparsedCandidateTables,
      },
      warnings,
    };
  } catch {
    return {
      ...empty,
      warnings: [
        'The model output could not be parsed; the original response and model text are preserved.',
      ],
    };
  }
}

function extractModelText(response: Record<string, unknown>): string {
  const parts: string[] = [];

  for (const item of asArray(response.output)) {
    if (!isRecord(item) || item.type !== 'message') {
      continue;
    }

    for (const content of asArray(item.content)) {
      if (
        isRecord(content) &&
        content.type === 'output_text' &&
        typeof content.text === 'string'
      ) {
        parts.push(content.text);
      }
    }
  }

  if (parts.length > 0) {
    return parts.join('\n');
  }

  return typeof response.output_text === 'string' ? response.output_text : '';
}

function asRecordOrNull(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function asIsoTimestamp(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value * 1000);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  if (typeof value === 'string') {
    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  return null;
}

function webSearchCount(toolUsage: Record<string, unknown> | null): number | null {
  if (toolUsage === null) {
    return null;
  }

  const webSearch = asRecordOrNull(toolUsage.web_search);

  if (webSearch === null) {
    return null;
  }

  const count = webSearch.num_requests;

  return typeof count === 'number' && Number.isFinite(count) && count >= 0
    ? Math.trunc(count)
    : null;
}

export type BuildResearchResultInput = {
  response: unknown;
  /** Search count counted from the event stream; used when the API omits it. */
  eventSearchCount: number;
  startedAt: Date;
  finishedAt: Date;
};

/**
 * Builds the persisted `researches.result` value.
 *
 * Never throws for malformed or unexpected provider output: such output produces
 * an empty candidate list, the complete model text (when available) and a
 * warning. The caller persists the original response separately in the same
 * final write.
 */
export function buildResearchResult(
  input: BuildResearchResultInput,
): ResearchResult {
  try {
    const response = asRecordOrNull(input.response);
    const text = response === null ? '' : extractModelText(response);
    const parsed = parseResearchCandidates(text);
    const warnings = [...parsed.warnings];

    if (response === null) {
      warnings.push('The provider response was not a readable object.');
    }

    const providerStatus =
      response !== null && typeof response.status === 'string'
        ? response.status
        : null;

    if (providerStatus !== null && providerStatus !== 'completed') {
      warnings.push(`Provider status: ${providerStatus}.`);
    }

    const toolUsage =
      response === null ? null : asRecordOrNull(response.tool_usage);
    const usage = response === null ? null : asRecordOrNull(response.usage);
    const searchCount = webSearchCount(toolUsage) ?? input.eventSearchCount;

    return {
      schemaVersion: RESEARCH_RESULT_SCHEMA_VERSION,
      completedThrough: RESEARCH_RESULT_COMPLETED_THROUGH,
      summary: text,
      companies: parsed.companies,
      parse: parsed.parse,
      stats: {
        durationMs: Math.max(
          0,
          input.finishedAt.getTime() - input.startedAt.getTime(),
        ),
        searchCount,
        model:
          response !== null && typeof response.model === 'string'
            ? response.model
            : null,
        providerStatus,
        usage,
        toolUsage,
        responseCreatedAt:
          response === null ? null : asIsoTimestamp(response.created_at),
        responseCompletedAt:
          response === null ? null : asIsoTimestamp(response.completed_at),
      },
      warnings,
    };
  } catch {
    // This is deliberately total: the caller persists the original response in
    // the same final write, so an unexpected parsing bug must not lose it.
    return {
      schemaVersion: RESEARCH_RESULT_SCHEMA_VERSION,
      completedThrough: RESEARCH_RESULT_COMPLETED_THROUGH,
      summary: '',
      companies: [],
      parse: {
        tableRows: 0,
        candidateRows: 0,
        unreadableRows: 0,
        candidateTables: 0,
        unparsedCandidateTables: 0,
      },
      stats: {
        durationMs: Math.max(
          0,
          input.finishedAt.getTime() - input.startedAt.getTime(),
        ),
        searchCount: input.eventSearchCount,
        model: null,
        providerStatus: null,
        usage: null,
        toolUsage: null,
        responseCreatedAt: null,
        responseCompletedAt: null,
      },
      warnings: [
        'The model output could not be parsed; the original response and model text are preserved.',
      ],
    };
  }
}
