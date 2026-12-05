import api from './client';

export async function createOrder(payload) {
  const { data } = await api.post('/api/orders', payload);
  return data;
}

// Trade-in functionality removed - using sell page instead
// export async function tradeInQuote(payload) {
//   const { data } = await api.post('/api/orders/trade-in/quote', payload);
//   return data;
// }

// export async function tradeInAccept(payload) {
//   const { data } = await api.post('/api/orders/trade-in/accept', payload);
//   return data;
// }

export async function getMyOrders() {
  const { data } = await api.get('/api/orders/my');
  return data;
}

export async function cancelOrder(orderId) {
  const { data } = await api.post('/api/orders/cancel', { orderId });
  return data;
}

// Negotiation functions
export async function proposeNegotiation(orderId, proposedAmount, notes) {
  const { data } = await api.post('/api/orders/negotiation/propose', {
    orderId,
    proposedAmount,
    notes
  });
  return data;
}

export async function getNegotiationStatus(orderId) {
  const { data } = await api.get(`/api/orders/negotiation/${orderId}`);
  return data;
}

export async function acceptCounterOffer(orderId) {
  const { data } = await api.post('/api/orders/negotiation/accept-counter', { orderId });
  return data;
}

// ID Verification functions
export async function uploadIdDocument(formData) {
  const { data } = await api.post('/api/orders/id-verification/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return data;
}

export async function getIdVerificationStatus() {
  const { data } = await api.get('/api/orders/id-verification/status');
  return data;
}

export async function deleteIdDocument() {
  const { data } = await api.delete('/api/orders/id-verification/delete');
  return data;
}

// Pickup slot management
export async function updatePickupSlot(orderId, pickupDate, reason) {
  const { data } = await api.post(`/api/orders/${orderId}/update-slot`, {
    pickupDate,
    reason,
  });
  return data;
}

// Cancellation request
export async function requestCancellation(orderId, reason) {
  const { data } = await api.post(`/api/orders/${orderId}/request-cancellation`, {
    reason,
  });
  return data;
}

// Immediate cancel by customer with feedback (sets status cancelled-by-customer)
export async function cancelByCustomer(orderId, feedback) {
  const { data } = await api.post(`/api/orders/${orderId}/cancel-by-customer`, {
    feedback,
  });
  return data;
}

