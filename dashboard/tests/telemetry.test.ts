import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyMessage, emptyDevice, filterHistory, parseMessage } from '../src/telemetry.ts'

test('flat topics accept firmware payload; malformed or cross-device messages are rejected', () => {
  for (const raw of ['null', '[]', '{', '{"device_id":12}', '{"device_id":"../x"}']) assert.equal(parseMessage('mbg/sensor', raw), null)
  assert.equal(parseMessage('mbg/OTHER/status', '{"device_id":"MBG-001"}'), null)
  assert.equal(parseMessage('mbg/chamber/1/telemetry', '{"device_id":"MBG-001"}'), null)
  assert.equal(parseMessage('mbg/sensor', '{"device_id":"MBG-001"}')?.id, 'MBG-001')
})

test('sensor zero, negative delta, validation, and heartbeat stay distinct', () => {
  const d = applyMessage(emptyDevice('MBG-001'), 'mbg/sensor', { gas_current: 0, gas_baseline: 150, temp_food: -127, temp_air: 28, humidity: 0, session_state: 'sampling' }, 100)
  assert.equal(d.sensor?.gas, 0)
  assert.equal(d.sensor?.gasDelta, -150)
  assert.equal(d.sensor?.tempFood, null)
  assert.equal(d.sensor?.humidity, 0)
  assert.equal(d.result, null)
  const hb = applyMessage(d, 'mbg/MBG-001/status', { status: 'online', device_name: 'Node 1', free_heap: 180000 }, 200)
  assert.equal(hb.sensor?.receivedAt, 100)
  assert.equal(hb.history.length, 1)
  assert.equal(hb.heartbeat?.receivedAt, 200)
  assert.equal(hb.name, 'Node 1')
  const invalid = applyMessage(d, 'mbg/sensor', { gas_current: '120', humidity: 101 }, 300)
  assert.equal(invalid.history.length, 1)
})

test('classification preserves zero cooked minutes and does not duplicate chart samples', () => {
  const d = applyMessage(emptyDevice('MBG-001'), 'mbg/hasil-ml', { status: 'waspada', gas_current: 450, gas_baseline: 150, minutes_since_cooked: 0, danger_minutes: 60, probabilities: { aman: 0.2, waspada: 0.7, basi: 0.1 } }, 100)
  assert.equal(d.result?.status, 'WASPADA')
  assert.deepEqual(d.result?.probabilities, [20, 70, 10])
  assert.equal(d.result?.cooked, 0)
  assert.equal(d.history.length, 0)
  const bad = applyMessage(d, 'mbg/hasil-ml', { status: 'AMAN', probabilities: { aman: 2, waspada: 0, basi: 0 } }, 200)
  assert.equal(bad.result?.probabilities, null)
})

test('history is bounded and range filter uses received wall time, not firmware millis', () => {
  let d = emptyDevice('MBG-001')
  for (let i = 0; i < 1450; i++) d = applyMessage(d, 'mbg/sensor', { gas_current: i }, i * 5000)
  assert.equal(d.history.length, 1440)
  assert.equal(d.history[0].gas, 10)
  assert.equal(filterHistory(d.history, '30mnt', 1449 * 5000).length, 361)
  assert.equal(filterHistory(d.history, 'semua', 1449 * 5000).length, 1440)
})
