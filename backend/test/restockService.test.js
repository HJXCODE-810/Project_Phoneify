const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRestockBatch } = require('../src/services/restockService');

function memoryPhones() {
  const store = new Map();
  return {
    store,
    find: async ({ _id }) => _id.$in.map((id) => store.get(String(id))).filter(Boolean),
    bulkWrite: async (operations) => {
      for (const { updateOne } of operations) {
        const key = String(updateOne.filter._id);
        if (!store.has(key)) store.set(key, { _id: key, ...updateOne.update.$setOnInsert });
      }
    },
  };
}

const input = {
  adminId: 'admin-1', requestKey: '550e8400-e29b-41d4-a716-446655440000', fingerprint: 'batch-a',
  records: [{ model: 'iPhone 17', isAvailable: true }, { model: 'iPhone 17', isAvailable: true }],
};

test('concurrent restock retries create exactly the requested quantity and never reactivate reserved units', async () => {
  const Phone = memoryPhones();
  const [first] = await Promise.all([createRestockBatch(Phone, input), createRestockBatch(Phone, input)]);
  assert.equal(Phone.store.size, 2);
  first[0].isAvailable = false;
  first[1].inventoryRemoved = true;
  first[1].isAvailable = false;
  const retried = await createRestockBatch(Phone, input);
  assert.equal(Phone.store.size, 2);
  assert.equal(retried[0].isAvailable, false);
  assert.equal(retried[1].inventoryRemoved, true);
  assert.equal(retried[1].isAvailable, false);
  await assert.rejects(createRestockBatch(Phone, { ...input, fingerprint: 'different-price' }), { statusCode: 409 });
});

test('a partial restock can resume, while a different admin gets separate units', async () => {
  const Phone = memoryPhones();
  await createRestockBatch(Phone, input);
  Phone.store.delete([...Phone.store.keys()][1]);
  await createRestockBatch(Phone, input);
  assert.equal(Phone.store.size, 2);
  await createRestockBatch(Phone, { ...input, adminId: 'admin-2' });
  assert.equal(Phone.store.size, 4);
});
