const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { CACHE_KEYS, invalidate } = require('./cache');

// Stable IDs let a retry complete a partial batch without duplicating or
// reactivating an existing unit. The request key is scoped to the admin.
async function createRestockBatch(Phone, { adminId, requestKey, records, fingerprint }) {
  const ids = records.map((_, index) => new mongoose.Types.ObjectId(
    crypto.createHash('sha256').update(`${adminId}:${requestKey}:${index}`).digest('hex').slice(0, 24)
  ));
  const existing = await Phone.find({ _id: { $in: ids } });
  if (existing.some((phone) => phone.stockRequestHash !== fingerprint)) {
    const error = new Error('This stock request was already used with different details. Start a new batch.');
    error.statusCode = 409;
    throw error;
  }
  try {
    await Phone.bulkWrite(records.map((record, index) => ({ updateOne: {
      filter: { _id: ids[index] },
      update: { $setOnInsert: { ...record, stockRequestHash: fingerprint } },
      upsert: true,
    } })), { ordered: false });
  } catch (error) {
    // A concurrent retry may win an insert. Any other failure is reported.
    if (error.code !== 11000 || error.writeErrors?.some((entry) => entry.code !== 11000)) throw error;
  } finally {
    // An unordered batch may have written some units even if it failed.
    await invalidate(CACHE_KEYS.phones);
  }
  const phones = await Phone.find({ _id: { $in: ids } });
  if (phones.length !== records.length || phones.some((phone) => phone.stockRequestHash !== fingerprint)) {
    const error = new Error('Stock batch is incomplete or conflicting. Retry the same request.');
    error.statusCode = 409;
    throw error;
  }
  return phones;
}

module.exports = { createRestockBatch };
