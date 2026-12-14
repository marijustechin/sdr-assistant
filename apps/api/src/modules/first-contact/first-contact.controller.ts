import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';

import { StartFirstContactDto } from './dto/start-first-contact.dto.js';
import { FirstContactRecipientCheckService } from './first-contact.recipient-check.service.js';
import { FirstContactService } from './first-contact.service.js';

/**
 * First-contact execution surface for one research.
 *
 * These endpoints delegate entirely to the accepted execution core. Starting a
 * run only persists state; the disabled scheduler is the only component that
 * would process it, and the default policy gate denies both launch and send, so
 * this controller cannot initiate real commercial communication.
 */
@Controller('research/:jobId/first-contact')
export class FirstContactController {
  constructor(
    private readonly firstContact: FirstContactService,
    private readonly recipientCheck: FirstContactRecipientCheckService,
  ) {}

  @Get()
  getState(@Param('jobId') jobId: string) {
    return this.firstContact.getState(jobId);
  }

  @Post('start')
  @HttpCode(200)
  start(
    @Param('jobId') jobId: string,
    @Body() dto: StartFirstContactDto,
  ) {
    return this.firstContact.start({
      researchId: jobId,
      mode: dto.mode,
      scheduledAt:
        dto.scheduledAt === undefined ? null : new Date(dto.scheduledAt),
      intervalMinutes: dto.intervalMinutes,
      acknowledgeCoverage: dto.acknowledgeCoverage,
    });
  }

  @Get('check-recipients')
  getRecipientCheck(@Param('jobId') jobId: string) {
    return this.recipientCheck.get(jobId);
  }

  @Post('check-recipients')
  @HttpCode(202)
  checkRecipients(@Param('jobId') jobId: string) {
    return this.recipientCheck.start(jobId);
  }

  @Post('pause')
  @HttpCode(200)
  pause(@Param('jobId') jobId: string) {
    return this.firstContact.pause(jobId);
  }

  @Post('resume')
  @HttpCode(200)
  resume(@Param('jobId') jobId: string) {
    return this.firstContact.resume(jobId);
  }

  @Post('cancel')
  @HttpCode(200)
  cancel(@Param('jobId') jobId: string) {
    return this.firstContact.cancel(jobId);
  }
}
