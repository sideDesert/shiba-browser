import assert from 'node:assert/strict'

export async function checkChatControls(chat, trigger) {
  const screening = chat.locator('.chat-inbox-header button:has(.screening-label)')
  await screening.waitFor()
  await trigger.focus()
  const [button, action, avatar] = await Promise.all([
    trigger.boundingBox(), screening.boundingBox(), trigger.locator('.shiba-avatar').boundingBox(),
  ])
  assert.equal(button.height, action.height)
  assert.equal(button.y, action.y)
  assert.equal(avatar.x - button.x, (button.height - avatar.height) / 2)
  const send = await chat.getByRole('button', { name: 'Send message' }).boundingBox()
  const field = await chat.locator('.shiba-input-action').boundingBox()
  assert.equal(send.y - field.y, field.x + field.width - send.x - send.width)
  assert.equal(send.y - field.y, (field.height - send.height) / 2)
}
