const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const getSeedFunction = () => {
  try {
    return require('../dist/digital/smash-seed').seedSmashClient;
  } catch {
    return require('../src/digital/smash-seed').seedSmashClient;
  }
};

const seedSmashClient = getSeedFunction();

seedSmashClient(prisma)
  .catch((e) => {
    console.error('❌ Error provisionando Smash:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
