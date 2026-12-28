// Route imports need Prisma's service interface, but workflow tests never use a database.
const servicePath = require.resolve('../../src/services/prisma');
const unexpectedQuery = async () => { throw new Error('Unexpected Prisma query in workflow test'); };
const prisma = { idDocument: { findFirst: unexpectedQuery } };

require.cache[servicePath] = {
  id: servicePath,
  filename: servicePath,
  loaded: true,
  exports: { prisma, executeWithFallback: (query) => query(prisma) },
};

module.exports = { prisma };
