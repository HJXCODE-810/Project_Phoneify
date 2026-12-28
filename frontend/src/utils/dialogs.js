let current = null;
let nextId = 0;
const pending = [];
const listeners = new Set();

export function subscribeDialogs(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCurrentDialog() {
  return current;
}

function publish() {
  for (const listener of listeners) listener();
}

function enqueue(type, message, options = {}) {
  return new Promise((resolve) => {
    const item = { id: ++nextId, type, message: String(message), ...options, resolve };
    if (current) pending.push(item);
    else { current = item; publish(); }
  });
}

export function closeDialog(id, value) {
  if (!current || current.id !== id) return;
  const finished = current;
  current = pending.shift() || null;
  publish();
  finished.resolve(value);
}

export function notify(message) {
  return enqueue('notice', message);
}

export function confirmDialog(message) {
  return enqueue('confirm', message);
}

export function promptDialog(message, initialValue = '') {
  return enqueue('prompt', message, { initialValue });
}
