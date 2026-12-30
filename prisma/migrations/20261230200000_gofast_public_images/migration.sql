-- CreateEnum
CREATE TYPE "GofastPublicImageKind" AS ENUM ('race_header', 'public_header');

-- CreateTable
CREATE TABLE "gofast_public_images" (
    "id" TEXT NOT NULL,
    "kind" "GofastPublicImageKind" NOT NULL,
    "url" TEXT NOT NULL,
    "blobPathname" TEXT,
    "contentType" TEXT,
    "sizeBytes" INTEGER,
    "uploadedByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gofast_public_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gofast_public_images_url_key" ON "gofast_public_images"("url");

-- CreateIndex
CREATE INDEX "gofast_public_images_kind_idx" ON "gofast_public_images"("kind");

-- CreateIndex
CREATE INDEX "gofast_public_images_url_idx" ON "gofast_public_images"("url");