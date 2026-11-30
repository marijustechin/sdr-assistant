import { PrismaService } from '../modules/prisma/prisma.service.js';
import {
  loadFirstContactDemoConfig,
} from '../modules/first-contact/first-contact.demo.js';
import {
  selectRecipients,
  type PublishedCompanyRow,
} from '../modules/research-communication/research-recipient-selection.js';

const PRODUCT_ID = 'demo-product-sdr0128';
const RESEARCH_ID = 'demo-first-contact-sdr0128';
const RUN_ID = 'demo-run-sdr0128';
const RUN_START_KEY = 'demo-seed-sdr0128-v1';
const DEMO_PUBLISHED_AT = new Date('2026-11-30T00:00:00.000Z');

function emailEvidence(value: string, sourceUrl: string) {
  return {
    value,
    role: null,
    sourceUrl,
    discoveredBy: 'demo-seed',
  };
}

async function main(): Promise<void> {
  const demo = loadFirstContactDemoConfig();

  if (demo === null) {
    throw new Error(
      'FIRST_CONTACT_DEMO_RESEARCH_ID and FIRST_CONTACT_DEMO_RECIPIENTS must be set.',
    );
  }

  if (demo.recipients.length !== 3) {
    throw new Error(
      'The demonstration allowlist must contain exactly three owner-controlled addresses.',
    );
  }

  if (demo.researchId !== RESEARCH_ID) {
    throw new Error(
      `FIRST_CONTACT_DEMO_RESEARCH_ID must be ${RESEARCH_ID} for this prepared demonstration.`,
    );
  }

  const prisma = new PrismaService();
  await prisma.$connect();

  try {
    const account = await prisma.emailAccount.findFirst({
      where: { enabled: true, smtpVerificationStatus: 'VERIFIED' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, emailAddress: true, name: true },
    });

    if (account === null) {
      throw new Error('No enabled SMTP-verified email account is available.');
    }

    const existingExecution =
      await prisma.researchFirstContactExecution.findUnique({
        where: { researchId: RESEARCH_ID },
        select: { id: true },
      });

    if (existingExecution !== null) {
      throw new Error(
        'A prior demonstration execution exists. Cancel/reset it before re-seeding recipients.',
      );
    }

    const companies = [
      {
        index: 0,
        key: 'demo-alpha',
        domain: 'demo-alpha.test',
        name: 'Alpha Demonstration Company',
        legalName: 'UAB Alpha Demonstration',
        email: demo.recipients[0]!,
      },
      {
        index: 1,
        key: 'demo-beta',
        domain: 'demo-beta.test',
        name: 'Beta Demonstration Company',
        legalName: 'UAB Beta Demonstration',
        email: demo.recipients[1]!,
      },
      {
        index: 2,
        key: 'demo-gamma',
        domain: 'demo-gamma.test',
        name: 'Gamma Demonstration Company',
        legalName: 'UAB Gamma Demonstration',
        email: demo.recipients[2]!,
      },
    ];

    const resultCompanies = companies.map((company) => ({
      domain: company.domain,
      company: {
        legalName: company.legalName,
        code: null,
        vat: null,
        address: 'Demonstration address, Vilnius',
        city: 'Vilnius',
        country: 'Lithuania',
        emails: [
          {
            value: company.email,
            label: 'demonstration recipient',
            sourceUrl: `https://${company.domain}/contact`,
          },
        ],
      },
    }));

    await prisma.product.upsert({
      where: { id: PRODUCT_ID },
      create: {
        id: PRODUCT_ID,
        name: 'Thermo Abachi Cladding — DEMONSTRATION',
        description:
          'Synthetic demonstration product. Not a commercial research result.',
        possibleSearchTerms: ['thermo abachi cladding demonstration'],
      },
      update: {
        name: 'Thermo Abachi Cladding — DEMONSTRATION',
        description:
          'Synthetic demonstration product. Not a commercial research result.',
      },
    });

    await prisma.research.upsert({
      where: { id: RESEARCH_ID },
      create: {
        id: RESEARCH_ID,
        productId: PRODUCT_ID,
        country: 'Lithuania',
        status: 'COMPLETED',
        stage: 'DEMONSTRATION',
        result: { companies: resultCompanies },
        error: null,
      },
      update: {
        productId: PRODUCT_ID,
        country: 'Lithuania',
        status: 'COMPLETED',
        stage: 'DEMONSTRATION',
        result: { companies: resultCompanies },
        error: null,
      },
    });

    await prisma.leadQualificationRun.upsert({
      where: {
        researchId_startKey: {
          researchId: RESEARCH_ID,
          startKey: RUN_START_KEY,
        },
      },
      create: {
        id: RUN_ID,
        researchId: RESEARCH_ID,
        status: 'COMPLETED',
        trigger: 'MANUAL',
        targetCountry: 'Lithuania',
        qualificationVersion: 'demo-v1',
        policyVersion: 'demo-v1',
        promptVersion: null,
        inputFingerprint: 'demo-synthetic-sdr0128',
        sourceResultSchemaVersion: 1,
        companyCount: 3,
        processedCount: 3,
        acceptedCount: 3,
        excludedCount: 0,
        technicalFailureCount: 0,
        usage: {},
        startedAt: DEMO_PUBLISHED_AT,
        completedAt: DEMO_PUBLISHED_AT,
        publishedAt: DEMO_PUBLISHED_AT,
        startKey: RUN_START_KEY,
      },
      update: {
        status: 'COMPLETED',
        targetCountry: 'Lithuania',
        companyCount: 3,
        processedCount: 3,
        acceptedCount: 3,
        excludedCount: 0,
        technicalFailureCount: 0,
        completedAt: DEMO_PUBLISHED_AT,
        publishedAt: DEMO_PUBLISHED_AT,
      },
    });

    for (const company of companies) {
      const sourceUrl = `https://${company.domain}/contact`;
      const addresses = [emailEvidence(company.email, sourceUrl)];
      const resultId = `demo-result-${company.key}`;

      await prisma.leadQualificationResult.upsert({
        where: {
          runId_sourceCompanyIndex: {
            runId: RUN_ID,
            sourceCompanyIndex: company.index,
          },
        },
        create: {
          id: resultId,
          runId: RUN_ID,
          sourceCompanyIndex: company.index,
          sourceCompanyKey: company.key,
          domain: company.domain,
          companyName: company.name,
          legalName: company.legalName,
          country: 'Lithuania',
          profileHash: `demo-profile-${company.key}`,
          decision: 'ACCEPTED',
          primaryExclusionReason: null,
          exclusionReasons: [],
          technicalFailure: false,
          checks: {
            email: {
              status: 'PASS',
              detail: 'Synthetic demonstration email evidence.',
              addresses,
            },
          },
          contacts: { emails: addresses },
          evidenceSources: [{ url: sourceUrl, kind: 'DEMONSTRATION' }],
          metadata: {
            contactDiscovery: { emails: [{ ...addresses[0], ownership: 'usable' }] },
          },
        },
        update: {
          domain: company.domain,
          companyName: company.name,
          legalName: company.legalName,
          country: 'Lithuania',
          decision: 'ACCEPTED',
          checks: {
            email: {
              status: 'PASS',
              detail: 'Synthetic demonstration email evidence.',
              addresses,
            },
          },
          contacts: { emails: addresses },
          metadata: {
            contactDiscovery: { emails: [{ ...addresses[0], ownership: 'usable' }] },
          },
        },
      });
    }

    const rows: PublishedCompanyRow[] = companies.map((company) => ({
      id: `demo-result-${company.key}`,
      sourceCompanyIndex: company.index,
      domain: company.domain,
      companyName: company.name,
      metadata: {
        contactDiscovery: {
          emails: [
            {
              ...emailEvidence(
                company.email,
                `https://${company.domain}/contact`,
              ),
              ownership: 'usable',
            },
          ],
        },
      },
    }));

    // The demo uses the same deterministic recipient selection as the queue
    // preparation service, but writes the isolated demo queue directly.
    const prepared = selectRecipients(rows);

    if (prepared.length !== 3) {
      throw new Error(
        `Expected three demonstration recipients, selected ${prepared.length}.`,
      );
    }

    await prisma.researchCommunicationSettings.upsert({
      where: { researchId: RESEARCH_ID },
      create: {
        researchId: RESEARCH_ID,
        emailAccountId: account.id,
        initialEmailSubject:
          '[TEST] SDR controlled demonstration — automatic first contact',
        initialEmailBody: [
          'This is a controlled demonstration of the SDR-Assistant automatic first-contact mechanism.',
          '',
          'It is a test message, not a commercial offer. It was sent automatically to an owner-controlled address on the demonstration allowlist.',
          '',
          'The production commercial sending policy remains disabled.',
        ].join('\n'),
        recipientQueueSourceRunId: RUN_ID,
      },
      update: {
        emailAccountId: account.id,
        initialEmailSubject:
          '[TEST] SDR controlled demonstration — automatic first contact',
        initialEmailBody: [
          'This is a controlled demonstration of the SDR-Assistant automatic first-contact mechanism.',
          '',
          'It is a test message, not a commercial offer. It was sent automatically to an owner-controlled address on the demonstration allowlist.',
          '',
          'The production commercial sending policy remains disabled.',
        ].join('\n'),
        recipientQueueSourceRunId: RUN_ID,
      },
    });

    await prisma.$transaction(async (transaction) => {
      await transaction.researchRecipient.deleteMany({
        where: { researchId: RESEARCH_ID },
      });

      await transaction.researchRecipient.createMany({
        data: prepared.map((recipient) => ({
          researchId: RESEARCH_ID,
          sourceRunId: RUN_ID,
          sourceResultId: recipient.sourceResultId,
          sourceCompanyIndex: recipient.sourceCompanyIndex,
          domain: recipient.domain,
          companyName: recipient.companyName,
          primaryEmail: recipient.primaryEmail,
          alternativeEmails: recipient.alternativeEmails,
          selectionReason: recipient.selectionReason,
          status: 'PREPARED',
        })),
      });
    });

    const [demoExecutionCount, demoSendCount, commercialRecipients] =
      await Promise.all([
        prisma.researchFirstContactExecution.count({
          where: { researchId: RESEARCH_ID },
        }),
        prisma.researchFirstContactSend.count({
          where: { recipient: { researchId: RESEARCH_ID } },
        }),
        prisma.researchRecipient.count({
          where: { researchId: 'cmww8smxb0000z4swhooukamv' },
        }),
      ]);

    if (demoExecutionCount !== 0 || demoSendCount !== 0) {
      throw new Error(
        'The demonstration preparation unexpectedly created an execution or delivery attempt.',
      );
    }

    console.log(`DEMO_SEED_RESEARCH_ID=${RESEARCH_ID}`);
    console.log(`DEMO_SEED_RUN_ID=${RUN_ID}`);
    console.log(`DEMO_SEED_PRODUCT_ID=${PRODUCT_ID}`);
    console.log(`DEMO_SEED_ACCOUNT=${account.emailAddress}`);
    console.log(`DEMO_SEED_RECIPIENTS=${demo.recipients.join(',')}`);
    console.log(`DEMO_SEED_QUEUE_COUNT=${prepared.length}`);
    console.log(`DEMO_SEED_COMMERCIAL_RECIPIENTS=${commercialRecipients}`);
    console.log('DEMO_SEED_EXECUTION=NONE');
    console.log('DEMO_SEED_SENDS=NONE');
    console.log('DEMO_SEED_RESULT=PASS');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  console.error(`DEMO_SEED_RESULT=FAILED ${message}`);
  process.exitCode = 1;
});
