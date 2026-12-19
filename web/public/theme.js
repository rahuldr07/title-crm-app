;(function () {
  var data = globalThis.document.documentElement.dataset
  try {
    var read = {}
    try {
      var raw = globalThis.localStorage.getItem('titlecrm.theme')
      read = (raw === 'dark' ? { mode: 'night' } : raw === 'light' ? { mode: 'day' } : JSON.parse(raw)) || {}
    } catch {
      read = {}
    }
    data.ui = read.ui === 'main' ? 'main' : 'reference'
    if (data.ui === 'reference') globalThis.document.write('<link rel="stylesheet" id="ui-reference" href="/reference.css">')
    var dark = read.mode === 'night' || (read.mode !== 'day' && globalThis.matchMedia('(prefers-color-scheme: dark)').matches)
    if (dark) data.theme = ['mocha', 'lamplight', 'contrast-night'].indexOf(read.night) < 0 ? 'night' : read.night
    else data.theme = ['sky', 'slate', 'lavender', 'mint', 'paper', 'contrast'].indexOf(read.day) < 0 ? 'day' : read.day
    if (read.text === 'large') data.text = 'large'
    if (read.density !== 'comfortable') data.density = 'compact'
  } catch {
    data.theme = 'day'
    data.ui = 'reference'
    globalThis.document.write('<link rel="stylesheet" id="ui-reference" href="/reference.css">')
    data.density = 'compact'
  }
})()
