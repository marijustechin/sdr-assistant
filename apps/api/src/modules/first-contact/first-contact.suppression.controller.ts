import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';

import { CreateSuppressionDto } from './dto/create-suppression.dto.js';
import { FirstContactService } from './first-contact.service.js';

/**
 * Global do-not-contact list. It is independent of a research and of a mailbox;
 * entries survive research deletion. Only the owner can remove an entry — the
 * semantic classifier cannot.
 */
@Controller('communication-suppressions')
export class FirstContactSuppressionController {
  constructor(private readonly firstContact: FirstContactService) {}

  @Get()
  list() {
    return this.firstContact.listSuppressions();
  }

  @Post()
  @HttpCode(201)
  add(@Body() dto: CreateSuppressionDto) {
    return this.firstContact.addSuppression({
      scope: dto.scope,
      value: dto.value,
      note: dto.note,
    });
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string) {
    await this.firstContact.removeSuppression(id);

    return { removed: true };
  }
}
