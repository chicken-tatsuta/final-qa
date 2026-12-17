CREATE TABLE "Question" (
  "id" SERIAL PRIMARY KEY,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "author" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Answer" (
  "id" SERIAL PRIMARY KEY,
  "author" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "questionId" INTEGER NOT NULL,
  CONSTRAINT "Answer_questionId_fkey" FOREIGN KEY ("questionId")
    REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
