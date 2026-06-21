;(function () {
  'use strict'

  console.log('[StreamTracker] CB loaded')

  const APP_URL = 'http://localhost:3000'
  const SEEN = new Set()

  chrome.runtime.sendMessage({ type: 'ping', url: location.href, platform: 'chaturbate' }).catch(() => {})

  function send(type, data) {
    const ep = type === 'tip' ? '/api/tips' : '/api/chat/messages'
    fetch(`${APP_URL}${ep}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
      .then(() => {
        // Notify popup counter
        chrome.runtime.sendMessage({ type: 'count', countType: type, platform: 'chaturbate' }).catch(() => {})
      })
      .catch(() => {
        // Fallback via background
        chrome.runtime.sendMessage({ type, username: data.donor_username, message: data.message, platform: 'chaturbate', tokens: data.tokens }).catch(() => {})
      })

  }

  function processMsg(el) {
    const username = el.getAttribute('data-nick')
    if (!username || username.length < 1) return

    const text = el.textContent?.trim()
    if (!text || text.length < 1) return

    const key = text.slice(0, 80)
    if (SEEN.has(key)) return
    SEEN.add(key)
    if (SEEN.size > 10000) SEEN.clear()

    const isTip = el.querySelector('.isTip') !== null

    if (isTip) {
      const m = text.match(/(\d+)/)
      const tokens = m ? parseInt(m[1]) : 0
      if (tokens > 0) {
        send('tip', {
          donor_username: username,
          platform: 'chaturbate',
          tokens,
          usd_value: tokens * 0.05,
          message: text.slice(0, 200),
        })
      }
    } else {
      send('message', {
        platform: 'chaturbate',
        donor_username: username,
        message: text.slice(0, 200),
      })
    }
  }

  function start() {
    const container = document.querySelector('#ChatTabContainer')
    if (!container) {
      const iv = setInterval(() => {
        if (document.querySelector('#ChatTabContainer')) {
          clearInterval(iv)
          start()
        }
      }, 500)
      return
    }

    console.log('[StreamTracker] Chat container found')

    for (const el of container.querySelectorAll('.msg-text')) processMsg(el)

    const obs = new MutationObserver(() => {
      for (const el of container.querySelectorAll('.msg-text')) processMsg(el)
    })
    obs.observe(container, { childList: true, subtree: true })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start)
  } else {
    start()
  }

  let lastUrl = location.href
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      setTimeout(start, 2000)
    }
  }).observe(document, { subtree: true, childList: true })
})()
