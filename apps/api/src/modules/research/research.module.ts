import { Module } from '@nestjs/common';

import { ContactDiscoveryModule } from '../contact-discovery/contact-discovery.module.js';
import { ResearchController } from './research.controller.js';
import { ResearchService } from './research.service.js';

@Module({
  imports: [ContactDiscoveryModule],
  controllers: [ResearchController],
  providers: [ResearchService],
})
export class ResearchModule {}
