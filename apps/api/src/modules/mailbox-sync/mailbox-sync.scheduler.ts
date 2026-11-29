import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';

import { SettingsService } from '../settings/settings.service.js';
import {
  MAILBOX_SYNC_FREQUENCY_KEY,
  MAILBOX_SYNC_TICK_MS,
} from './mailbox-sync.schedule.js';
import { MailboxSyncService } from './mailbox-sync.service.js';

/**
 * Lightweight in-process scheduler.
 *
 * It is deliberately not a cron system: one timer, one frequency setting, all
 * enabled accounts. A tick asks the service which accounts are due, so existing
 * leases, cursors, retry backoffs and per-account isolation all remain the
 * source of truth. The first tick on module initialization performs the
 * restart catch-up; a timer interval only checks whether work is due.
 */
@Injectable()
export class MailboxSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailboxSyncScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly syncService: MailboxSyncService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit(): void {
    void this.tick();

    this.timer = setInterval(() => {
      void this.tick();
    }, MAILBOX_SYNC_TICK_MS);

    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Public for focused tests; the timer and startup path call the same method. */
  async tick(): Promise<void> {
    if (this.ticking) return;

    this.ticking = true;

    try {
      const perDay = await this.settings.getNumber(
        MAILBOX_SYNC_FREQUENCY_KEY,
      );

      await this.syncService.syncDueAccounts(perDay);
    } catch {
      // Never log provider or database details from a background sweep.
      this.logger.warn('Mailbox synchronization sweep failed.');
    } finally {
      this.ticking = false;
    }
  }
}
