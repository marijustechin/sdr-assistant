import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import countries from 'i18n-iso-countries';

import type { Prisma } from '../../generated/prisma/client.js';
import { ResearchStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ContactDiscoveryAutomationService,
  STAGE05_PENDING_STAGE,
} from '../contact-discovery/contact-discovery.automation.js';
import { CreateResearchDto } from './dto/create-research.dto.js';
import { resolveFileName, timestampForFileName, writeJsonFile } from './lib.js';
import {
  processResearchEvents,
  ResearchTerminalError,
} from './stages/01-llm-research/research.events.js';
import { executeResearch } from './stages/01-llm-research/research.execute.js';
import { buildResearchPrompt } from './stages/01-llm-research/research.prompt.js';
import { buildResearchRequest } from './stages/01-llm-research/research.request.js';
import { buildResearchResult } from './stages/01-llm-research/research.result.js';

/**
 * Columns returned by the research read endpoints.
 *
 * `rawResponse` stays private to PostgreSQL. `executionToken` and
 * `executionLeaseUntil` are internal coordination fields and are never exposed.
 */
const PUBLIC_RESEARCH_SELECT = {
  id: true,
  productId: true,
  country: true,
  commercialContext: true,
  status: true,
  stage: true,
  result: true,
  error: true,
  lastHeartbeatAt: true,
  openaiResponseId: true,
  searchCount: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ResearchSelect;

function truncate(value: string, max = 1_000): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function toSafeErrorMessage(error: unknown): string {
  if (error instanceof ResearchTerminalError) {
    return truncate(error.message);
  }

  if (error instanceof Error) {
    return truncate(error.message);
  }

  return 'Research failed with an unknown error.';
}

function asJson(value: unknown): Prisma.InputJsonValue {
  // The provider response is already parsed JSON; this only bridges Prisma's
  // input type without changing the data.
  return value as unknown as Prisma.InputJsonValue;
}

@Injectable()
export class ResearchService implements OnModuleInit {
  private readonly logger = new Logger(ResearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contactDiscoveryAutomation: ContactDiscoveryAutomationService,
  ) {}

  /**
   * A run started by a previous API process cannot be adopted by this one: its
   * stream lived in that process. Mark it INTERRUPTED for local tracking, but do
   * not claim that OpenAI stopped the provider-side response.
   */
  async onModuleInit(): Promise<void> {
    try {
      const { count } = await this.prisma.research.updateMany({
        where: { status: { in: [ResearchStatus.QUEUED, ResearchStatus.RUNNING] } },
        data: {
          status: ResearchStatus.INTERRUPTED,
          error:
            'The local API process restarted before the result was captured. The provider-side research may still be running.',
          lastHeartbeatAt: new Date(),
        },
      });

      if (count > 0) {
        this.logger.warn(
          `Marked ${count} locally active research run(s) INTERRUPTED after an API restart`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Research restart recovery failed: ${toSafeErrorMessage(error)}`,
      );
    }
  }

  async start(dto: CreateResearchDto) {
    const countryCode = countries.getAlpha2Code(dto.country, 'en');

    if (!countryCode) {
      throw new BadRequestException(`Unknown country: ${dto.country}`);
    }

    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const timestamp = timestampForFileName();
    const researchPrompt = buildResearchPrompt(dto);
    const researchRequest = buildResearchRequest(researchPrompt, countryCode);

    // Keep the existing request dump. A failure here happens before the row is
    // created and before any paid provider request is sent.
    await writeJsonFile(
      resolveFileName(`01-research-request-${timestamp}`),
      researchRequest,
    );

    const research = await this.prisma.research.create({
      data: {
        productId: dto.productId,
        country: dto.country,
        commercialContext: dto.commercialContext,
        status: ResearchStatus.QUEUED,
      },
      select: { id: true, status: true },
    });

    void this.runResearch(research.id, researchRequest, timestamp).catch(
      (error: unknown) => {
        this.logger.error(
          error instanceof Error
            ? (error.stack ?? error.message)
            : String(error),
        );
      },
    );

    return { jobId: research.id, status: research.status };
  }

  async getById(jobId: string) {
    const research = await this.prisma.research.findUnique({
      where: { id: jobId },
      select: PUBLIC_RESEARCH_SELECT,
    });

    if (!research) {
      throw new NotFoundException('Job not found');
    }

    return research;
  }

  getAll() {
    return this.prisma.research.findMany({
      select: PUBLIC_RESEARCH_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  private async updateProgress(
    jobId: string,
    data: Prisma.ResearchUpdateInput,
  ): Promise<void> {
    try {
      await this.prisma.research.update({ where: { id: jobId }, data });
    } catch (error) {
      // Progress persistence is useful but must not abort an already paid run.
      this.logger.warn(
        `Could not persist research progress for ${jobId}: ${toSafeErrorMessage(error)}`,
      );
    }
  }

  private async runResearch(
    jobId: string,
    request: ReturnType<typeof buildResearchRequest>,
    timestamp: string,
  ): Promise<void> {
    let searchCount = 0;
    let lastHeartbeatWrite = 0;
    const startedAt = new Date();

    const heartbeat = async (): Promise<void> => {
      const now = Date.now();

      if (now - lastHeartbeatWrite < 15_000) {
        return;
      }

      lastHeartbeatWrite = now;
      await this.updateProgress(jobId, { lastHeartbeatAt: new Date(now) });
    };

    try {
      await this.prisma.research.update({
        where: { id: jobId },
        data: {
          status: ResearchStatus.RUNNING,
          lastHeartbeatAt: new Date(),
        },
      });

      const response = await executeResearch(request);

      const processed = await processResearchEvents(response, {
        onResponseCreated: async (id) => {
          await this.updateProgress(jobId, {
            openaiResponseId: id,
            lastHeartbeatAt: new Date(),
          });

          try {
            await writeJsonFile(
              resolveFileName(`02-research-id-${timestamp}`),
              { responseId: id },
            );
          } catch (error) {
            this.logger.warn(
              `Could not write the research id temp file: ${toSafeErrorMessage(error)}`,
            );
          }
        },
        onSearchCount: async (count) => {
          searchCount = count;
          lastHeartbeatWrite = Date.now();
          await this.updateProgress(jobId, {
            searchCount: count,
            lastHeartbeatAt: new Date(),
          });
        },
        onHeartbeat: heartbeat,
      });

      searchCount = processed.searchCount;
      const finishedAt = new Date();
      const result = buildResearchResult({
        response: processed.response,
        eventSearchCount: processed.searchCount,
        startedAt,
        finishedAt,
      });

      await this.prisma.research.update({
        where: { id: jobId },
        data: {
          status: ResearchStatus.COMPLETED,
          result: asJson(result),
          rawResponse: asJson(processed.response),
          searchCount: result.stats.searchCount,
          error: null,
          lastHeartbeatAt: finishedAt,
          // The marker is written atomically with the result. It is the durable
          // obligation the Contact Discovery V3 automation clears only after the
          // discovery run row exists.
          stage: STAGE05_PENDING_STAGE,
        },
      });

      try {
        await this.contactDiscoveryAutomation.afterResearchCompleted(jobId);
      } catch (error) {
        this.logger.warn(
          `Automatic contact discovery was not started: ${toSafeErrorMessage(error)}`,
        );
      }

      try {
        await writeJsonFile(
          resolveFileName(`03-research-response-${timestamp}`),
          processed,
        );
      } catch (error) {
        this.logger.warn(
          `Could not write the research response temp file: ${toSafeErrorMessage(error)}`,
        );
      }

      console.log('Research completed');
    } catch (error) {
      const message = toSafeErrorMessage(error);

      try {
        await this.prisma.research.updateMany({
          where: {
            id: jobId,
            status: { not: ResearchStatus.COMPLETED },
          },
          data: {
            status: ResearchStatus.FAILED,
            error: message,
            searchCount,
            lastHeartbeatAt: new Date(),
          },
        });
      } catch (persistError) {
        this.logger.error(
          `Could not persist research failure: ${toSafeErrorMessage(persistError)}`,
        );
      }

      this.logger.error(`Research ${jobId} failed: ${message}`);
      throw error;
    }
  }
}
