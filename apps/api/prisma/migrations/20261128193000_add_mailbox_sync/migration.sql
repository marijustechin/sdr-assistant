-- SDR-011.2: mailbox synchronization and communication history. Additive only:
-- six enums, three new tables, their indexes and foreign keys. No existing
-- column, row or table is altered. This migration is not applied by the
-- implementation proof and requires separate human authorization to deploy.

-- CreateEnum
CREATE TYPE "MailboxSyncStatus" AS ENUM ('IDLE', 'RUNNING', 'FAILED');
CREATE TYPE "MailboxFolderRole" AS ENUM ('INBOX', 'SENT');
CREATE TYPE "CommunicationMessageSource" AS ENUM ('IMAP', 'SMTP_SEND');
CREATE TYPE "CommunicationMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');
CREATE TYPE "CommunicationMessageBodyStatus" AS ENUM ('PARSED', 'TRUNCATED', 'UNAVAILABLE', 'SKIPPED');
CREATE TYPE "CommunicationMessageBodyFormat" AS ENUM ('TEXT_PLAIN', 'TEXT_HTML', 'NONE');

-- CreateTable
CREATE TABLE "mailbox_sync_accounts" (
    "id" TEXT NOT NULL,
    "emailAccountId" TEXT NOT NULL,
    "imapFingerprint" TEXT NOT NULL,
    "status" "MailboxSyncStatus" NOT NULL DEFAULT 'IDLE',
    "inboxFolderPath" TEXT,
    "sentFolderPath" TEXT,
    "inboxFolderFound" BOOLEAN NOT NULL DEFAULT false,
    "sentFolderFound" BOOLEAN NOT NULL DEFAULT false,
    "lastAttemptAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3),
    "failureCode" TEXT,
    "lastRunImported" INTEGER NOT NULL DEFAULT 0,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_sync_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailbox_sync_folders" (
    "id" TEXT NOT NULL,
    "emailAccountId" TEXT NOT NULL,
    "role" "MailboxFolderRole" NOT NULL,
    "path" TEXT NOT NULL,
    "uidValidity" BIGINT,
    "lastUid" BIGINT NOT NULL DEFAULT 0,
    "uidNext" BIGINT,
    "initialSyncCompleted" BOOLEAN NOT NULL DEFAULT false,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "lastErrorCode" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailbox_sync_folders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "communication_messages" (
    "id" TEXT NOT NULL,
    "emailAccountId" TEXT NOT NULL,
    "source" "CommunicationMessageSource" NOT NULL,
    "direction" "CommunicationMessageDirection" NOT NULL,
    "identityKey" TEXT NOT NULL,
    "rfcMessageId" TEXT,
    "threadKey" TEXT NOT NULL,
    "inReplyTo" TEXT,
    "references" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT NOT NULL,
    "fromName" TEXT,
    "fromAddress" TEXT NOT NULL,
    "to" JSONB NOT NULL DEFAULT '[]',
    "cc" JSONB NOT NULL DEFAULT '[]',
    "replyTo" JSONB NOT NULL DEFAULT '[]',
    "sentAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "folderRole" "MailboxFolderRole",
    "folderPath" TEXT,
    "uidValidity" BIGINT,
    "uid" BIGINT,
    "sizeBytes" INTEGER,
    "hasAttachments" BOOLEAN NOT NULL DEFAULT false,
    "attachmentCount" INTEGER NOT NULL DEFAULT 0,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "bodyStatus" "CommunicationMessageBodyStatus" NOT NULL DEFAULT 'UNAVAILABLE',
    "bodyFormat" "CommunicationMessageBodyFormat" NOT NULL DEFAULT 'NONE',
    "bodyCiphertext" BYTEA,
    "bodyChars" INTEGER,
    "bodyTruncated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "communication_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mailbox_sync_accounts_emailAccountId_key"
    ON "mailbox_sync_accounts"("emailAccountId");
CREATE UNIQUE INDEX "mailbox_sync_folders_emailAccountId_role_key"
    ON "mailbox_sync_folders"("emailAccountId", "role");
CREATE INDEX "mailbox_sync_folders_emailAccountId_initialSyncCompleted_idx"
    ON "mailbox_sync_folders"("emailAccountId", "initialSyncCompleted");
CREATE UNIQUE INDEX "communication_messages_emailAccountId_identityKey_key"
    ON "communication_messages"("emailAccountId", "identityKey");
CREATE INDEX "communication_messages_emailAccountId_receivedAt_idx"
    ON "communication_messages"("emailAccountId", "receivedAt");
CREATE INDEX "communication_messages_emailAccountId_direction_receivedAt_idx"
    ON "communication_messages"("emailAccountId", "direction", "receivedAt");
CREATE INDEX "communication_messages_threadKey_idx"
    ON "communication_messages"("threadKey");
CREATE INDEX "communication_messages_rfcMessageId_idx"
    ON "communication_messages"("rfcMessageId");

-- AddForeignKey
ALTER TABLE "mailbox_sync_accounts"
    ADD CONSTRAINT "mailbox_sync_accounts_emailAccountId_fkey"
    FOREIGN KEY ("emailAccountId") REFERENCES "email_accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mailbox_sync_folders"
    ADD CONSTRAINT "mailbox_sync_folders_emailAccountId_fkey"
    FOREIGN KEY ("emailAccountId") REFERENCES "email_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "communication_messages"
    ADD CONSTRAINT "communication_messages_emailAccountId_fkey"
    FOREIGN KEY ("emailAccountId") REFERENCES "email_accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
