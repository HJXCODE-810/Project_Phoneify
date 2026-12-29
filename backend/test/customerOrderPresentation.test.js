const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./helpers/mockPrisma');
const { orderDeviceName } = require('../src/utils/orderDeviceName');
const templates = require('../src/services/emailTemplates');
const User = require('../src/models/User');
const Phone = require('../src/models/Phone');
const emailService = require('../src/services/emailService');

const id = '000000000000000010b76a2c';
const phone = { model: 'iPhone 13', storage: '512 GB', condition: 'Good', price: 58000 };
const purchase = { _id: id, isTradeIn: false, status: 'assigned', phoneId: phone, deliveryAddress: 'Synthetic address' };
const tradeIn = { _id: id, isTradeIn: true, status: 'pending', tradeInDetails: { model: 'iPhone 13', storage: '512 GB', calculatedPrice: 12000 } };

test('customer order names are safe for email subject and no identifier is substituted for a missing device', () => {
  assert.equal(orderDeviceName(purchase), 'iPhone 13 · 512 GB');
  assert.equal(orderDeviceName(tradeIn), 'iPhone 13 · 512 GB');
  assert.doesNotMatch(orderDeviceName({ phoneId: { model: 'Phone\r\nInjected', storage: '512 GB' } }), /[\r\n]/);
  assert.equal(orderDeviceName({ phoneId: id }), 'Your phone purchase');
});

test('customer confirmation, cancellation, assignment and ID reminder use device information; final bill retains ID', () => {
  const htmls = [
    templates.getOrderConfirmationHtml(purchase), templates.getOrderCancellationHtml(purchase),
    templates.getTradeInCustomerConfirmationHtml(tradeIn), templates.getExecutiveAssignmentHtml(tradeIn, 'Synthetic executive'),
    templates.getIdUploadReminderHtml('Synthetic customer', orderDeviceName(tradeIn)),
  ];
  for (const html of htmls) {
    assert.match(html, /iPhone 13/);
    assert.doesNotMatch(html, /10B76A2C/i);
  }
  assert.match(templates.getFinalBillWithIdUploadHtml(tradeIn, 12000, false), /10B76A2C/i);
});

test('delivery notification sends styled HTML with device, IST date/time, and no customer-facing order ID', async t => {
  const sent = [];
  t.mock.method(emailService, 'sendEmail', async (...args) => { sent.push(args); });
  t.mock.method(User, 'findById', async () => ({ email: 'customer@example.test', name: 'Synthetic customer' }));
  t.mock.method(Phone, 'findById', () => ({ select() { return this; }, lean: async () => phone }));
  const delivery = require('../src/services/deliverySchedulingService');
  const order = { ...purchase, phoneId: 'synthetic-phone', customerId: 'synthetic-customer', deliverySchedule: { dateKey: '2027-01-03', tentativeTime: '15:20' } };
  assert.equal(await delivery.notifyDeliverySchedule({ order }), true);
  assert.equal(sent.length, 1);
  const [to, subject, plain, html] = sent[0];
  assert.equal(to, 'customer@example.test');
  assert.match(subject, /Tentative delivery - iPhone 13/);
  assert.match(plain, /3 January 2027/);
  assert.match(html, /15:20 IST/);
  assert.match(html, /iPhone 13/);
  assert.match(html, /View your orders/);
  assert.match(html, /background-color:#ecfdf5/);
  assert.doesNotMatch([subject, plain, html].join(' '), /10B76A2C/i);
  assert.equal(await delivery.notifyDeliverySchedule({ order, unchanged: true }), null);
  assert.equal(sent.length, 1);
  assert.match(templates.getDeliveryUpdateHtml({ deviceName: '<script>test</script>', dateLabel: '3 January 2027', tentativeTime: '15:20' }), /&lt;script&gt;/);
});
