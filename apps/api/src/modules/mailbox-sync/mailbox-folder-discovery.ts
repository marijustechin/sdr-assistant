import type {
  MailboxFolderDescriptor,
  MailboxFolderDiscovery,
} from './mailbox-sync.types.js';

/**
 * Selects only the two folders this stage imports. INBOX is identified by its
 * mandatory path or the non-standard `\Inbox` flag; Sent only by the RFC 6154
 * `\Sent` special-use flag that ImapFlow resolves (including its localized-name
 * fallback). If several Sent folders exist, the lexicographically first path is
 * deterministic.
 */
export function discoverMailboxFolders(
  folders: readonly MailboxFolderDescriptor[],
): MailboxFolderDiscovery {
  const selectable = folders.filter((folder) => folder.selectable);

  const inbox =
    selectable.find(
      (folder) =>
        folder.path.toUpperCase() === 'INBOX' || folder.specialUse === '\\Inbox',
    ) ?? null;

  const sent =
    selectable
      .filter((folder) => folder.specialUse === '\\Sent')
      .sort((left, right) => left.path.localeCompare(right.path))[0] ?? null;

  return { inbox, sent };
}
