import { readFileSync, writeFileSync } from 'node:fs'

const load = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const fixtures = ['partial', 'refunded'].map(name => JSON.parse(load('examples/' + name + '.json')))
const library = load('index.mjs').replace(/^export (?=(?:function|const|class) )/gm, '')
const script = [
  library, ';(() => {',
  'const fixtures = ' + JSON.stringify(fixtures).replaceAll('<', '\\u003c') + ';',
  load('demo/app.js'), '})();'
].join('\n')
if (/<\/script/i.test(script) || /^export |^import /m.test(script)) throw Error('Expected self-contained script')
const output = load('demo/layout.html')
  .replace('/*LICENSE*/', () => load('LICENSE').trim())
  .replace('/*OFFLINE_CODE*/', () => script)
const name = 'Bitpont-Bridge-Monitor.html'
if (process.argv.includes('--check')) {
  if (load(name) !== output) throw Error('Rebuild with node demo/build.mjs')
} else writeFileSync(new URL('../' + name, import.meta.url), output)
