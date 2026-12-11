import type { CompanyQualifier } from '../lead-qualification.engine.js';
import type { QualificationStore } from '../lead-qualification.repository.js';
import {
  CONTACT_ADJUDICATION_PROMPT_VERSION,
  LEAD_QUALIFICATION_V2_1_POLICY_VERSION,
  LEAD_QUALIFICATION_V2_1_VERSION,
} from '../lead-qualification.constants.js';
import {
  LeadQualificationService,
  type StartOptions,
} from '../lead-qualification.service.js';
import type { RunView } from '../lead-qualification.service.js';

export type ContactDiscoveryRuntimeVersions = {
  qualificationVersion: string;
  policyVersion: string;
  promptVersion: string | null;
};

const DEFAULT_VERSIONS: ContactDiscoveryRuntimeVersions = {
  qualificationVersion: LEAD_QUALIFICATION_V2_1_VERSION,
  policyVersion: LEAD_QUALIFICATION_V2_1_POLICY_VERSION,
  promptVersion: CONTACT_ADJUDICATION_PROMPT_VERSION,
};

/**
 * Independently callable Stage 05 runtime.
 *
 * It reuses the existing run/result persistence, lease, recovery, progress and
 * publication machinery without changing the schema. The qualifier is injected
 * so the HTTP start path and the automatic launch share one implementation.
 */
export class ContactDiscoveryRuntime {
  private readonly service: LeadQualificationService;
  private readonly versions: ContactDiscoveryRuntimeVersions;

  constructor(
    store: QualificationStore,
    qualifier: CompanyQualifier,
    versions: ContactDiscoveryRuntimeVersions = DEFAULT_VERSIONS,
  ) {
    this.service = new LeadQualificationService(store, qualifier);
    this.versions = versions;
  }

  start(researchId: string, options: StartOptions = {}): Promise<RunView> {
    return this.service.start(researchId, {
      ...options,
      autoStart: options.autoStart ?? false,
      qualificationVersion: this.versions.qualificationVersion,
      policyVersion: this.versions.policyVersion,
      promptVersion: this.versions.promptVersion,
    });
  }

  execute(runId: string): Promise<RunView> {
    return this.service.execute(runId);
  }

  resume(runId: string): Promise<RunView> {
    return this.service.resume(runId);
  }

  getRun(runId: string): Promise<RunView> {
    return this.service.getRun(runId);
  }

  getLatest(researchId: string): Promise<RunView> {
    return this.service.getLatest(researchId);
  }

  listResults(
    runId: string,
    options?: Parameters<LeadQualificationService['listResults']>[1],
  ): ReturnType<LeadQualificationService['listResults']> {
    return this.service.listResults(runId, options);
  }

  getResult(
    runId: string,
    resultId: string,
  ): ReturnType<LeadQualificationService['getResult']> {
    return this.service.getResult(runId, resultId);
  }
}
