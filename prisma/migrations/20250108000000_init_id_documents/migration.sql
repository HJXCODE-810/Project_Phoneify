-- CreateTable
CREATE TABLE "IdDocument" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "idType" TEXT NOT NULL DEFAULT 'aadhar',
    "idNumber" TEXT NOT NULL,
    "storageBucket" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedByAdmin" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),

    CONSTRAINT "IdDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdDocument_userId_idx" ON "IdDocument"("userId");

-- CreateIndex
CREATE INDEX "IdDocument_uploadedAt_idx" ON "IdDocument"("uploadedAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdDocument_storagePath_key" ON "IdDocument"("storagePath");
