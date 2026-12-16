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
  const menus = [root]
  const parents = []

  function closeFrom(depth) {
    while (parents.length >= depth && parents.length) {
      menus[parents.length].hidePopover()
      parents.pop().setAttribute('aria-expanded', 'false')
    }
  }

  function close() {
    closeFrom(1)
    root.hidePopover()
  }

  function place(menu, x, y, parent) {
    menu.showPopover()
    if (parent && x + menu.offsetWidth > innerWidth &&
        parent.offsetLeft > innerWidth - x) x = parent.offsetLeft - menu.offsetWidth
    menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px'
    menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px'
    menu.scrollTop = 0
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

  function render(depth, entries, execute) {
    const menu = menus[depth] ??= createMenu()
    menu.replaceChildren()
    for (const entry of entries) {
      const row = button(entry.label, entry.children ? '›' : entry.key)
      menu.append(row)
      if (entry.children) {
        row.setAttribute('aria-haspopup', 'menu')
        row.setAttribute('aria-expanded', 'false')
        row.onpointerenter = row.onclick = () => {
          if (parents[depth] === row) return
          closeFrom(depth + 1)
          parents.push(row)
          row.setAttribute('aria-expanded', 'true')
          const child = render(depth + 1, entry.children, execute)
          place(child, menu.offsetLeft + menu.offsetWidth, row.getBoundingClientRect().top - 5, menu)
        }
      } else {
        row.disabled = Boolean(entry.disabled)
        if (entry.checked !== undefined) {
          row.role = entry.radio ? 'menuitemradio' : 'menuitemcheckbox'
          row.setAttribute('aria-checked', String(entry.checked))
        }
        row.onpointerenter = () => closeFrom(depth + 1)
        row.onclick = () => execute(entry.command)
      }
    }
    return menu
  }

  function open(event, groups, execute) {
    close()
    render(0, groups.map(([label, children]) => ({ label, children })), execute)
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
    const menu = document.activeElement.closest('.context-menu') || root
    const depth = menus.indexOf(menu)
    const rows = [...menu.querySelectorAll('button:enabled')]
    const index = rows.indexOf(document.activeElement)
    const row = rows[index]
    if (event.key === 'Escape') close()
    else if (event.key === 'ArrowLeft') {
      const parent = parents[Math.max(0, depth - 1)]
      closeFrom(Math.max(1, depth))
      parent?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = rows[(index + step + rows.length) % rows.length]
      closeFrom(depth + 1)
      next?.focus()
      if (menu === root) next?.click()
    } else if (row?.hasAttribute('aria-haspopup')) {
      row.click()
      menus[depth + 1].querySelector('button:enabled')?.focus()
    } else if (event.key === 'Enter') row?.click()
  }, true)
  return { open, close }
})()
