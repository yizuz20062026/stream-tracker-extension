;(function () {
  'use strict'

  console.log('[StreamTracker] MFC loaded')

  const APP_URL = 'http://localhost:3000'
  const SEEN = new Set()

  chrome.runtime.sendMessage({ type: 'ping', url: location.href, platform: 'mfc' }).catch(() => {})

  function send(type, data) {
    const ep = type === 'tip' ? '/api/tips' : '/api/chat/messages'
    fetch(`${APP_URL}${ep}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
      .then(() => chrome.runtime.sendMessage({ type: 'count', countType: type, platform: 'mfc' }).catch(() => {}))
      .catch(() => chrome.runtime.sendMessage({ type, username: data.donor_username, message: data.message, platform: 'mfc', tokens: data.tokens }).catch(() => {}))
  }

  function extractUsername(text) {
    const idx = text.indexOf(':')
    if (idx === -1) return null
    return text.slice(0, idx).trim()
  }

  function extractContent(text) {
    const idx = text.indexOf(':')
    if (idx === -1) return text
    return text.slice(idx + 1).trim()
  }

  function processMsg(el) {
    const text = el.textContent?.trim()
    if (!text || text.length < 3) return

    const key = text.slice(0, 80)
    if (SEEN.has(key)) return
    SEEN.add(key)
    if (SEEN.size > 10000) SEEN.clear()

    const username = extractUsername(text)
    if (!username || username.length < 1) return
    const content = extractContent(text) || ''

    // Skip welcome/announcement messages (model name without colon at start)
    if (el.classList.contains('chat-welcome') || el.classList.contains('chat-welcome_announcement')) return

    // Skip system messages
    const lower = text.toLowerCase()
    if (lower.includes('has joined') || lower.includes('has left') || lower.includes('has entered')) return

    const isTip = /\b(tip|token)\b/i.test(content) || /tip\s+\d+/i.test(content) || /t(\d+)\b/i.test(content)

    if (isTip) {
      const m = content.match(/(\d+)/)
      const tokens = m ? parseInt(m[1]) : 0
      if (tokens > 0) {
        send('tip', {
          donor_username: username,
          platform: 'mfc',
          tokens,
          usd_value: tokens * 0.04,
          message: content.slice(0, 200),
        })
      }
    } else {
      send('message', {
        platform: 'mfc',
        donor_username: username,
        message: content.slice(0, 200),
      })
    }
  }

  function findContainer() {
    // Look for the parent that contains chat messages
    const containers = [
      document.querySelector('#chat_content'),
      document.querySelector('.chat_content'),
      document.querySelector('#chat-area'),
      document.querySelector('#ChatRoomPanel'),
      document.querySelector('[class*="chatPanel"]'),
      document.querySelector('#rightCol'),
      document.querySelector('#mainCol'),
    ]
    for (const c of containers) {
      if (c && c.querySelector('.chat_container')) return c
    }

    // Fallback: find the nearest common parent of chat_container divs
    const msgs = document.querySelectorAll('.chat_container')
    if (msgs.length > 0) {
      // Use the parent of the first message as container
      let parent = msgs[0].parentElement
      // Walk up to find a good container (not body)
      while (parent && parent !== document.body && parent.children.length < 3) {
        parent = parent.parentElement
      }
      if (parent && parent !== document.body) return parent
    }
    return null
  }

  function start() {
    // Only run in model rooms (URL has hash with model name)
    if (location.hash === '#Homepage' || location.hash === '' || location.hash === '#/' || !location.hash) {
      console.log('[StreamTracker] MFC not in a model room, skipping')
      return
    }

    const container = findContainer()
    console.log('[StreamTracker] MFC container:', container?.id || container?.className || 'body')

    // Process existing messages
    const msgs = document.querySelectorAll('.chat_container.chat_size')
    console.log('[StreamTracker] MFC existing messages:', msgs.length)
    for (const el of msgs) processMsg(el)

    // Watch for new messages
    const obs = new MutationObserver(() => {
      for (const el of document.querySelectorAll('.chat_container.chat_size')) processMsg(el)
    })
    obs.observe(document.body, { childList: true, subtree: true })
    console.log('[StreamTracker] MFC observer active')
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start)
  } else {
    setTimeout(start, 2000)
  }

  let lastUrl = location.href
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      setTimeout(start, 2000)
    }
  }).observe(document, { subtree: true, childList: true })
})()
