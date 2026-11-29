import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SettingsService } from '../src/modules/settings/settings.service.js';
import { MailboxSyncScheduler } from '../src/modules/mailbox-sync/mailbox-sync.scheduler.js';
import { MAILBOX_SYNC_TICK_MS } from '../src/modules/mailbox-sync/mailbox-sync.schedule.js';
import type { MailboxSyncService } from '../src/modules/mailbox-sync/mailbox-sync.service.js';
import { FakeSettingsService } from './mailbox-sync.test-helpers.js';

function harness(perDay = 2) {
  const syncDueAccounts = vi.fn(async () => []);
  const service = {
    syncDueAccounts,
  } as unknown as MailboxSyncService;
  const settings = new FakeSettingsService(perDay) as unknown as SettingsService;
  const scheduler = new MailboxSyncScheduler(service, settings);

  return { scheduler, syncDueAccounts, settings, service };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('mailbox synchronization scheduler', () => {
  it('runs a startup catch-up tick immediately', async () => {
    vi.useFakeTimers();
    const { scheduler, syncDueAccounts, settings } = harness(2);

    scheduler.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);

    expect(settings.perDay).toBe(2);
    expect(syncDueAccounts).toHaveBeenCalledTimes(1);
    expect(syncDueAccounts).toHaveBeenCalledWith(2);

    scheduler.onModuleDestroy();
  });

  it('reads the current global frequency on every tick', async () => {
    const { scheduler, syncDueAccounts, settings } = harness(1);

    await scheduler.tick();
    expect(syncDueAccounts).toHaveBeenLastCalledWith(1);

    settings.perDay = 2;
    await scheduler.tick();
    expect(syncDueAccounts).toHaveBeenLastCalledWith(2);
  });

  it('does not overlap two sweeps', async () => {
    const { scheduler, syncDueAccounts } = harness(2);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    syncDueAccounts.mockImplementation(async () => {
      await gate;
      return [];
    });

    const first = scheduler.tick();
    const second = scheduler.tick();

    await vi.waitFor(() => {
      expect(syncDueAccounts).toHaveBeenCalledTimes(1);
    });

    release();
    await Promise.all([first, second]);
    expect(syncDueAccounts).toHaveBeenCalledTimes(1);
  });

  it('ticks on the interval and stops on destroy', async () => {
    vi.useFakeTimers();
    const { scheduler, syncDueAccounts } = harness(2);

    scheduler.onModuleInit();
    await vi.advanceTimersByTimeAsync(0);
    expect(syncDueAccounts).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MAILBOX_SYNC_TICK_MS);
    expect(syncDueAccounts).toHaveBeenCalledTimes(2);

    scheduler.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(MAILBOX_SYNC_TICK_MS * 3);
    expect(syncDueAccounts).toHaveBeenCalledTimes(2);
  });

  it('contains a settings or sweep failure inside the tick', async () => {
    const { scheduler, syncDueAccounts, settings } = harness(2);
    settings.getNumber = async () => {
      throw new Error('synthetic settings failure');
    };

    await expect(scheduler.tick()).resolves.toBeUndefined();
    expect(syncDueAccounts).not.toHaveBeenCalled();
  });
});
