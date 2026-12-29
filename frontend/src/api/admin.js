import api from './client';

export async function runAriaEvaluation() {
  return (await api.post('/api/admin/aria-evaluation', {})).data;
}

export async function getPhoneLifecycles(page = 1) {
  const { data } = await api.get('/api/admin/phone-lifecycles', { params: { page } });
  return data;
}

export async function recordPhoneLifecycle(orderId, stage, expectedRevision) {
  const { data } = await api.post(`/api/admin/phone-lifecycles/${orderId}/events`, { stage, expectedRevision });
  return data;
}

export async function getAllOrders() {
  const { data } = await api.get('/api/admin/orders');
  return data;
}

export async function getAllExecutives() {
  const { data } = await api.get('/api/admin/executives');
  return data;
}

export async function getExecutiveOpenTasks(executiveId) {
  const { data } = await api.get(`/api/admin/executives/${encodeURIComponent(executiveId)}/open-tasks`);
  return data;
}

export async function updateOrderStatus(orderId, status) {
  const { data } = await api.patch('/api/admin/orders/status', { orderId, status });
  return data;
}

export async function addExecutive(payload) {
  const { data } = await api.post('/api/admin/add-executive', payload);
  return data;
}

export async function assignTask(payload) {
  const { data } = await api.post('/api/admin/assign-task', payload);
  return data;
}

export async function getAssignmentDates() {
  const { data } = await api.get('/api/admin/pickup-schedule/assignment-dates');
  return data;
}

export async function getPickupSchedule(date) {
  const { data } = await api.get('/api/admin/pickup-schedule', { params: { date } });
  return data;
}

export async function setPickupDailyLimit(dailyLimit) {
  const { data } = await api.patch('/api/admin/pickup-schedule/settings', { dailyLimit });
  return data;
}

export async function setExecutiveDuty(executiveId, dateKey, onDuty) {
  const { data } = await api.post('/api/admin/pickup-schedule/duty', { executiveId, dateKey, onDuty });
  return data;
}

export async function setPickupPriority(orderId, priority, reason) {
  const { data } = await api.post('/api/admin/pickup-schedule/priority', { orderId, priority, reason });
  return data;
}

export async function retryPickupSchedule(dateKey) {
  const { data } = await api.post('/api/admin/pickup-schedule/retry', { dateKey });
  return data;
}

export async function moveWaitingPickup(orderId, dateKey, reason) {
  const { data } = await api.post('/api/admin/pickup-schedule/move-waiting', { orderId, dateKey, reason });
  return data;
}

export async function updateExecutive(payload) {
  const { data } = await api.patch('/api/admin/update-executive', payload);
  return data;
}

export async function deleteExecutive(executiveId) {
  const { data } = await api.delete('/api/admin/delete-executive', { data: { executiveId } });
  return data;
}

export async function addPhone(payload) {
  const { data } = await api.post('/api/admin/add-phone', payload);
  return data;
}

export async function getAdminSettings() {
  const { data } = await api.get('/api/admin/settings');
  return data;
}

export async function toggleDailySummary(enabled) {
  const { data } = await api.post('/api/admin/email-notifications/toggle', { enabled });
  return data;
}

export async function sendTestSummary() {
  const { data } = await api.post('/api/admin/email-notifications/test');
  return data;
}

export async function getSellPricingSnapshot() {
  const { data } = await api.get('/api/admin/sell/pricing');
  return data;
}

// NEW: Admin approval of final negotiated price
export async function approveFinalPrice(payload) {
  const { data } = await api.post('/api/admin/approve-final-price', payload);
  return data;
}

export async function respondToNegotiation(payload) {
  const { data } = await api.post('/api/admin/negotiations/respond', payload);
  return data;
}

export async function finalizeTradeInDeal(orderId, confirmImeiSkip = false) {
  const { data } = await api.post('/api/admin/finalize-trade-in', { orderId, confirmImeiSkip });
  return data;
}

// NEW: Cancellation request management
export async function approveCancellationRequest(orderId) {
  const { data } = await api.post(`/api/admin/cancellation/${orderId}/approve`);
  return data;
}

export async function rejectCancellationRequest(orderId, rejectionNotes) {
  const { data } = await api.post(`/api/admin/cancellation/${orderId}/reject`, { rejectionNotes });
  return data;
}

export async function updateSellVariant(deviceId, variantId, payload) {
  const { data } = await api.patch(`/api/admin/sell/devices/${deviceId}/variants/${variantId}`, payload);
  return data;
}

export async function updateSellQuestionOption(questionId, optionKey, payload) {
  const { data } = await api.patch(`/api/admin/sell/questions/${questionId}/options/${optionKey}`, payload);
  return data;
}

// ID Document management (admin only)
export async function getIdDocuments() {
  const { data } = await api.get('/api/admin/id-documents');
  return data;
}

export async function getIdDocumentDownloadUrl(documentId) {
  const { data } = await api.get(`/api/admin/id-documents/${documentId}`);
  return data;
}

export async function getIdDocumentByUserId(userId) {
  const { data } = await api.get(`/api/admin/id-documents/user/${userId}`);
  return data;
}

export async function markIdDocumentVerified(documentId) {
  const { data } = await api.patch(`/api/admin/id-documents/${documentId}/verify`);
  return data;
}
