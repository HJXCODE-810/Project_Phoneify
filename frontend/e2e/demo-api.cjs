const ORIGIN = `http://127.0.0.1:${Number(process.env.PHONEIFY_E2E_PORT || 4175)}`;
const customer = { _id: '000000000000000000000001', name: 'Demo Customer', email: 'demo@example.test', role: 'customer' };
const phone = {
  _id: '000000000000000000000013', model: 'iPhone 13', storage: '128 GB', condition: 'Good', price: 25000,
  images: ['/pwa/icon-192.png'], isListed: true, isAvailable: true,
  details: [{ label: 'Battery health', value: '86%', evidence: 'admin-checked', checkMethod: 'Read Settings (synthetic demo)', checkedAt: '2026-12-12T08:00:00Z' }, { label: 'Color', value: 'Midnight' }],
};
const deviceId = '000000000000000000000023';
const variantId = '000000000000000000000024';
const questions = [
  { key: 'screen-condition', title: 'Screen condition', multiSelect: true, options: [{ key: 'mint-screen', label: 'No screen issues', penaltyValue: 0 }, { key: 'cracked', label: 'Cracked screen', penaltyType: 'flat', penaltyValue: 2000 }] },
  { key: 'body-condition', title: 'Body condition', multiSelect: true, options: [{ key: 'body-pristine', label: 'No body issues', penaltyValue: 0 }, { key: 'minor-dents', label: 'Minor dents', penaltyType: 'flat', penaltyValue: 500 }] },
  { key: 'accessories', title: 'Accessories', multiSelect: true, options: [{ key: 'has-box', label: 'Box present', penaltyValue: 0 }, { key: 'missing-box', label: 'Box missing', penaltyValue: 0 }, { key: 'has-charger', label: 'Charger present', penaltyValue: 0 }, { key: 'missing-charger', label: 'Charger missing', penaltyValue: 0 }] },
];
const quote = { basePrice: 15000, calculatedPrice: 15000, totalDeduction: 0, breakdown: [] };
const pickupDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const pickupAddress = 'Demo pickup location, Sample Street, Test City';
const deliveryAddress = 'Demo delivery location, Example Street, Test City';
const imei = '000000000000000'; // Deliberately synthetic; no real device identifier.

async function mockDemoApi(context) {
  const orders = [];
  const calls = { purchases: [], quotes: [], sells: [], myOrderIds: [], unexpected: [] };
  let available = true;
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // Nothing is allowed to leave the local demo, including font/image requests.
    if (url.origin !== ORIGIN) return route.abort('blockedbyclient');
    const key = `${request.method()} ${url.pathname}`;
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (key === 'GET /health') return reply({ status: 'ok' });
    if (key === 'GET /version.json') return reply({ version: 'playwright-synthetic-demo' });
    if (key === 'GET /api/phones') {
      const samplePhone = { ...phone, isAvailable: available };
      return reply({ phones: [samplePhone], products: [{ key: 'iphone13', model: phone.model, image: phone.images[0], totalUnits: 1, availableUnits: Number(available), isAvailable: available, variants: [{ storageLabel: phone.storage, totalUnits: 1, availableUnits: Number(available), offers: [{ condition: phone.condition, price: phone.price, details: phone.details, totalUnits: 1, availableUnits: Number(available), samplePhone }] }] }] });
    }
    if (key === 'POST /api/orders') {
      const payload = request.postDataJSON();
      calls.purchases.push(payload);
      if (!available || payload.phoneId !== phone._id || payload.deliveryAddress !== deliveryAddress) return reply({ message: 'Invalid demo purchase' }, 409);
      available = false;
      const order = { _id: '000000000000000000000031', customerId: customer._id, phoneId: phone, buyPriceAtOrder: phone.price, deliveryAddress, isTradeIn: false, status: 'pending', createdAt: new Date().toISOString() };
      orders.push(order);
      return reply({ order }, 201);
    }
    if (key === 'GET /api/orders/my') {
      const orderId = url.searchParams.get('orderId');
      calls.myOrderIds.push(orderId);
      const selectedOrders = orderId ? orders.filter((order) => order._id === orderId && order.isTradeIn) : orders;
      if (orderId) {
        // Simulate an API that returns the full trade-in list; the focused page
        // must still show only the order requested by the dashboard link.
        return reply({ orders: [...selectedOrders, {
          _id: '000000000000000000000033',
          isTradeIn: true,
          status: 'pending',
          tradeInDetails: { model: 'iPhone 12', storage: '64 GB' },
        }] });
      }
      return reply({ orders: selectedOrders });
    }
    if (key === 'GET /api/orders/id-verification/status') return reply({ isUploaded: false, verifiedByAdmin: false });
    if (key === 'GET /api/sell/catalog') return reply({ devices: [{ _id: deviceId, brand: 'Apple', model: phone.model, displayName: 'Apple iPhone 13', coverImage: phone.images[0], variants: [{ _id: variantId, storageLabel: phone.storage, approxPrice: quote.basePrice, isActive: true }] }] });
    if (key === 'GET /api/sell/questions') return reply({ questions });
    if (key === 'GET /api/sell/available-slots') return reply({ dates: [{ date: pickupDate, dayName: 'Demo pickup day' }] });
    if (key === 'POST /api/sell/quote') { calls.quotes.push(request.postDataJSON()); return reply({ quote }); }
    if (key === 'POST /api/sell/submit') {
      const payload = request.postDataJSON();
      calls.sells.push(payload);
      const order = { _id: '000000000000000000000032', customerId: customer._id, isTradeIn: true, status: 'pending', createdAt: new Date().toISOString(), tradeInDetails: { model: phone.model, storage: phone.storage, workflow: 'sell-phone-v2', pickupAddress: payload.pickupAddress, approxPrice: quote.basePrice, priceApproval: { beforeVisitPrice: quote.calculatedPrice, approvalStatus: 'pending' }, calculatedPrice: quote.calculatedPrice, pickupSlot: { date: pickupDate } } };
      orders.push(order);
      return reply({ order, quote }, 201);
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      calls.unexpected.push(key);
      return reply({ message: 'Unmocked demo API route' }, 501);
    }
    // Only serve actual Vite resources and application routes from the local server.
    return route.continue();
  });
  return calls;
}

module.exports = { mockDemoApi, customer, phone, deviceId, variantId, pickupDate, pickupAddress, deliveryAddress, imei };
