const mongoose = require('mongoose');
const { connectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Phone = require('../src/models/Phone');
const Order = require('../src/models/Order');
const Task = require('../src/models/Task');

async function ensureUser(phoneNumber, role, name, email) {
  const existing = await User.findOne({ phoneNumber });
  if (existing) {
    existing.role = role;
    if (name) existing.name = name;
    if (email) existing.email = email;
    await existing.save();
    return existing;
  }
  return User.create({ phoneNumber, role, name, email });
}

async function ensurePhone(data) {
  const existing = await Phone.findOne({ model: data.model, storage: data.storage });
  if (existing) return existing;
  return Phone.create(data);
}

async function seed() {
  await connectDB();

  // Fictional local-development accounts. Never seed production with these records.
  const admin = await ensureUser('0000000001', 'admin', 'Sample Admin', 'admin@example.com');
  const executive = await ensureUser('0000000002', 'executive', 'Sample Executive', 'executive@example.com');
  const customer = await ensureUser('0000000003', 'customer', 'Sample Customer', 'customer@example.com');

  const phone12 = await ensurePhone({
    model: 'iPhone 12',
    storage: '128GB',
    condition: 'refurbished A',
    price: 42000,
    images: [],
    isAvailable: true,
  });

  const phone13 = await ensurePhone({
    model: 'iPhone 13',
    storage: '256GB',
    condition: 'refurbished B',
    price: 52000,
    images: [],
    isAvailable: true,
  });

  const existingOrder = await Order.findOne({ customerId: customer._id, phoneId: phone12._id });
  let order = existingOrder;
  if (!order) {
    order = await Order.create({
      customerId: customer._id,
      phoneId: phone12._id,
      executiveId: executive._id,
      status: 'assigned',
    });
  }

  const existingTask = await Task.findOne({ orderId: order._id });
  if (!existingTask) {
    await Task.create({
      orderId: order._id,
      executiveId: executive._id,
      taskType: 'pickup',
      status: 'pending',
    });
  }

  console.log('Seed complete:', {
    users: {
      customer: customer.phoneNumber,
      admin: admin.phoneNumber,
      executive: executive.phoneNumber,
    },
    phones: [phone12.model, phone13.model],
    orderId: order._id.toString(),
  });
}

seed()
  .catch((err) => {
    console.error('Seed failed', err);
  })
  .finally(async () => {
    await mongoose.connection.close();
  });
