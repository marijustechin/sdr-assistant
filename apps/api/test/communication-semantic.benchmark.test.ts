import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  classifySemanticMessages,
  type SemanticChat,
} from '../src/modules/communication-history/communication-history.semantic.classifier.js';
import { FakeSemanticChat } from './communication-semantic.test-helpers.js';

type BenchmarkCase = {
  readonly caseRef: string;
  readonly expected: string;
  readonly messages: readonly {
    readonly messageRef: string;
    readonly subject: string;
    readonly body: string;
  }[];
};

type Benchmark = {
  readonly currentProduct: {
    readonly name: string;
    readonly description: string;
    readonly market: string;
  };
  readonly currentOffer: { readonly subject: string; readonly body: string };
  readonly cases: readonly BenchmarkCase[];
};

const benchmark = JSON.parse(
  readFileSync(
    new URL('./fixtures/communication-semantic-benchmark.json', import.meta.url),
    'utf8',
  ),
) as Benchmark;

function messageExpected(benchmarkCase: BenchmarkCase, index: number): string {
  if (benchmarkCase.caseRef === 'B17' && index === 0) return 'UNCERTAIN';
  if (benchmarkCase.caseRef === 'B18' && index === 0) return 'UNCERTAIN';
  return benchmarkCase.expected;
}

function responseFor(benchmarkCase: BenchmarkCase): object {
  return {
    messageAssessments: benchmarkCase.messages.map((message, index) => {
      const classification = messageExpected(benchmarkCase, index);
      return {
        messageRef: message.messageRef,
        classification,
        evidenceQuote:
          classification === 'UNCERTAIN'
            ? null
            : message.body.slice(0, 80),
        reason: 'Synthetic benchmark fixture.',
      };
    }),
  };
}

function inputFor(
  benchmarkCase: BenchmarkCase,
  historyComplete = true,
) {
  return {
    currentProduct: benchmark.currentProduct,
    currentOffer: benchmark.currentOffer,
    messages: benchmarkCase.messages.map((message) => ({
      messageId: message.messageRef,
      subject: message.subject,
      body: message.body,
    })),
    knownIdentities: [],
    historyComplete,
  };
}

describe('semantic discrimination benchmark regression', () => {
  it('reproduces the accepted 20-case benchmark through the production classifier', async () => {
    expect(benchmark.cases).toHaveLength(20);
    const expectedCounts = new Map<string, number>();

    for (const benchmarkCase of benchmark.cases) {
      const chat = new FakeSemanticChat(() => responseFor(benchmarkCase));
      const result = await classifySemanticMessages(chat.chat, inputFor(benchmarkCase));

      expect(result.decision, benchmarkCase.caseRef).toBe(
        benchmarkCase.expected,
      );
      expect(result.evidence).toHaveLength(benchmarkCase.messages.length);
      for (const [index, message] of benchmarkCase.messages.entries()) {
        expect(result.evidence[index]?.classification).toBe(
          messageExpected(benchmarkCase, index),
        );
      }
      expectedCounts.set(
        result.decision,
        (expectedCounts.get(result.decision) ?? 0) + 1,
      );
    }

    expect(Object.fromEntries(expectedCounts)).toEqual({
      SAME_SUBJECT: 5,
      SIMILAR_SUBJECT: 5,
      DIFFERENT_SUBJECT: 5,
      UNCERTAIN: 5,
    });
  });

  it('rejects DIFFERENT when history completeness is not established', async () => {
    const benchmarkCase = benchmark.cases.find(
      (candidate) => candidate.caseRef === 'B03',
    ) as BenchmarkCase;
    const chat = new FakeSemanticChat(() => responseFor(benchmarkCase));
    const result = await classifySemanticMessages(
      chat.chat,
      inputFor(benchmarkCase, false),
    );

    expect(result.decision).toBe('INVALID');
    expect(result.diagnostics[0]?.code).toBe('HISTORY_INCOMPLETE');
  });

  it('rejects missing refs, subject-only evidence, null non-UNCERTAIN evidence and extra fields', async () => {
    const benchmarkCase = benchmark.cases[0] as BenchmarkCase;
    const base = responseFor(benchmarkCase) as {
      messageAssessments: Record<string, unknown>[];
    };

    const cases: object[] = [
      { messageAssessments: [] },
      {
        messageAssessments: base.messageAssessments.map((item, index) =>
          index === 0 ? { ...item, messageRef: 'M99' } : item,
        ),
      },
      {
        messageAssessments: base.messageAssessments.map((item, index) =>
          index === 0
            ? { ...item, evidenceQuote: benchmarkCase.messages[0]?.subject }
            : item,
        ),
      },
      {
        messageAssessments: base.messageAssessments.map((item, index) =>
          index === 0 ? { ...item, evidenceQuote: null } : item,
        ),
      },
      {
        messageAssessments: base.messageAssessments.map((item, index) =>
          index === 0 ? { ...item, confidence: 0.9 } : item,
        ),
      },
    ];

    for (const content of cases) {
      const chat: SemanticChat = async () =>
        ({
          choices: [{ message: { content: JSON.stringify(content) } }],
        }) as never;
      const result = await classifySemanticMessages(chat, inputFor(benchmarkCase));
      expect(result.decision).toBe('INVALID');
    }
  });
});
