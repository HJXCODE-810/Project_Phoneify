const { invalidate } = require('./cache');

// Transactional writes must invalidate after the caller commits. Query and
// document middleware run before the transaction has committed.
function invalidateCacheOnWrite(schema, key) {
  async function afterWrite() {
    const session = this.getOptions?.().session || this.$session?.();
    if (session?.inTransaction()) return;
    await invalidate(key);
  }

  for (const operation of [
    'save', 'updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete',
    'findOneAndReplace', 'replaceOne', 'deleteOne', 'deleteMany', 'insertMany', 'bulkWrite',
  ]) {
    schema.post(operation, afterWrite);
  }
}

module.exports = { invalidateCacheOnWrite };
