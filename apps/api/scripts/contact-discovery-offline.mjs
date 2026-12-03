import { readFileSync } from 'node:fs';
import { extractContactCandidates } from '../dist/modules/contact-discovery/contact-discovery.extractor.js';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function required(name) {
  const value = argument(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const artifactPath = required('--artifact');
const domain = argument('--domain') ?? 'decormania.eu';
const expectedEmail = required('--expect-email').toLowerCase();
const expectedPhone = required('--expect-phone');
const expectedAddress = required('--expect-address');
const falsePhones = (argument('--false-phones') ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

const artifact = JSON.parse(readFileSync(artifactPath, 'utf8'));
const company = artifact.results?.find((result) => result.domain === domain);
if (!company) throw new Error(`No pilot result for ${domain}`);

const html = company.checks?.website?.bodyText;
const sourceUrl = company.checks?.website?.finalUrl;
if (typeof html !== 'string' || html.length === 0) {
  throw new Error('Saved pilot HTML is missing.');
}
if (typeof sourceUrl !== 'string') {
  throw new Error('Saved final URL is missing.');
}

const result = extractContactCandidates({ html, sourceUrl });
const emails = result.candidates.filter((candidate) => candidate.kind === 'email');
const phones = result.candidates.filter((candidate) => candidate.kind === 'phone');
const addresses = result.candidates.filter(
  (candidate) => candidate.kind === 'postal_address',
);
const jsonLdCandidates = result.candidates.filter(
  (candidate) => candidate.method === 'json_ld',
);

const emailOk = emails.some(
  (candidate) =>
    candidate.normalized === expectedEmail && candidate.method === 'json_ld',
);
const phoneOk = phones.some(
  (candidate) =>
    candidate.normalized === expectedPhone && candidate.method === 'json_ld',
);
const addressOk = addresses.some(
  (candidate) =>
    candidate.method === 'json_ld' &&
    candidate.value.toLowerCase().includes(expectedAddress.toLowerCase()),
);
const falsePhonesIgnored = falsePhones.every(
  (value) => !phones.some((candidate) => candidate.normalized === value),
);

const summary = {
  domain,
  sourceUrl,
  companyNames: result.companyNames,
  candidateCount: result.candidates.length,
  byMethod: Object.fromEntries(
    ['json_ld', 'mailto', 'tel', 'visible_text'].map((method) => [
      method,
      result.candidates.filter((candidate) => candidate.method === method).length,
    ]),
  ),
  extracted: {
    emails: emails.map((candidate) => ({
      value: candidate.normalized,
      method: candidate.method,
      evidence: candidate.evidence.context,
    })),
    phones: phones.map((candidate) => ({
      value: candidate.normalized,
      method: candidate.method,
      evidence: candidate.evidence.context,
    })),
    addresses: addresses.map((candidate) => ({
      value: candidate.value,
      method: candidate.method,
      evidence: candidate.evidence.context,
    })),
    jsonLdCount: jsonLdCandidates.length,
  },
  assertions: {
    emailOk,
    phoneOk,
    addressOk,
    falsePhonesIgnored,
  },
  falsePhones,
};

process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
if (!emailOk || !phoneOk || !addressOk || !falsePhonesIgnored) {
  process.exitCode = 1;
}
