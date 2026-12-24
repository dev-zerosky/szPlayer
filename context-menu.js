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
      const child = menus[parents.length]
      child.hidePopover()
      if (child.classList.contains('single-pane')) {
        for (let i = parents.length - 1; i >= 0; i--) {
          menus[i].classList.remove('covered')
          if (menus[i].classList.contains('single-pane')) break
        }
      }
      parents.pop().setAttribute('aria-expanded', 'false')
    }
  }

  function close() {
    closeFrom(1)
    root.hidePopover()
  }

  function fitWidth(menu) {
    menu.style.width = ''
    menu.style.width = Math.ceil(menu.getBoundingClientRect().width) + 'px'
  }

  function place(menu, x, y, parent, hover = false) {
    menu.style.left = menu.style.top = '0px'
    menu.showPopover()
    fitWidth(menu)
    if (parent) {
      const depth = menus.indexOf(menu)
      const visible = menus.slice(0, depth).filter(node => !node.classList.contains('covered'))
      const left = Math.min(...visible.map(node => node.offsetLeft))
      const right = Math.max(...visible.map(node => node.offsetLeft + node.offsetWidth))
      const width = menu.offsetWidth
      const roomRight = innerWidth - right
      const useLeft = parent.offsetLeft === left && (visible.length > 1 || left > roomRight)
      const shift = useLeft ? Math.max(0, width - left) : Math.min(0, roomRight - width)
      if (right - left + width > innerWidth) {
        // A click drills into a single pane. Hover alone must not hide the parent.
        if (hover) {
          menu.hidePopover()
          return false
        }
        const source = parents[depth - 1]
        const back = button('‹  ' + source.firstChild.textContent)
        back.className = 'menu-back'
        back.onclick = () => {
          closeFrom(depth)
          source.focus({ preventScroll: true })
        }
        menu.prepend(back)
        fitWidth(menu)
        menu.classList.add('single-pane')
        x = parent.offsetLeft
        y = parent.offsetTop
        for (const node of visible) node.classList.add('covered')
      } else {
        for (const node of visible) node.style.left = node.offsetLeft + shift + 'px'
        x = (useLeft ? left - width : right) + shift
      }
    }
    menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px'
    menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px'
    if (menu.classList.contains('single-pane')) menu.querySelector('.menu-back').focus({ preventScroll: true })
    menu.scrollTop = 0
    return true
  }
  function button(label, key) {
    const row = document.createElement('button')
    row.role = 'menuitem'
    const text = document.createElement('span')
    text.textContent = label
    text.onpointerenter = () => {
      if (text.scrollWidth > text.clientWidth) text.title = label
    }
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
    menu.classList.remove('single-pane', 'covered')
    menu.replaceChildren()
    for (const entry of entries) {
      if (entry === null) {
        menu.append(document.createElement('hr'))
        continue
      }
      const row = button(entry.label, entry.children ? '›' : entry.key)
      row.disabled = Boolean(entry.disabled)
      menu.append(row)
      if (entry.children) {
        row.setAttribute('aria-haspopup', 'menu')
        row.setAttribute('aria-expanded', 'false')
        row.onpointerenter = row.onclick = event => {
          if (row.disabled) return closeFrom(depth + 1)
          if (parents[depth] === row) return
          closeFrom(depth + 1)
          parents.push(row)
          row.setAttribute('aria-expanded', 'true')
          const child = render(depth + 1, entry.children, execute)
          if (!place(child, 0, row.getBoundingClientRect().top - 5, menu, event.type === 'pointerenter')) {
            parents.pop()
            row.setAttribute('aria-expanded', 'false')
          }
        }
      } else {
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
    render(0, groups, execute)
    place(root, event.clientX, event.clientY)
    root.querySelector('button:enabled')?.focus({ preventScroll: true })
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
      if (menu === root && next?.hasAttribute('aria-haspopup')) next.dispatchEvent(new Event('pointerenter'))
    } else if (row?.hasAttribute('aria-haspopup')) {
      row.click()
      menus[depth + 1].querySelector('button:enabled:not(.menu-back)')?.focus()
    } else if (event.key === 'Enter') row?.click()
  }, true)
  return { open, close }
})()
