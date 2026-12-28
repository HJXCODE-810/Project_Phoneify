const assert = require('node:assert/strict');
const { test } = require('node:test');

test('Phoneify dialogs queue notices, confirmations and prompts', async () => {
  const dialogs = await import('../../frontend/src/utils/dialogs.js');
  const notice = dialogs.notify('Saved');
  const first = dialogs.getCurrentDialog();
  const confirmation = dialogs.confirmDialog('Continue?');
  const prompt = dialogs.promptDialog('Reason', 'Initial');
  assert.equal(first.type, 'notice');
  dialogs.closeDialog(first.id, true);
  await notice;
  const second = dialogs.getCurrentDialog();
  assert.equal(second.type, 'confirm');
  dialogs.closeDialog(second.id, false);
  assert.equal(await confirmation, false);
  const third = dialogs.getCurrentDialog();
  assert.equal(third.initialValue, 'Initial');
  dialogs.closeDialog(third.id, null);
  assert.equal(await prompt, null);
  assert.equal(dialogs.getCurrentDialog(), null);
});
