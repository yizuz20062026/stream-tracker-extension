const APP_URL = 'http://localhost:3000'

let pendingMessages = []

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ connected: false, lastSync: null, stats: { tips: 0, messages: 0 } })
  chrome.alarms.create('flushMessages', { periodInMinutes: 1 })
  chrome.alarms.create('checkConnection', { periodInMinutes: 1 })
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'flushMessages') flushPending()
  if (alarm.name === 'checkConnection') checkConnection()
})

async function flushPending() {
  if (pendingMessages.length === 0) return
  const batch = pendingMessages
  pendingMessages = []

  const results = await Promise.allSettled(batch.map((msg) => sendToApp(msg)))
  const successes = results.filter((r) => r.status === 'fulfilled' && r.value.ok)

  const failed = batch.filter((_, i) => results[i].status === 'rejected' || !results[i].value?.ok)
  if (failed.length > 0) {
    pendingMessages.push(...failed)
  }

  if (successes.length > 0) {
    chrome.storage.local.get('stats', (data) => {
      const stats = data.stats || { tips: 0, messages: 0 }
      stats.tips += batch.filter((m, i) => results[i].status === 'fulfilled' && results[i].value?.ok && m.type === 'tip').length
      stats.messages += batch.filter((m, i) => results[i].status === 'fulfilled' && results[i].value?.ok && m.type === 'message').length
      chrome.storage.local.set({ stats, lastSync: new Date().toISOString(), connected: true })
    })
  }
  updateBadge()
}

async function sendToApp(data) {
  const endpoint = data.type === 'tip' ? '/api/tips'
    : data.type === 'ping' ? '/api/extension/ping'
    : data.type === 'debug' ? '/api/extension/debug'
    : '/api/chat/messages'

  const body = data.type === 'tip'
    ? {
        donor_username: data.username || 'anon',
        platform: data.platform || 'chaturbate',
        tokens: data.tokens || 0,
        usd_value: data.usdValue || 0,
        message: data.message || '',
      }
    : data.type === 'ping'
    ? { platform: data.platform || 'unknown', url: data.url || '' }
    : data.type === 'debug'
    ? data.data
    : {
        platform: data.platform || 'chaturbate',
        donor_username: data.username || '',
        message: data.message || '',
      }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(`${APP_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    return res
  } finally {
    clearTimeout(timeout)
  }
}

function updateBadge() {
  chrome.storage.local.get('stats', (data) => {
    const total = (data.stats?.tips || 0) + (data.stats?.messages || 0)
    chrome.action.setBadgeText({ text: total > 0 ? String(total) : '' })
    chrome.action.setBadgeBackgroundColor({ color: '#8B5CF6' })
  })
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'ping') {
    sendToApp(msg).catch(() => {})
    return false
  }
  if (msg.type === 'debug') {
    sendToApp(msg).catch(() => {})
    return false
  }
  if (msg.type === 'count') {
    chrome.storage.local.get('stats', (data) => {
      const stats = data.stats || { tips: 0, messages: 0 }
      if (msg.countType === 'tip') stats.tips++
      else stats.messages++
      chrome.storage.local.set({ stats, lastSync: new Date().toISOString(), connected: true })
      updateBadge()
    })
    return false
  }
  if (msg.type === 'tip' || msg.type === 'message') {
    pendingMessages.push({ ...msg, platform: msg.platform || detectPlatform(sender.url) })
    if (pendingMessages.length >= 5) flushPending()
    return true
  }
  if (msg.type === 'sendChat') {
    injectChat(sender.tab?.id, msg)
    return true
  }
})

function detectPlatform(url) {
  if (!url) return 'chaturbate'
  return url.includes('myfreecams') ? 'mfc' : 'chaturbate'
}

async function injectChat(tabId, msg) {
  if (!tabId) return
  try {
    const text = msg.text || msg.message || ''
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (message) => {
        const selectors = [
          'textarea.chat-input',
          'textarea[placeholder*="chat"]',
          'textarea[placeholder*="message"]',
          '.chat-input textarea',
          '#chat-input-area textarea',
          '#chat_text',
          'div[role="textbox"]',
        ]
        for (const sel of selectors) {
          const el = document.querySelector(sel)
          if (el) {
            el.value = message
            el.dispatchEvent(new Event('input', { bubbles: true }))
            el.dispatchEvent(new KeyboardEvent('keydown', {
              key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true
            }))
            return
          }
        }
      },
      args: [text],
    })
  } catch (e) {
    console.error('[StreamTracker] inject error:', e)
  }
}

async function checkConnection() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(`${APP_URL}/api/tips`, { method: 'GET', signal: controller.signal })
    await chrome.storage.local.set({ connected: res.ok })
  } catch {
    await chrome.storage.local.set({ connected: false })
  } finally {
    clearTimeout(timeout)
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'popup') {
    port.onMessage.addListener(async (msg) => {
      if (msg.action === 'getStatus') {
        const data = await chrome.storage.local.get(['connected', 'stats', 'lastSync'])
        port.postMessage({ action: 'status', ...data })
      }
      if (msg.action === 'checkConnection') {
        await checkConnection()
        const data = await chrome.storage.local.get('connected')
        port.postMessage({ action: 'connectionStatus', connected: data.connected })
      }
    })
  }
})

checkConnection()
