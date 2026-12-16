const fs = require('node:fs')
const path = require('node:path')
const { version } = require('../../package.json')

// Add a bilingual <version>.json alongside template.md for each release.
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8')
const changes = JSON.parse(read(version + '.json'))
let notes = read('template.md')
for (const language of ['ko', 'en']) {
  const entries = changes[language]
  if (!Array.isArray(entries) || !entries.length) throw new Error('Missing release notes for ' + language)
  const list = entries.map(([title, description]) => {
    if (!title.trim() || !description.trim()) throw new Error('Incomplete release note')
    return '- **' + title + '** — ' + description
  })
  notes = notes.replace('{{' + language + '}}', () => list.join('\n'))
}
fs.writeFileSync(process.argv[2], notes)
