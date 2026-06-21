;(function () {
  let port = null

  function connect() {
    port = chrome.runtime.connect({ name: 'popup' })
    port.onMessage.addListener((msg) => {
      if (msg.action === 'status') updateUI(msg)
      if (msg.action === 'connectionStatus') updateConnectionStatus(msg.connected)
    })
    port.onDisconnect.addListener(() => {
      port = null
      setTimeout(connect, 1000)
    })
  }

  function updateUI(data) {
    const stats = data.stats || { tips: 0, messages: 0 }
    document.getElementById('tipCount').textContent = stats.tips || 0
    document.getElementById('msgCount').textContent = stats.messages || 0
    document.getElementById('appStatus').textContent = data.connected ? '✅ Conectado' : '❌ Desconectado'
    document.getElementById('lastSync').textContent = data.lastSync
      ? new Date(data.lastSync).toLocaleTimeString()
      : '-'

    const badge = document.getElementById('statusBadge')
    const text = document.getElementById('statusText')
    if (data.connected) {
      badge.className = 'status online'
      text.textContent = 'Online'
    } else {
      badge.className = 'status offline'
      text.textContent = 'Offline'
    }
  }

  function updateConnectionStatus(connected) {
    const badge = document.getElementById('statusBadge')
    const text = document.getElementById('statusText')
    const appStatus = document.getElementById('appStatus')
    if (connected) {
      badge.className = 'status online'
      text.textContent = 'Online'
      appStatus.textContent = '✅ Conectado'
    } else {
      badge.className = 'status offline'
      text.textContent = 'Offline'
      appStatus.textContent = '❌ Desconectado'
    }
  }

  document.getElementById('checkBtn').addEventListener('click', () => {
    document.getElementById('appStatus').textContent = 'Verificando...'
    if (port) port.postMessage({ action: 'checkConnection' })
  })

  document.getElementById('clearBtn').addEventListener('click', () => {
    chrome.storage.local.set({ stats: { tips: 0, messages: 0 }, lastSync: null })
    document.getElementById('tipCount').textContent = '0'
    document.getElementById('msgCount').textContent = '0'
    chrome.action.setBadgeText({ text: '' })
  })

  connect()
  if (port) port.postMessage({ action: 'getStatus' })
})()
