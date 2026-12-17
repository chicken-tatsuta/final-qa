const { PrismaClient } = require('@prisma/client');

// 既存のローカル .env でも起動できるよう、ローカル実行時だけ補う。
const localUrl = !process.env.VERCEL && process.env.DATABASE_URL;
if (localUrl) {
  process.env.POSTGRES_PRISMA_URL ||= localUrl;
  process.env.POSTGRES_URL_NON_POOLING ||= localUrl;
}

const prisma = global.prisma || new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

module.exports = prisma;
