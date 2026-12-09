import type { CreateResearchDto } from '../../dto/create-research.dto.js';

export function buildResearchPrompt(dto: CreateResearchDto): string {
  return (
    `
Conduct independent market research using live web search.

Product name: ${dto.name}

Product description: ${dto.description ?? ''}

Target country: ${dto.country}

**Objective**

Discover as many distinct companies as economically reasonable that commercially sell, manufacture, import or distribute the specified product or products belonging to the same commercial category in the target market.

${dto.commercialContext}

Exclude businesses that merely use or install these products without selling them.

A company's commercial offering must target the specified country. Shipping availability alone is not sufficient evidence.

Choose your own search strategy, terminology, languages and research depth.

Prioritize candidate discovery. Retain plausible candidates even when the available evidence is incomplete, so they can be independently verified later.

**Output**

For each candidate, provide:

- Company name
- Website, if available
- Country
- Evidence URLs
- Proposed relevance: EXACT_PRODUCT, PRODUCT_CATEGORY or UNKNOWN

Do not collect email addresses, telephone numbers, prices or registration details.

Do not invent companies, websites or evidence.

Do not impose a fixed target number of companies.

Maximum research duration: 20 minutes.

Maximum research budget: EUR 5, where measurable.

Return the discovered candidates and a brief summary of the research performed.
`.trim() + '\n'
  );
}
