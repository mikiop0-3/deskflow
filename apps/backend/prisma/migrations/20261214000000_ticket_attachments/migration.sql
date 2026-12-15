-- The private MinIO object key is derived from the generated attachment UUID.
CREATE TABLE "Attachment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ticketId" UUID NOT NULL,
    "uploadedById" UUID NOT NULL,
    "filename" VARCHAR(160) NOT NULL,
    "contentType" VARCHAR(32) NOT NULL CHECK ("contentType" IN ('image/png', 'image/jpeg')),
    "sizeBytes" INTEGER NOT NULL CHECK ("sizeBytes" BETWEEN 1 AND 5242880),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Attachment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Attachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Attachment_ticketId_createdAt_idx" ON "Attachment"("ticketId", "createdAt");
CREATE INDEX "Attachment_uploadedById_idx" ON "Attachment"("uploadedById");
