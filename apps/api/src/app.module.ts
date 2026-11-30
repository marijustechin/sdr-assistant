import { Module } from '@nestjs/common'

import { EmailAccountsModule } from './modules/email-accounts/email-accounts.module.js'
import { FirstContactModule } from './modules/first-contact/first-contact.module.js'
import { HealthModule } from './modules/health/health.module.js'
import { LeadQualificationModule } from './modules/lead-qualification/lead-qualification.module.js'
import { MailboxSyncModule } from './modules/mailbox-sync/mailbox-sync.module.js'
import { OutreachEmailModule } from './modules/outreach-email/outreach-email.module.js'
import { PrismaModule } from './modules/prisma/prisma.module.js'
import { ProductsModule } from './modules/products/products.module.js'
import { ResearchCommunicationModule } from './modules/research-communication/research-communication.module.js'
import { ResearchModule } from './modules/research/research.module.js'
import { SettingsModule } from './modules/settings/settings.module.js'

@Module({
  imports: [
    PrismaModule,
    HealthModule,
    ProductsModule,
    EmailAccountsModule,
    ResearchModule,
    ResearchCommunicationModule,
    SettingsModule,
    LeadQualificationModule,
    OutreachEmailModule,
    MailboxSyncModule,
    FirstContactModule,
  ],
})
export class AppModule {}
