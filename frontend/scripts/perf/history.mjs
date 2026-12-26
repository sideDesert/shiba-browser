import assert from 'node:assert/strict'
import { host, match, friend } from '../../test/browser/social-preview.mjs'

const count = 100
const lines = [
  'What time are we starting?',
  'Eight works for me.',
  'Can we keep subtitles on? The dialogue in the opening scene is pretty quiet.',
  'Yes 🍿',
  'I saved the longer cut. It has the extra scene at the station and a few minutes of interviews after the credits. We can skip those if everyone needs to leave early.',
  'Sounds good!',
  'I will bring snacks. Anyone want tea?',
  'Two cups please ☕',
]
const checkpoints = [18, 82]
const timestamp = index => new Date(Date.UTC(2026, 0, 3, 14, index * 31)).toISOString()
const id = index => '00000000-0000-4000-8000-' + String(index).padStart(12, '0')

function groupMessage(index, user, content) {
  return { id: id(index), user_id: user.id, user, content, created_at: timestamp(index) }
}

export function prepare(fixture) {
  fixture.accepted = true
  const group = []
  for (let i = 0; i < count; i++) {
    const user = i % 2 ? match : host
    const message = groupMessage(i, user, lines[i % lines.length])
    if (checkpoints.includes(i)) message.content = 'Intermission after chapter ' + (i === 18 ? 'two' : 'four') + '?'
    if (i % 11 === 5) {
      const previous = group[i - 1]
      message.reply = { id: previous.id, userId: previous.user.id, author: previous.user.display_name, content: previous.content }
    }
    if (i % 13 === 7) {
      const other = user === host ? match : host
      message.content = '@' + other.display_name + ' can you check the sound?'
      message.mentions = [{ userId: other.id, name: other.display_name, start: 0 }]
    }
    group.push(message)
  }
  fixture.groupMessages = group.reverse()
  fixture.messages = Array.from({ length: 36 }, (_, i) => {
    const user = i % 2 ? friend : host
    return { id: id(500 + i), userId: user.id, author: user.display_name, createdAt: timestamp(i), content: lines[i % lines.length] }
  })
}

export async function explore({ page, step, fixture, touch, button }) {
  const press = item => touch ? item.tap() : item.click()
  const measure = (name, action) => step('history-' + name, action)
  const log = page.getByRole('log', { name: 'Messages', exact: true })
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const dialog = page.getByRole('dialog')
  const inside = name => dialog.getByRole('button', { name, exact: true })
  const entry = key => log.locator('[data-message-id="' + key + '"]')
  const newest = async key => {
    await entry(key).waitFor()
    await page.waitForFunction(key => {
      const row = document.querySelector('[data-message-id="' + key + '"]')
      const list = row && row.parentElement
      return list && row === list.lastElementChild && list.clientHeight > 0 &&
        list.scrollHeight - list.clientHeight - list.scrollTop < 2
    }, key)
  }
  const type = async text => {
    await press(message)
    await message.pressSequentially(text)
    assert.equal(await message.inputValue(), text)
  }
  const send = async (content, direct = false) => {
    fixture.messageTime = timestamp(direct ? 600 : fixture.groupMessages.length)
    await press(button('Send'))
    await log.locator('.aq-bubble').filter({ hasText: content }).waitFor()
    const sent = direct ? fixture.messages.at(-1) : fixture.groupMessages[0]
    assert.equal(sent.content, content)
    assert.equal(await message.inputValue(), '')
    await newest(sent.id)
  }
  const openChat = async (menu, target) => {
    await press(button(menu))
    await press(inside(target))
    await dialog.waitFor({ state: 'hidden' })
  }
  const draft = 'Save two seats for us'
  const first = 'I found the subtitles.'
  const reply = 'They are synced now.'
  const direct = 'Can you bring the projector?'
  const latest = fixture.groupMessages[0]

  await measure('open', async () => {
    await press(button('Lounge'))
    await message.waitFor()
    await newest(latest.id)
    assert.equal(await log.locator('[data-message-id]').count(), count)
    assert.ok(await log.locator('blockquote').count() > 0)
    assert.ok(await log.locator('mark[data-member]').count() > 0)
  })
  await measure('type', () => type(first))
  await measure('send', () => send(first))
  await measure('reply', async () => {
    await press(entry(latest.id).getByRole('button', { name: 'Reply to Mika' }))
    await button('Cancel reply').waitFor()
    await type(reply)
  })
  await measure('send-reply', async () => {
    await send(reply)
    assert.equal(fixture.groupSend.replyToId, latest.id)
    await entry(fixture.groupMessages[0].id).locator('blockquote').waitFor()
  })

  await measure('page-up', async () => {
    const start = await log.evaluate(node => {
      const top = node.scrollTop
      node.scrollBy({ top: -3 * node.clientHeight, behavior: 'smooth' })
      return top
    })
    await page.waitForFunction(start => {
      const node = document.querySelector('.aq-log')
      return node && node.scrollTop <= start - 3 * node.clientHeight + 2
    }, start)
  })
  await measure('latest', async () => {
    await log.evaluate(node => { node.scrollTop = node.scrollHeight })
    await newest(fixture.groupMessages[0].id)
  })

  const search = page.getByRole('textbox', { name: 'Search this chat', exact: true })
  const composer = page.locator('.aq-compose')
  const result = async index => {
    await composer.getByText(index + '/2', { exact: true }).waitFor()
    await page.waitForFunction(key => {
      const row = document.querySelector('[data-message-id="' + key + '"]')
      if (!row) return false
      const bounds = row.parentElement.getBoundingClientRect()
      const box = row.getBoundingClientRect()
      return box.top < bounds.bottom && box.bottom > bounds.top
    }, id(checkpoints[2 - index]))
  }
  await measure('search', async () => {
    await openChat('New Chat', 'Search this chat')
    await search.pressSequentially('intermission')
    await result(1)
  })
  await measure('older', async () => {
    await press(button('Older'))
    await result(2)
  })
  await measure('newer', async () => {
    await press(button('Newer'))
    await result(1)
  })
  await measure('draft', async () => {
    await press(composer.getByRole('button', { name: 'Done', exact: true }))
    await search.waitFor({ state: 'hidden' })
    await type(draft)
  })
  await measure('direct', async () => {
    await openChat('New Chat', 'Aya')
    await newest(fixture.messages.at(-1).id)
    assert.equal(await message.inputValue(), '')
  })
  await measure('direct-send', async () => {
    await type(direct)
    await send(direct, true)
  })
  for (let i = 0; i < 8; i++) fixture.groupMessages.unshift(groupMessage(count + 2 + i, match, lines[i]))
  fixture.groupMessages.length = count
  await measure('return-with-burst', async () => {
    await openChat('Rooms', 'Film club')
    await newest(fixture.groupMessages[0].id)
    assert.equal(await message.inputValue(), draft)
    assert.equal(await log.locator('[data-message-id]').count(), count + 10)
  })
  await measure('continue-draft', async () => {
    await message.press('End')
    await message.pressSequentially(' by the aisle.')
    assert.equal(await message.inputValue(), draft + ' by the aisle.')
  })
}
