# Research Methodology — v0.2

**Status: `HUMAN_APPROVED`**
**Approved: 2026-12-03 (product owner)**
**Supersedes: v0.1 (`PROPOSED`)**
**Validation: approved for experimentation; not empirically validated.**

This document is the product-owner decision record for Research V2. It defines what
counts as a relevant company, how the research result is evaluated, and what may be
implemented before the methodology is experimentally validated. Implementation follows
the experiments, not the other way around.

[PRODUCT.md](../PRODUCT.md) remains the approved product requirements document. Where
this document narrows the initial research scope, that narrowing is explicit in §2.2.
Where implementation contradicts it, the discrepancy is recorded, not silently changed.

## 1. Objective

Automatically discover as many distinct, verifiably relevant companies as is
economically reasonable in a specified target country.

Input:

- product name;
- product description;
- target country.

The initial scope covers companies that commercially sell, manufacture, distribute or
import the specified product, or products belonging to the same commercial category.

## 2. Scope

### 2.1 In scope

- companies that sell the exact product;
- companies that sell products of the same commercial category;
- companies that manufacture the product or the category;
- companies that import or distribute the product or the category.

### 2.2 Out of scope for v1: `POTENTIAL_BUYER`

Companies that use the product or category in their own commercial activity without
evidence of selling it (installers, end users, service providers) are **outside the
initial research scope**, even when they are plausible buyers of the product.

The reason is deliberate: v1 changes the research methodology, not the research
objective. Changing both at once would make the experimental result uninterpretable.
A future scope expansion may introduce research modes:

- `SELLERS` — current scope;
- `BUYERS` — companies using the product in their commercial activity;
- `BOTH`.

Those modes are not implemented in v1.

### 2.3 Target-market criterion (v0.2 addition)

A company qualifies only when its own commercial activity is aimed at the target
country. Acceptable evidence:

- a product listing or catalogue addressed to that market, in that market's commercial
  language;
- a shop, showroom, sales branch or collection point in that country where the relevant
  goods can be ordered or obtained;
- an explicit statement that the seller sells the relevant goods in that country.

A registration address, telephone prefix, VAT number, currency, domain suffix or
shipping/delivery coverage alone does not establish the target market. A foreign
seller whose only connection is delivery coverage is not a confirmed target-market
seller. A local seller's catalogue can qualify without any delivery information.

### 2.4 Category boundary (v0.2 addition)

The commercial category of the product is defined **once per study**, from the product
name and description and from the market's own commercial wording. The definition is
recorded with the run and applied identically by the verifier to every candidate, from
every discovery method.

The category boundary is not re-inferred per candidate, per provider or per
verification call. A synonym may describe the same product; a shared material,
application or customer segment alone does not establish category membership.

### 2.5 Contacts (v0.2 addition)

Discovery experiments do not collect e-mail addresses, telephone numbers, prices,
registration numbers or other company details. Contact discovery is a separate layer
and is outside the scope of methodology validation. Discovery output is limited to
company identity, evidence and proposed relevance.

## 3. Principles

- **Company-first.** The unit of research is a company, not a web page.
- **Recall-first during discovery.** Find candidates broadly, verify afterwards; do not
  discard candidates during collection.
- **Evidence-based verification.** A company is verified against evidence, not against a
  model's confidence.
- **Adaptive search.** Research depth follows observed yield, not a fixed query count.
- **Provider independence.** No discovery provider defines the pipeline; providers are
  interchangeable candidate sources.
- **No mandatory human review in production.** The final research process is fully
  automatic; manual review is limited to methodology validation.
- **Simplicity before architectural complexity.** Infrastructure is introduced only
  after an experiment shows that a simpler approach is insufficient.
- **Experimental validation before implementation.**

## 4. Relevance classification

| Class | Meaning |
| --- | --- |
| `EXACT_PRODUCT` | Verified commercial activity involving the specified product. |
| `PRODUCT_CATEGORY` | Verified commercial activity involving products of the same commercial category. |
| `POTENTIAL_BUYER` | Verified commercial activity indicating use of the product category without evidence of selling it. **Reserved for future scope expansion; not active in v1.** |
| `NOT_RELEVANT` | No relevant commercial activity. |

## 5. Verification status

Verification status is independent of relevance classification:

| Status | Meaning |
| --- | --- |
| `VERIFIED` | The evidence confirms the claimed commercial activity. |
| `REJECTED` | The evidence contradicts the claimed commercial activity. |
| `INSUFFICIENT_EVIDENCE` | The available evidence neither confirms nor contradicts it. |

Insufficient evidence is a verification state, not a relevance class. Only verified
in-scope companies are eligible for downstream SDR processing.

## 6. Baseline

The historical Hungarian study is preserved as the baseline:

- 48 domains in Stage 04;
- 40 named company profiles;
- 13 domains with target-market evidence under the historical rules;
- 27 domains with e-mail addresses;
- 25 domains with telephone numbers.

The previously reported 38-company result remains unconfirmed until database inspection.
Historical candidates are evaluated with the same verification criteria as new
experimental candidates; the historical pipeline is not treated as ground truth.

## 7. Experimental protocol

Start with **one** product-country pair. Freeze the input, the relevance criteria and
the independent reference sample before running comparative experiments.

| Experiment | Method |
| --- | --- |
| A | Direct LLM research with live web search (one prompt). |
| B | Iterative LLM research targeting previously undiscovered companies. |
| C | Specialized company discovery service, initially Exa Websets. |
| D | Independent discovery channels: business directories, industry associations, registries or Maps. |

Begin with Experiment A. Introduce subsequent methods only to measure or address
limitations observed in earlier experiments.

Initial limits per comparable experiment:

- maximum budget: EUR 5;
- maximum duration: 20 minutes.

These are caps, not targets. Record actual cost and actual duration. A method that finds
comparable results faster and cheaper is the better method even when it stays far below
the caps.

## 8. Common candidate output

- company name;
- website, if available;
- country;
- evidence URLs;
- proposed relevance classification.

Provider metadata (which method found the candidate) is retained separately for
analysis and is excluded from the verification input.

## 9. Verification rules

- All methods use the same verification rubric.
- The verifier independently inspects the evidence sources; it does not trust generated
  quotations or classifications.
- No candidate is rejected solely because of website language, missing keywords or the
  absence of a product-specific landing page.
- Structural rejection and entity resolution must not eliminate legitimate companies
  listed on third-party platforms.
- A stratified sample of verification decisions is audited manually during
  experimentation, including accepted, rejected and insufficient-evidence candidates.
- The verifier does not see which provider found the candidate.

## 10. Metrics

| Metric | What it shows |
| --- | --- |
| Verified unique companies | How many real, relevant companies were found. |
| Precision | What share of candidates is actually relevant. |
| Recall against the reference sample | What share of the independent sample was found. |
| Incremental verified yield | How many additional relevant companies a new round produced. |
| Cost per verified company | Economic efficiency. |
| Provider overlap (Jaccard) | How much sources overlap and how repeatable the result is. |
| Repeatability | Whether the same method returns the same companies. |
| Duration | Research time. |

Capture–recapture may be used for exploratory diagnostics only, with explicit
limitations (unequal detection probability and source dependence). It is never a
stopping criterion.

## 11. Stopping criteria

Stop discovery when:

- the research budget is exhausted; or
- additional diverse search rounds consistently produce insufficient new verified
  companies.

Specific thresholds are derived from experimental results. No fixed company target,
search-query count or estimated market coverage is assumed to represent sufficient
research.

## 12. Implementation constraints

- The new research module remains a stub during experimentation.
- The old implementation is preserved outside the active compilation path.
- The build is restored by isolating only the necessary shared platform clients.
- The unavailable research endpoint returns HTTP 503; it does not simulate a successful
  job.
- The final provider architecture, adaptive controller, database schema and UI are not
  implemented until the methodology has been experimentally validated.

**Implementation note (2026-12-09).** The human owner authorized SDR-015 to integrate the
already executed Experiment A process into persistence, progress and results presentation.
The research prompt, model, web-search configuration, request parameters, stage count and
classification semantics are unchanged. This note records the authorized departure from
the “stub” constraint for that integration only; it does not approve a new methodology, a
new stage or a different provider architecture.

## 13. Deferred decisions

- The `POTENTIAL_BUYER` definition and the `SELLERS` / `BUYERS` / `BOTH` modes.
- Integration of contact discovery into the research result.
- Whether category sellers are a sufficient lead pool for the business.
- Source-specific pricing, licensing and terms-of-service constraints.
- Whether the 38-company historical figure is a distinct stage of the same study.

## 14. Change record

**v0.1 → v0.2 (2026-12-03):**

- added the target-market criterion (§2.3);
- added the once-per-study category boundary (§2.4);
- added the discovery/contact separation (§2.5);
- confirmed `POTENTIAL_BUYER` as out of scope for v1 (§2.2);
- status changed from `PROPOSED` to `HUMAN_APPROVED`.

## 15. Approval

Approved by the product owner on 2026-12-03 for experimental validation. The methodology
is not yet empirically validated; implementation begins only after the experiments in §7
produce evidence that it works.
