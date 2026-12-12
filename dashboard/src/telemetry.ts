export type Sample = {
  receivedAt: number
  gas: number | null
  baseline: number | null
  gasDelta: number | null
  tempFood: number | null
  tempAir: number | null
  humidity: number | null
}

export type Device = {
  id: string
  name: string
  phase: string | null
  sensor: Sample | null
  history: Sample[]
  result: {
    status: string
    probabilities: number[] | null
    danger: number | null
    food: string | null
    cooked: number | null
    receivedAt: number
  } | null
  heartbeat: {
    status: string | null
    firmware: string | null
    rssi: number | null
    heap: number | null
    uptime: number | null
    receivedAt: number
  } | null
}

const phases = ['idle', 'purge', 'sampling', 'clean', 'result']
const statuses = ['AMAN', 'WASPADA', 'BASI']
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null
const number = (value: unknown, min = -Infinity, max = Infinity): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null

export function emptyDevice(id: string): Device {
  return { id, name: id, phase: null, sensor: null, history: [], result: null, heartbeat: null }
}

export function parseMessage(topic: string, raw: string): { id: string; payload: Record<string, unknown> } | null {
  const statusTopic = /^mbg\/([^/]+)\/status$/.exec(topic)
  if (topic !== 'mbg/sensor' && topic !== 'mbg/hasil-ml' && !statusTopic) return null
  try {
    const payload: unknown = JSON.parse(raw)
    if (!record(payload)) return null
    const id = text(payload.device_id)
    if (!id || id.length > 64 || !/^[\w-]+$/.test(id) || (statusTopic && statusTopic[1] !== id)) return null
    return { id, payload }
  } catch {
    return null
  }
}

export function applyMessage(device: Device, topic: string, p: Record<string, unknown>, now: number): Device {
  if (topic.endsWith('/status')) {
    return {
      ...device,
      name: text(p.device_name) ?? device.name,
      heartbeat: {
        status: text(p.status), firmware: text(p.firmware_version), rssi: number(p.wifi_rssi, -150, 0),
        heap: number(p.free_heap, 0), uptime: number(p.uptime_ms, 0), receivedAt: now,
      },
    }
  }

  const phase = text(p.session_state)
  if (topic === 'mbg/hasil-ml' && p.inference_state === 'waiting_metadata') {
    return { ...device, result: null }
  }
  const gas = number(p.gas_current, 0, 4095)
  const baseline = number(p.gas_baseline, 0, 4095)
  const sample: Sample = {
    receivedAt: now, gas, baseline,
    gasDelta: number(p.gas_delta, -4095, 4095) ?? (gas !== null && baseline !== null ? gas - baseline : null),
    tempFood: number(p.temp_food, -55, 125), tempAir: number(p.temp_air, -40, 85), humidity: number(p.humidity, 0, 100),
  }
  const hasSensor = [sample.gas, sample.tempFood, sample.tempAir, sample.humidity].some(value => value !== null)
  // ponytail: riwayat hanya di memori, maksimal 1440 sampel; tambah penyimpanan saat riwayat lintas reload dibutuhkan.
  const history = topic === 'mbg/sensor' && hasSensor ? [...device.history.slice(-1439), sample] : device.history
  const next = { ...device, phase: phase && phases.includes(phase) ? phase : device.phase, sensor: hasSensor ? sample : device.sensor, history }
  if (topic !== 'mbg/hasil-ml') return next

  const status = text(p.status)?.toUpperCase()
  if (!status || !statuses.includes(status)) return next
  const rawProbabilities = p.probabilities
  const probabilities = record(rawProbabilities) ? ['aman', 'waspada', 'basi'].map(key => number(rawProbabilities[key], 0, 1)) : []
  const validProbabilities = probabilities.length === 3 && probabilities.every(value => value !== null)
    && Math.abs(probabilities.reduce<number>((sum, value) => sum + (value ?? 0), 0) - 1) < 0.02
  return {
    ...next,
    result: {
      status, probabilities: validProbabilities ? probabilities.map(value => (value ?? 0) * 100) : null,
      danger: number(p.danger_minutes, 0), food: text(p.food_type), cooked: number(p.minutes_since_cooked, 0), receivedAt: now,
    },
  }
}

export function filterHistory(history: Sample[], range: string, now: number): Sample[] {
  const duration = range === '30mnt' ? 30 * 60_000 : range === '2jam' ? 2 * 60 * 60_000 : Infinity
  return history.filter(sample => now - sample.receivedAt <= duration)
}
