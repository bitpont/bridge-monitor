const el = id => document.getElementById(id)
const put = (id, value) => { el(id).textContent = value }
const [partial, refunded] = fixtures
const firstCredit = partial.observations.find(row => row.kind === 'delivery')
const scenarios = {
  partial, refunded,
  delayed: { ...partial, observations: partial.observations.filter(row => row.kind === 'source') },
  delivered: { ...partial, observations: [...partial.observations, {
    ...firstCredit,
    amount: String(BigInt(partial.transfer.destination.amount) - BigInt(firstCredit.amount)),
    txHash: 'delivery-tx-4', eventIndex: 2, observedAtMs: partial.transfer.submittedAtMs + 23 * 60000
  }] }
}
const labels = {
  partial: 'Partial delivery', delayed: 'Delayed transfer', incomplete: 'Source not finalized',
  pending: 'Awaiting delivery', refunded: 'Full refund', delivered: 'Minimum received', review: 'Review required'
}
const pad = number => String(number).padStart(2, '0')
function duration(ms) {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  return pad(minutes) + ':' + pad(seconds % 60) + (ms % 1000 ? '.' + String(ms % 1000).padStart(3, '0') : '')
}
let current, selection, rows, end
const slider = el('clock')

function amount(raw, leg) {
  if (selection === 'custom') return String(raw) + ' units'
  const scale = leg === 'source' ? 6 : 18
  const digits = String(raw).padStart(scale + 1, '0')
  const decimal = digits.slice(-scale).replace(/0+$/, '')
  return digits.slice(0, -scale) + (decimal ? '.' + decimal : '') + (leg === 'source' ? ' A' : ' B')
}

function draw() {
  const elapsed = Number(slider.value)
  const asOfMs = current.transfer.submittedAtMs + elapsed
  const input = {
    transfer: current.transfer,
    observations: current.observations.filter(row => row.observedAtMs <= asOfMs), asOfMs
  }
  const result = monitorBridge(input)
  const { state, delivery, refund, deadlineReached, sourceFinalized } = result
  const original = BigInt(refund.original), returned = BigInt(refund.finalizedAmount)
  const minimum = BigInt(delivery.minimum), credited = BigInt(delivery.finalizedAmount)
  const refundPath = returned !== 0n && state !== 'review'
  const remaining = refundPath ? original - returned : minimum - credited
  const reached = deadlineReached ? 'The alert threshold was reached.' : 'The alert threshold is still ahead.'
  const output = {
    incomplete: ['Awaiting evidence', 'Check the original source receipt. A missing confirmation does not establish a failed transfer.'],
    pending: ['In progress', 'The source is finalized. There is no finalized delivery or refund yet.'],
    delayed: ['Deadline reached', 'No finalized credit or refund was observed. Check the original transfer before taking another action.'],
    refunded: [amount(returned, 'source') + ' returned', 'The observed refund equals the original amount on the source network.'],
    delivered: [amount(credited, 'destination') + ' delivered', 'The finalized destination credits meet or exceed the requested minimum.'],
    partial: [
      amount(remaining, refundPath ? 'source' : 'destination') + ' short',
      (refundPath ? 'The refund is below the amount sent.' : 'The destination received less than the minimum.') + ' ' + reached
    ],
    review: ['Check both legs', 'The evidence conflicts or the refund exceeds the amount sent. Reconcile the original events before proceeding.']
  }
  el('result').dataset.tone = ['delivered', 'refunded'].includes(state) ? 'success' :
    ['incomplete', 'pending'].includes(state) ? 'muted' : 'warning'
  put('verdict', refundPath && state === 'partial' ? 'Partial refund' : labels[state])
  put('difference', output[state][0])
  put('reason', output[state][1])
  put('credit', amount(credited, 'destination'))
  put('refund', amount(returned, 'source'))
  put('anchor', sourceFinalized ? 'Yes' : 'No')
  put('alert', duration(current.transfer.deadlineMs - current.transfer.submittedAtMs) + (deadlineReached ? ' · reached' : ' · ahead'))
  put('elapsed', '+' + duration(elapsed))
  slider.setAttribute('aria-valuetext', duration(elapsed) + ' elapsed, minutes and seconds')
  const numerator = refundPath ? returned : credited
  const denominator = refundPath ? original : minimum
  const percent = (numerator * 10000n + denominator / 2n) / denominator
  put('basis', refundPath ? 'Refunded share of source' : 'Share of minimum received')
  const ratio = String(percent).padStart(3, '0')
  const formatted = numerator < denominator && percent === 10000n ? '<100%' :
    (numerator > 0n && percent === 0n ? '<0.01%' : ratio.slice(0, -2) + '.' + ratio.slice(-2) + '%')
  put('ratio', state === 'review' ? '—' : formatted)
  el('fill').style.width = (state === 'review' ? 0 : Number(percent > 10000n ? 10000n : percent) / 100) + '%'
  put('receipt', JSON.stringify({ result, input }, null, 2))
  for (const [index, row] of rows.entries()) {
    const seen = row.at <= elapsed
    row.item.classList.toggle('seen', seen)
    row.button.setAttribute('aria-current', seen && (!rows[index + 1] || rows[index + 1].at > elapsed) ? 'step' : 'false')
  }
}

function timeline() {
  const { transfer, observations, asOfMs } = current
  end = asOfMs - transfer.submittedAtMs
  slider.max = String(end)
  slider.disabled = end === 0
  slider.value = String(end)
  put('end', duration(end))
  const events = [{ at: 0, text: 'Submitted' }]
  for (const row of observations) {
    const name = row.kind === 'source' ? 'Source' :
      amount(row.amount, row.kind === 'refund' ? 'source' : 'destination') + (row.kind === 'refund' ? ' refund' : ' delivery')
    events.push({ at: row.observedAtMs - transfer.submittedAtMs, text: name + (row.finalized ? ' finalized' : ' observed') })
  }
  if (transfer.deadlineMs <= asOfMs) {
    events.push({ at: transfer.deadlineMs - transfer.submittedAtMs, text: 'Alert threshold', alert: true })
  }
  events.push({ at: end, text: 'End of snapshot' })
  el('events').replaceChildren()
  rows = events.sort((a, b) => a.at - b.at).map(event => {
    const item = document.createElement('li')
    if (event.alert) item.className = 'alert'
    const button = document.createElement('button')
    const stamp = document.createElement('span')
    stamp.textContent = duration(event.at)
    button.append(stamp, event.text)
    button.onclick = () => { slider.value = String(event.at); draw() }
    item.append(button)
    el('events').append(item)
    return { ...event, item, button }
  })
}
function mode(name) {
  for (const button of document.querySelectorAll('nav button')) {
    button.setAttribute('aria-pressed', String(button.id === name))
  }
}
function select(name, data = scenarios[name]) {
  current = data
  selection = name
  mode(name)
  el('workspace').hidden = false
  el('editor').hidden = true
  el('payload').value = ''
  put('origin', amount(current.transfer.source.amount, 'source'))
  put('minimum', amount(current.transfer.destination.amount, 'destination'))
  put('source', name === 'custom' ?
    'Custom transfer. Amounts use each token’s own base units. Inspect the calculation for network and asset identifiers.' :
    'Synthetic examples. Token A has 6 decimals and Token B has 18. The two assets are counted separately. The delayed and delivered examples vary the partial transfer’s observations.')
  timeline()
  draw()
}
slider.oninput = draw
slider.onkeydown = event => {
  const direction = { ArrowRight: 1, ArrowUp: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
  if (!direction) return
  event.preventDefault()
  const step = Math.min(60000, Math.max(1, Math.floor(end / 30)))
  slider.value = String(Math.max(0, Math.min(end, Number(slider.value) + direction * step)))
  draw()
}
for (const name of Object.keys(scenarios)) el(name).onclick = () => select(name)
el('custom').onclick = () => {
  if (!el('editor').hidden) return
  mode('custom')
  el('workspace').hidden = true
  el('editor').hidden = false
  el('payload').value = JSON.stringify(current, null, 2)
  put('problem', '')
  el('payload').focus()
}
el('cancel').onclick = () => select(selection, current)
el('apply').onclick = () => {
  try {
    const text = el('payload').value
    if (text.length > 200000) throw Error('Use an input under 200,000 characters.')
    const raw = JSON.parse(text)
    if (!raw?.transfer || !Array.isArray(raw.observations)) throw Error('Include a transfer and an observations array.')
    if (raw.observations.length > 200) throw Error('Use the library directly for more than 200 observations.')
    const pick = (record, keys) => Object.fromEntries(keys.map(key => [key, record?.[key]]))
    const legKeys = ['network', 'token', 'account', 'amount']
    const data = {
      transfer: {
        ...pick(raw.transfer, ['id', 'submittedAtMs', 'deadlineMs']),
        source: pick(raw.transfer.source, [...legKeys, 'txHash']),
        destination: pick(raw.transfer.destination, legKeys)
      },
      observations: raw.observations.map(row => pick(row, [
        ...legKeys, 'kind', 'transferId', 'sourceTxHash', 'txHash', 'eventIndex', 'finalized', 'observedAtMs'
      ])),
      asOfMs: raw.asOfMs
    }
    monitorBridge(data)
    if (data.asOfMs - data.transfer.submittedAtMs > 31536000000) throw Error('Use the library directly for timelines longer than a year.')
    select('custom', data)
  } catch (error) {
    put('problem', error instanceof SyntaxError ? 'Check that the transfer is valid JSON.' : error.message)
  }
}
select('partial')
