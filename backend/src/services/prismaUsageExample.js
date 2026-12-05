/**
 * Example usage of both Prisma connections in the backend
 * 
 * This file demonstrates how to use both:
 * 1. Direct/Session Pooler (prisma) - for regular Prisma ORM operations
 * 2. Transaction Pooler (getTransactionPrisma()) - for serverless/short-lived connections
 */

const { prisma, getTransactionPrisma } = require('./prisma');

/**
 * Example 1: Using Direct/Session Pooler (default) - supports prepared statements
 * Use this for regular Prisma ORM operations
 */
async function exampleDirectConnection() {
  try {
    // Regular Prisma queries work with prepared statements
    const documents = await prisma.idDocument.findMany({
      where: { verifiedByAdmin: false },
      orderBy: { uploadedAt: 'desc' },
    });

    // Template literal queries (prepared statements) work
    const count = await prisma.$queryRaw`
      SELECT COUNT(*)::int as count 
      FROM "IdDocument" 
      WHERE "verifiedByAdmin" = false
    `;

    return { documents, count: count[0].count };
  } catch (error) {
    console.error('Direct connection error:', error);
    throw error;
  }
}

/**
 * Example 2: Using Transaction Pooler - does NOT support prepared statements
 * Use this for serverless functions or when you need connection pooling
 * 
 * IMPORTANT: Must use $queryRawUnsafe() or $executeRawUnsafe() instead of $queryRaw`...`
 */
async function exampleTransactionPooler() {
  try {
    // Get Transaction Pooler client (lazy initialization)
    const transactionPrisma = getTransactionPrisma();

    // Use unsafe methods - no prepared statements
    const result = await transactionPrisma.$queryRawUnsafe(`
      SELECT COUNT(*)::int as count 
      FROM "IdDocument" 
      WHERE "verifiedByAdmin" = false
    `);

    // Or use executeRawUnsafe for write operations
    // await transactionPrisma.$executeRawUnsafe('UPDATE ...');

    return { count: result[0].count };
  } catch (error) {
    if (error.message.includes('TRANSC_URL is not set')) {
      console.warn('Transaction Pooler not configured - using Direct connection instead');
      // Fallback to direct connection
      return await exampleDirectConnection();
    }
    console.error('Transaction Pooler error:', error);
    throw error;
  }
}

/**
 * Example 3: Choosing the right connection based on use case
 */
async function exampleChooseConnection(useCase) {
  switch (useCase) {
    case 'serverless':
    case 'short-lived':
    case 'high-concurrency':
      // Use Transaction Pooler for serverless/short-lived connections
      return await exampleTransactionPooler();
    
    case 'orm':
    case 'prepared-statements':
    case 'default':
    default:
      // Use Direct/Session Pooler for regular Prisma ORM operations
      return await exampleDirectConnection();
  }
}

/**
 * Example 4: Using both connections in the same function
 * (Useful when you need different connection characteristics)
 */
async function exampleBothConnections() {
  // Use Direct connection for complex ORM queries
  const documents = await prisma.idDocument.findMany({
    include: {
      // If you had relations, they would work here
    },
  });

  // Use Transaction Pooler for simple raw queries (if needed)
  if (process.env.TRANSC_URL) {
    try {
      const transactionPrisma = getTransactionPrisma();
      const stats = await transactionPrisma.$queryRawUnsafe(`
        SELECT 
          COUNT(*)::int as total,
          COUNT(CASE WHEN "verifiedByAdmin" = true THEN 1 END)::int as verified
        FROM "IdDocument"
      `);
      
      return { documents, stats: stats[0] };
    } catch (error) {
      console.warn('Transaction Pooler query failed, using Direct connection stats');
    }
  }

  // Fallback: calculate stats from documents
  const stats = {
    total: documents.length,
    verified: documents.filter(d => d.verifiedByAdmin).length,
  };

  return { documents, stats };
}

module.exports = {
  exampleDirectConnection,
  exampleTransactionPooler,
  exampleChooseConnection,
  exampleBothConnections,
};
