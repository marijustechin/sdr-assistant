import type {
  SemanticResearchContext,
  SemanticSourceMessage,
} from './communication-history.semantic.types.js';

export const SEMANTIC_MAX_MESSAGE_CHARS = 6_000;
export const SEMANTIC_MAX_OFFER_CHARS = 6_000;
export const SEMANTIC_MAX_TOTAL_CHARS = 60_000;

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const DOMAIN_PATTERN =
  /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:lt|lv|ee|pl|de|com|eu|net|org|io)\b/gi;
const PHONE_PATTERN = /(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/g;
const LONG_ID_PATTERN = /\b(?:\d{9,}|[A-Z]{2}\d{2}[A-Z0-9]{10,})\b/g;
const LEGAL_ENTITY_PATTERN =
  /\b(?:UAB|MB|AB|IĮ|VšĮ|SIA|AS|OÜ|Ltd\.?|LLC|GmbH|AG|Inc\.?|Corp\.?|Sp\. z o\.o\.)\s+["„“'’]?[^\n,;]{2,80}["“”'’]?/gi;
const LEGAL_ENTITY_TEST =
  /\b(?:UAB|MB|AB|IĮ|VšĮ|SIA|AS|OÜ|Ltd\.?|LLC|GmbH|AG|Inc\.?|Corp\.?|Sp\. z o\.o\.)\s+["„“'’]?[^\n,;]{2,80}["“”'’]?/i;

const SIGNATURE_MARKER =
  /^[_*]*(?:--|—|–|best|kind|warm)\s*regards\b|^[_*]*regards\b|^[_*]*(?:pagarbiai|su pagarba|ar cieņu|ar cieņa|mit freundlichen grüßen|freundliche grüße|pozdrawiam|z poważaniem|lugupidamisega|parimate soovidega|med venlig hilsen|cordialement|salutations|sincerely|yours faithfully|thank you|thanks)\b|^--\s*$|^(?:chief executive officer|ceo)\b/i;
const REPLY_SIGNATURE_MARKER =
  /^--\s*$|^(?:best|kind|warm)\s+regards\b|^regards\b|^pagarbiai\b|^ar cieņu\b|^mit freundlichen grüßen\b|^pozdrawiam\b|^lugupidamisega\b/i;
const GREETING =
  /^(?:sveiki|laba diena|labdien|hello|dear|guten tag|hallo|dzień dobry|tere|hei|bonjour)\b/i;

const FORWARD_MARKER =
  /originalus laiškas|original message|forwarded message|weitergeleitete nachricht|pārsūtītā ziņa|przekazana wiadomość|algne kiri/i;

const HEADER_LINE =
  /^(?:from|sent|to|subject|tema|data|siuntėjas|gavėjas|von|gesendet|an|betreff|no|komu|temat|data wysłania):\s/i;

const OPT_OUT_PATTERNS: readonly {
  readonly code: string;
  readonly pattern: RegExp;
}[] = [
  { code: 'OPT_OUT_UNSUBSCRIBE', pattern: /\bunsubscribe\b/i },
  { code: 'OPT_OUT_OPT_OUT', pattern: /\bopt[-\s]?out\b/i },
  { code: 'OPT_OUT_REMOVE', pattern: /\bremove me\b/i },
  { code: 'OPT_OUT_DO_NOT_CONTACT', pattern: /\bdo not (?:contact|email|send)\b/i },
  { code: 'OPT_OUT_DO_NOT_CONTACT', pattern: /\bdon't (?:contact|email|send)\b/i },
  { code: 'OPT_OUT_STOP', pattern: /\bstop (?:emailing|sending|contacting)\b/i },
  { code: 'OPT_OUT_NO_MORE', pattern: /\bno more (?:emails|messages)\b/i },
  { code: 'OPT_OUT_TAKE_OFF', pattern: /\btake me off\b/i },
  { code: 'OPT_OUT_LT', pattern: /\b(?:atsisak|nepageidau|nereikia|nesiųsk|nebesiųsk|nebekreipk|pašalink|ištrink|nutrauk)\w*/i },
  { code: 'OPT_OUT_LV', pattern: /\b(?:atteikties|nevēlos|nepiepras|nesūt|izņem|dzēs)\w*/i },
  { code: 'OPT_OUT_EE', pattern: /\b(?:loobu|ei soovi|ärge saatke|eemaldage)\w*/i },
  { code: 'OPT_OUT_PL', pattern: /\b(?:rezygnuj|wypisz|nie wysyłaj|usuń)\w*/i },
  { code: 'OPT_OUT_DE', pattern: /\b(?:abmelden|keine e-?mails|nicht kontaktieren|entfernen)\b/i },
];

export function isCompleteBody(message: SemanticSourceMessage): boolean {
  return (
    message.bodyStatus === 'PARSED' &&
    !message.bodyTruncated &&
    message.bodyCiphertext !== null
  );
}

function normalizeIdentityVariants(value: string): string[] {
  const trimmed = value.trim();
  if (trimmed.length < 4) return [];

  const withoutLegal = trimmed
    .replace(
      /^(?:UAB|MB|AB|IĮ|VšĮ|SIA|AS|OÜ|Ltd\.?|LLC|GmbH|AG|Inc\.?|Corp\.?|Sp\. z o\.o\.)\s+/i,
      '',
    )
    .replace(/["„“”'’]/g, '')
    .trim();

  return [
    trimmed,
    trimmed.replace(/\s+/g, ' '),
    trimmed.replace(/\s+/g, ''),
    withoutLegal,
    withoutLegal.replace(/\s+/g, ''),
    trimmed.replace(/([a-z])([A-Z])/g, '$1 $2'),
  ].filter((item) => item.length >= 4);
}

export function collectKnownIdentities(
  context: SemanticResearchContext,
  messages: readonly SemanticSourceMessage[],
): string[] {
  const known = new Set<string>();
  const add = (value: string | null | undefined): void => {
    if (typeof value !== 'string') return;
    for (const variant of normalizeIdentityVariants(value)) known.add(variant);
  };

  for (const company of context.companies) {
    add(company.companyName);
    add(company.domain);
    add(company.primaryEmail);
    for (const email of company.alternativeEmails) add(email);
  }
  for (const account of context.accounts) {
    add(account.name);
    add(account.senderName);
    add(account.emailAddress);
  }
  for (const message of messages) {
    add(message.fromName);
    add(message.fromAddress);
    for (const list of [message.to, message.cc]) {
      for (const participant of list) {
        add(participant.name);
        add(participant.address);
      }
    }
  }

  return [...known].sort((left, right) => right.length - left.length);
}

function stripNonContent(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const kept: string[] = [];
  let inSignature = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === '' || FORWARD_MARKER.test(trimmed)) continue;

    if (SIGNATURE_MARKER.test(trimmed)) {
      inSignature = true;
      continue;
    }
    if (inSignature) {
      if (GREETING.test(trimmed)) inSignature = false;
      else continue;
    }

    if (
      /^>/.test(trimmed) ||
      HEADER_LINE.test(trimmed) ||
      /^on .+ wrote:$/i.test(trimmed) ||
      /\b(?:rašė|schrieb|wrote|a écrit):$/i.test(trimmed) ||
      /^-----original message-----$/i.test(trimmed) ||
      /^_{10,}$/.test(trimmed) ||
      /^(?:links?|saite|nuorodos?):?$/i.test(trimmed) ||
      /^\[\d+\]\s*(?:tel:|\[URL\])/i.test(trimmed) ||
      /^\[?\d+\]?\s*\[URL\]$/i.test(trimmed) ||
      /confidential|privileged|unsubscribe|this (?:e-?mail|message) (?:is|may)/i.test(trimmed) ||
      /^(?:chief executive officer|ceo|tel\.?|web|bni|member|chapter|mob\.?|phone)\b/i.test(trimmed) ||
      /^(?:the nordic sauna|engineered for the modern dealer)/i.test(trimmed)
    ) {
      continue;
    }

    kept.push(line);
  }

  return kept.join('\n').trim();
}

export function hasResidualPii(value: string, known: readonly string[]): boolean {
  return (
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(value) ||
    /\b(?:https?:\/\/|www\.)[^\s<>()]+/i.test(value) ||
    /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:lt|lv|ee|pl|de|com|eu|net|org|io)\b/i.test(
      value,
    ) ||
    /(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/.test(value) ||
    /\btel:\S+/i.test(value) ||
    /\b(?:\d{9,}|[A-Z]{2}\d{2}[A-Z0-9]{10,})\b/.test(value) ||
    LEGAL_ENTITY_TEST.test(value) ||
    known.some((needle) => value.toLowerCase().includes(needle.toLowerCase()))
  );
}

export type SanitizedSemanticText = {
  readonly text: string;
  readonly truncated: boolean;
  readonly piiFound: boolean;
};

export function sanitizeSemanticText(
  input: string,
  known: readonly string[],
  maxChars: number = SEMANTIC_MAX_MESSAGE_CHARS,
): SanitizedSemanticText {
  let value = stripNonContent(input);

  value = replacePii(value, known);

  const truncated = value.length > maxChars;
  if (truncated) value = value.slice(0, maxChars);

  return {
    text: value,
    truncated,
    piiFound: hasResidualPii(value, known),
  };
}

function replacePii(value: string, known: readonly string[]): string {
  let result = value;

  for (const needle of known) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(
      new RegExp(
        `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
        'giu',
      ),
      '[COMPANY]',
    );
  }

  return result
    .replace(EMAIL_PATTERN, '[EMAIL]')
    .replace(URL_PATTERN, '[URL]')
    .replace(DOMAIN_PATTERN, '[DOMAIN]')
    .replace(LEGAL_ENTITY_PATTERN, '[COMPANY]')
    .replace(/\btel:\S+/gi, '[PHONE]')
    .replace(PHONE_PATTERN, '[PHONE]')
    .replace(LONG_ID_PATTERN, '[ID]')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Reply-specific cleaning.
 *
 * Quoted original messages, headers and forwards are removed, but reply text is
 * otherwise preserved. In particular an opt-out sentence is not stripped merely
 * because it contains a word such as "unsubscribe", and a short reply beginning
 * with "thanks" is not mistaken for a signature. PII is replaced before the text
 * reaches the model or the deterministic opt-out check.
 */
export function sanitizeReplyText(
  input: string,
  known: readonly string[],
  maxChars: number = SEMANTIC_MAX_MESSAGE_CHARS,
): SanitizedSemanticText {
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    if (
      /^>/.test(trimmed) ||
      /^on .+ wrote:$/i.test(trimmed) ||
      /\b(?:rašė|schrieb|wrote|a écrit):$/i.test(trimmed) ||
      /^-----original message-----$/i.test(trimmed) ||
      FORWARD_MARKER.test(trimmed) ||
      HEADER_LINE.test(trimmed)
    ) {
      break;
    }

    if (REPLY_SIGNATURE_MARKER.test(trimmed)) break;

    kept.push(line);
  }

  let value = replacePii(kept.join('\n').trim(), known);
  const truncated = value.length > maxChars;
  if (truncated) value = value.slice(0, maxChars);

  return {
    text: value,
    truncated,
    piiFound: hasResidualPii(value, known),
  };
}

export function detectOptOut(
  inboundMessages: readonly {
    readonly id: string;
    readonly body: string;
  }[],
): {
  readonly detected: boolean;
  readonly checkComplete: boolean;
  readonly messageIds: string[];
  readonly reasonCodes: string[];
} {
  const messageIds = new Set<string>();
  const reasonCodes = new Set<string>();

  for (const message of inboundMessages) {
    for (const candidate of OPT_OUT_PATTERNS) {
      if (candidate.pattern.test(message.body)) {
        messageIds.add(message.id);
        reasonCodes.add(candidate.code);
      }
    }
  }

  return {
    detected: messageIds.size > 0,
    checkComplete: true,
    messageIds: [...messageIds],
    reasonCodes: [...reasonCodes],
  };
}
