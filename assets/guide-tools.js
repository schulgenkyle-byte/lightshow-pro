// Pair filenames and inspect sizes in memory. Never open the files or submit a form.
(() => {
  const panel = document.getElementById('usb-checker')
  if (!panel) return
  const input = panel.querySelector('#usb-files')
  const choose = panel.querySelector('#choose-usb-files')
  const clear = panel.querySelector('#clear-usb-files')
  const result = panel.querySelector('#usb-result')

  function check(files) {
    const groups = new Map()
    const issues = []
    const matches = []
    for (const file of files) {
      const match = /^(.+)\.(fseq|wav|mp3)$/i.exec(file.name)
      if (!match || !match[1].trim()) {
        issues.push(/\.zip$/i.test(file.name)
          ? file.name + ' — Extract the archive, then choose the files inside LightShow.'
          : file.name + ' — Choose only .fseq, .wav and .mp3 show files.')
        continue
      }
      const [, name, extension] = match
      const key = name.toLowerCase()
      if (!groups.has(key)) groups.set(key, {name, audio: [], sequence: [], empty: false, mixed: false})
      const group = groups.get(key)
      if (name !== group.name) group.mixed = true
      if (!file.size) {
        group.empty = true
        issues.push(file.name + ' — Empty file. Copy a complete export and try again.')
      }
      group[extension.toLowerCase() === 'fseq' ? 'sequence' : 'audio'].push(file.name)
    }
    for (const group of groups.values()) {
      const {name, audio, sequence, mixed, empty} = group
      const issuesBefore = issues.length
      if (mixed) issues.push(name + ' — Use matching capitalization for both filenames.')
      if (!sequence.length) issues.push(name + ' — Add the matching .fseq sequence.')
      if (sequence.length > 1) issues.push(name + ' — Keep only one .fseq for this name.')
      if (!audio.length) issues.push(name + ' — Add a matching .wav or .mp3 recording.')
      if (audio.length > 1) issues.push(name + ' — Choose just one .wav or .mp3 for this sequence.')
      if (!empty && issuesBefore === issues.length) matches.push(sequence[0] + ' + ' + audio[0])
    }
    return {issues, matches}
  }

  function show(title, items) {
    if (!items.length) return
    const heading = document.createElement('p')
    heading.style.cssText = 'font-weight:650;color:#fff;margin:18px 0 6px;font-size:16px'
    heading.textContent = title
    result.append(heading)
    for (const text of items.slice(0, 12)) {
      const line = document.createElement('p')
      line.textContent = text
      line.style.cssText = 'margin:5px 0;color:#dbdbe0;font-size:15px;line-height:1.5'
      result.append(line)
    }
    if (items.length > 12) {
      const extra = document.createElement('p')
      extra.textContent = 'Showing the first 12 of ' + items.length + '. Select fewer files to see the rest.'
      result.append(extra)
    }
  }

  choose.addEventListener('click', () => input.click())
  input.addEventListener('change', () => {
    if (!input.files.length) return
    const {issues, matches} = check(input.files)
    input.value = ''
    result.replaceChildren()
    show(issues.length === 1 ? '1 item to review' : issues.length + ' items to review', issues)
    show(matches.length === 1 ? '1 matching filename pair' : matches.length + ' matching filename pairs', matches)
    clear.hidden = false
  })
  clear.addEventListener('click', () => {
    result.replaceChildren()
    clear.hidden = true
    choose.focus()
  })
  panel.hidden = false
})()
