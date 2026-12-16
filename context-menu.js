const playerMenu = (() => {
  function createMenu() {
    const menu = document.createElement('div')
    menu.className = 'context-menu'
    menu.role = 'menu'
    menu.popover = 'manual'
    document.body.append(menu)
    return menu
  }
  const root = createMenu()
  const sub = createMenu()
  let active

  function close() {
    sub.hidePopover()
    root.hidePopover()
    active = null
  }

  function place(menu, x, y) {
    menu.showPopover()
    const left = menu === sub && x + menu.offsetWidth > innerWidth
      ? root.offsetLeft - menu.offsetWidth : x
    menu.style.left = Math.max(0, Math.min(left, innerWidth - menu.offsetWidth)) + 'px'
    menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px'
  }

  function button(label, key) {
    const row = document.createElement('button')
    row.role = 'menuitem'
    const text = document.createElement('span')
    text.textContent = label
    row.append(text)
    if (key) {
      const shortcut = document.createElement('kbd')
      shortcut.textContent = key
      row.append(shortcut)
    }
    return row
  }

  function open(event, groups, execute) {
    root.replaceChildren()
    for (const [label, entries] of groups) {
      const group = button(label, '›')
      group.setAttribute('aria-haspopup', 'menu')
      group.setAttribute('aria-expanded', 'false')
      function expand() {
        if (active === group) return
        active?.setAttribute('aria-expanded', 'false')
        active = group
        group.setAttribute('aria-expanded', 'true')
        sub.replaceChildren()
        for (const entry of entries) {
          const item = button(entry.label, entry.key)
          item.disabled = Boolean(entry.disabled)
          if (entry.checked !== undefined) {
            item.role = entry.radio ? 'menuitemradio' : 'menuitemcheckbox'
            item.setAttribute('aria-checked', String(entry.checked))
          }
          item.onclick = () => execute(entry.command)
          sub.append(item)
        }
        place(sub, root.offsetLeft + root.offsetWidth, group.getBoundingClientRect().top - 5)
      }
      group.onpointerenter = expand
      group.onclick = expand
      root.append(group)
    }
    place(root, event.clientX, event.clientY)
    root.firstChild.focus({ preventScroll: true })
  }

  window.addEventListener('pointerdown', event => {
    if (root.matches(':popover-open') && !event.target.closest('.context-menu')) close()
  }, true)
  window.addEventListener('blur', close)
  window.addEventListener('resize', close)
  window.addEventListener('keydown', event => {
    if (!root.matches(':popover-open')) return
    if (!['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const menu = sub.contains(document.activeElement) ? sub : root
    const rows = [...menu.querySelectorAll('button:enabled')]
    const index = rows.indexOf(document.activeElement)
    if (event.key === 'Escape') close()
    else if (event.key === 'ArrowLeft') {
      sub.hidePopover()
      active?.focus()
      active?.setAttribute('aria-expanded', 'false')
      active = null
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      const row = rows[(index + step + rows.length) % rows.length]
      row.focus()
      if (menu === root) row.click()
    } else if (menu === root) {
      rows[index]?.click()
      sub.querySelector('button:enabled')?.focus()
    } else if (event.key === 'Enter') rows[index]?.click()
  }, true)
  return { open, close }
})()
