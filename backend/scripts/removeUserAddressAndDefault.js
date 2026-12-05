#!/usr/bin/env node
/*
  Migration script: remove signup `address` and common `default*` fields from all User documents.
  Usage: from project root run `node backend/scripts/removeUserAddressAndDefault.js`
  Ensure `MONGODB_URI` env var is set if not using default in config.
*/

const mongoose = require('mongoose');
const { connectDB } = require('../src/config/db');
const User = require('../src/models/User');

async function run() {
  try {
    await connectDB();

    // Build unset object for known fields to remove from user docs.
    // Include common naming variations to be safe.
    const unsetObj = {
      address: '',
      default: '',
      defaultAddress: '',
      default_address: '',
      defaultAddr: '',
      defaultaddr: '',
      addresses: '',
      'address.default': '',
    };

    const dbName = mongoose.connection.db && mongoose.connection.db.databaseName;
    console.log(`Connected to MongoDB, database: ${dbName}, readyState: ${mongoose.connection.readyState}`);

    console.log('Inspecting users collection for address/default fields before update...');
    const coll = mongoose.connection.db.collection('users');

    const preCounts = {
      hasAddress: await coll.countDocuments({ address: { $exists: true } }),
      hasDefaultAddress: await coll.countDocuments({ defaultAddress: { $exists: true } }),
      hasDefault: await coll.countDocuments({ default: { $exists: true } }),
    };

    console.log('Pre-update counts:', preCounts);

    const sampleWithAddress = await coll.findOne({ address: { $exists: true } });
    if (sampleWithAddress) console.log('Sample doc with address (before):', JSON.stringify(sampleWithAddress, null, 2));

    console.log('Checking for nested address.default field to avoid conflict...');
    const addressDefaultCount = await coll.countDocuments({ 'address.default': { $exists: true } });
    if (addressDefaultCount > 0) {
      console.log(`Found ${addressDefaultCount} documents with nested address.default — unsetting nested field first.`);
      const sampleNested = await coll.findOne({ 'address.default': { $exists: true } });
      if (sampleNested) console.log('Sample doc with nested address.default (before):', JSON.stringify(sampleNested, null, 2));
      const unsetNestedResult = await coll.updateMany({ 'address.default': { $exists: true } }, { $unset: { 'address.default': '' } });
      console.log('Unset nested field result:', unsetNestedResult);
    } else {
      console.log('No nested address.default fields found.');
    }

    // Build main unset object (exclude nested path to avoid conflict)
    const mainUnset = { ...unsetObj };
    delete mainUnset['address.default'];

    console.log('Removing signup address and default* fields from users using native collection update...');
    const result = await coll.updateMany({}, { $unset: mainUnset });
    console.log('Native update result:', result);

    const postCounts = {
      hasAddress: await coll.countDocuments({ address: { $exists: true } }),
      hasDefaultAddress: await coll.countDocuments({ defaultAddress: { $exists: true } }),
      hasDefault: await coll.countDocuments({ default: { $exists: true } }),
    };
    console.log('Post-update counts:', postCounts);

    const sampleAfter = await coll.findOne({});
    if (sampleAfter) console.log('Sample user doc (after):', JSON.stringify(sampleAfter, null, 2));

    if ((result.modifiedCount ?? result.matchedCount ?? 0) === 0) {
      console.log('Warning: No documents were modified. This usually means the script connected to a different database than the one you inspected.');
    }

    // Optionally, remove any empty `addresses` arrays or objects left behind
    // (only if present and empty) — keep minimal and safe, so not removing non-empty.

    await mongoose.disconnect();
    console.log('Done. Disconnected from MongoDB.');
  } catch (err) {
    console.error('Migration failed:', err);
    try { await mongoose.disconnect(); } catch (e) {}
    process.exit(1);
  }
}

if (require.main === module) {
  run().then(() => process.exit(0));
}
