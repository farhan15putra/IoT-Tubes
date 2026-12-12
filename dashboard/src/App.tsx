import { useEffect, useId, useState, type PointerEvent, type ReactNode } from 'react'
import { Activity, ArrowDownToLine, ArrowUpRight, Check, ChevronDown, CircleHelp, Clock3, Cpu, Droplets, LayoutGrid, Moon, Radio, ShieldCheck, Sun, Thermometer, Wind, Wifi, WifiOff } from 'lucide-react'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion'
import mqtt from 'mqtt'
import { brokerOptions, brokerUrl } from './mqtt-config'
import { applyMessage, emptyDevice, filterHistory, parseMessage, type Device } from './telemetry'
import './App.css'

const phases: Record<string, [string, string]> = {
  idle: ['Siap', 'Menunggu tombol pada perangkat'], purge: ['Purge', 'Pembersihan awal chamber'],
  sampling: ['Sampling', 'Pembacaan sensor berlangsung'], clean: ['Pembersihan', 'Pembersihan akhir chamber'], result: ['Hasil', 'Pengujian selesai'],
}
const statusDescriptions: Record<string, string> = {
  AMAN: 'Model mengklasifikasikan Aman. Bukan jaminan keamanan pangan.',
  WASPADA: 'Model mengklasifikasikan Waspada. Perlu pemeriksaan lanjutan.',
  BASI: 'Model mengklasifikasikan Basi. Perlu pemeriksaan lanjutan.',
}
const format = (value: number | null | undefined, digits = 0) => value == null ? '−' : value.toLocaleString('id-ID', { maximumFractionDigits: digits })
const time = (value: number | null | undefined) => value == null ? 'Belum ada data' : new Date(value).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const duration = (minutes: number | null | undefined) => minutes == null ? 'Belum tersedia' : `${Math.floor(minutes / 60)}j ${Math.floor(minutes % 60)}m`
const ease = [0.23, 1, 0.32, 1] as const

export default function App() {
  const [dark, setDark] = useState(false)
  const [view, setView] = useState('overview')
  const [devices, setDevices] = useState<Record<string, Device>>({})
  const [selected, setSelected] = useState('')
  const [connection, setConnection] = useState('Menghubungkan')
  const [messageError, setMessageError] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [help, setHelp] = useState(false)
  const reduce = useReducedMotion()
  const device = devices[selected] ?? Object.values(devices)[0]
  const sensor = device?.sensor
  const result = device?.result
  const heartbeat = device?.heartbeat
  const heartbeatFresh = heartbeat && now - heartbeat.receivedAt < 90_000 && heartbeat.status === 'online'
  const phase = device?.phase ? phases[device.phase] : null
  const brokerOnline = connection === 'Terhubung'
  const enter = (delay = 0) => ({ initial: { opacity: 0.4, y: reduce ? 0 : 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, delay: reduce ? 0 : delay, ease } })

  useEffect(() => {
    const client = mqtt.connect(brokerUrl, brokerOptions)
    client.on('connect', () => {
      setConnection('Terhubung')
      client.subscribe('mbg/sensor')
      client.subscribe('mbg/hasil-ml')
      client.subscribe('mbg/+/status')
    })
    client.on('reconnect', () => setConnection('Menghubungkan'))
    client.on('offline', () => setConnection('Terputus'))
    client.on('error', () => setConnection('Terputus'))
    client.on('message', (topic, raw) => {
      const message = parseMessage(topic, raw.toString())
      if (!message) { setMessageError(true); return }
      setMessageError(false)
      setDevices(current => ({ ...current, [message.id]: applyMessage(Object.hasOwn(current, message.id) ? current[message.id] : emptyDevice(message.id), topic, message.payload, Date.now()) }))
    })
    return () => { client.end(true) }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(timer)
  }, [])

  function exportData() {
    if (!device?.history.length) return
    const rows = device.history.map(s => [new Date(s.receivedAt).toISOString(), device.id, s.gas, s.baseline, s.gasDelta, s.tempFood, s.tempAir, s.humidity].join(','))
    const url = URL.createObjectURL(new Blob([['received_at,device_id,voc_adc,baseline_adc,delta_adc,temp_food_c,temp_air_c,humidity_pct', ...rows].join('\n')], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${device.id}-sensor.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return <MotionConfig reducedMotion="user"><div className={`app${dark ? ' dark' : ''}`}>
    <div className="workspace">
      <a className="skip-link" href="#content">Lewati navigasi</a>
      <header className="topbar">
        <a className="brand" href="#content" aria-label="MBG Monitor, halaman utama"><span className="brand-symbol"><Radio size={25} /></span><span>MBG<span className="brand-light"> Monitor</span></span></a>
        <nav className="primary-nav" aria-label="Navigasi utama">
          {([['overview', 'Ringkasan'], ['history', 'Tren sensor'], ['device', 'Perangkat']] as const).map(([key, label]) => <button key={key} aria-current={view === key ? 'page' : undefined} className={view === key ? 'active' : ''} onClick={() => setView(key)}>{label}</button>)}
        </nav>
        <div className="top-actions">
          <span className={`broker-badge ${brokerOnline ? 'connected' : ''}`} role="status">{brokerOnline ? <Wifi size={16} /> : <WifiOff size={16} />}<span>{brokerOnline ? 'Broker terhubung' : `Broker ${connection.toLowerCase()}`}</span></span>
          <button className="icon-button" aria-label="Tentang data dashboard" aria-expanded={help} aria-controls="data-help" onClick={() => setHelp(!help)}><CircleHelp size={21} /></button>
        </div>
        <label className="device-picker"><span className="device-avatar"><Cpu size={20} /></span><span><small>Perangkat aktif</small><select aria-label="Pilih perangkat" value={device?.id ?? ''} onChange={e => setSelected(e.target.value)}>{Object.keys(devices).length === 0 ? <option value="">Menunggu perangkat</option> : Object.values(devices).map(d => <option key={d.id} value={d.id}>{d.id}</option>)}</select></span><ChevronDown size={16} /></label>
      </header>

      <div className="body-layout">
        <aside className="side-rail" aria-label="Tampilan">
          <div className="theme-switch"><button aria-label="Tema terang" aria-pressed={!dark} className={!dark ? 'active' : ''} onClick={() => setDark(false)}><Sun size={21}/></button><button aria-label="Tema gelap" aria-pressed={dark} className={dark ? 'active' : ''} onClick={() => setDark(true)}><Moon size={20}/></button></div>
          <nav className="rail-nav" aria-label="Navigasi cepat">{[{ id: 'overview', label: 'Ringkasan', icon: <LayoutGrid/> }, { id: 'history', label: 'Tren sensor', icon: <Activity/> }, { id: 'device', label: 'Perangkat', icon: <Cpu/> }].map(item => <button key={item.id} className={view === item.id ? 'active' : ''} aria-label={item.label} aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)}>{item.icon}</button>)}</nav>
          <span className="rail-caption">MBG / IoT</span>
        </aside>

        <main id="content" tabIndex={-1}>
          <motion.div className="page-heading" {...enter()}>
            <div><h1>{view === 'history' ? 'Setiap perubahan, tercatat.' : view === 'device' ? 'Kenali perangkatmu.' : 'Pantau makananmu.'}</h1><p>{view === 'history' ? 'Telusuri respons VOC, suhu, dan kelembapan selama pengujian.' : view === 'device' ? 'Status koneksi dan diagnostik dari heartbeat perangkat.' : 'Kondisi chamber, pembacaan sensor, dan hasil pengujian dalam satu tempat.'}</p></div>
            <div className="heading-meta"><span className="date-label">{new Date(now).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span><span><Clock3 size={14}/> Sensor terakhir: {time(sensor?.receivedAt)}</span></div>
          </motion.div>

          <AnimatePresence>{help && <motion.div id="data-help" className="notice help-notice" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><CircleHelp size={19}/><p>VOC adalah respons relatif MQ135 dalam ADC, bukan TVOC atau ppm. Hasil berasal dari worker dengan model data sintetis, belum tervalidasi untuk keamanan pangan. Perangkat berawalan SIM adalah simulasi. Timer hanya mencatat interval teramati.</p><button className="text-button" onClick={() => setHelp(false)}>Tutup</button></motion.div>}</AnimatePresence>
          {(!brokerOnline || messageError) && <div className="notice" role="status">{!brokerOnline ? <WifiOff size={18}/> : <CircleHelp size={18}/>}<p>{messageError ? 'Payload tidak valid diabaikan. Periksa format JSON dan device_id pengirim.' : connection === 'Terputus' ? 'Koneksi broker terputus. Mencoba terhubung kembali; data terakhir tetap ditampilkan.' : 'Menghubungkan ke broker lokal. Data sensor muncul setelah perangkat mengirim pesan.'}</p></div>}

          {view === 'overview' && <>
            <div className="overview-grid">
              <motion.section className="surface result-panel" aria-labelledby="result-heading" {...enter(0.04)}>
                <div className="section-top"><h2 id="result-heading">Hasil pengujian terakhir</h2><span className="subtle-label"><ShieldCheck size={15}/> Klasifikasi worker ML</span></div>
                <div className={`result-status ${result?.status.toLowerCase() ?? 'pending'}`}><span className="status-dot"/><strong>{result?.status ?? 'Menunggu hasil'}</strong></div>
                <p className="result-description">{result ? statusDescriptions[result.status] : 'Mulai pengujian melalui tombol pada perangkat. Hasil muncul setelah sampling selesai.'}</p>
                <div className="probability-section"><div className="section-top"><h3>Distribusi klasifikasi</h3><span className="placeholder-label">Model data sintetis</span></div>
                  <div className="probability-bars">{['Aman', 'Waspada', 'Basi'].map((label, i) => <div className="probability-item" key={label}><div><span>{label}</span><strong>{result?.probabilities ? `${format(result.probabilities[i], 1)}%` : 'Belum tersedia'}</strong></div><div className="probability-track"><motion.span className={`probability-fill probability-${i}`} initial={false} animate={{ scaleX: (result?.probabilities?.[i] ?? 0) / 100 }} transition={{ duration: reduce ? 0 : 0.25, ease }}/></div></div>)}</div>
                </div>
                <div className="phase-summary"><span className="phase-symbol"><Activity size={21}/></span><div><small>Fase terakhir diterima</small><strong>{phase?.[0] ?? 'Belum ada sesi'}</strong><p>{phase?.[1] ?? 'Menunggu data dari perangkat'}</p></div><span className="phase-label">{device?.phase ?? 'standby'}</span></div>
                <div className="result-footer"><span><Clock3 size={14}/> Hasil: {time(result?.receivedAt)}</span><span>Tanpa estimasi keamanan pangan</span></div>
              </motion.section>

              <motion.section className="surface sensors-panel" aria-label="Pembacaan sensor" {...enter(0.08)}>
                <Metric label="Respons VOC" value={sensor?.gas} unit="ADC" source="MQ135 · respons relatif" icon={<Wind/>} accent><span className="metric-note">Δ {sensor?.gasDelta != null && sensor.gasDelta > 0 ? '+' : ''}{format(sensor?.gasDelta)} ADC dari baseline</span></Metric>
                <Metric label="Suhu makanan" value={sensor?.tempFood} unit="°C" source="DS18B20 · probe makanan" icon={<Thermometer/>}/>
                <Metric label="Suhu udara" value={sensor?.tempAir} unit="°C" source="DHT11 · udara chamber" icon={<Sun/>}/>
                <Metric label="Kelembapan" value={sensor?.humidity} unit="% RH" source="DHT11 · kelembapan relatif" icon={<Droplets/>}/>
              </motion.section>
            </div>
            <motion.div {...enter(0.12)}><SensorChart key={device?.id ?? 'empty'} device={device} now={now} onExport={exportData}/></motion.div>
            <div className="detail-grid"><SessionDetails device={device}/><DeviceDetails device={device} fresh={Boolean(heartbeatFresh)} brokerOnline={brokerOnline}/></div>
          </>}
          {view === 'history' && <><SensorChart key={device?.id ?? 'empty'} device={device} now={now} onExport={exportData}/><SessionDetails device={device}/></>}
          {view === 'device' && <DeviceDetails device={device} fresh={Boolean(heartbeatFresh)} brokerOnline={brokerOnline} expanded/>}
          <footer><span><ShieldCheck size={15}/> Peringatan dini, bukan pengganti uji laboratorium.</span><span>MQ135 / DS18B20 / DHT11</span></footer>
        </main>
      </div>
    </div>
  </div></MotionConfig>
}

function Metric({ label, value, unit, source, icon, accent = false, children }: { label: string; value?: number | null; unit: string; source: string; icon: ReactNode; accent?: boolean; children?: ReactNode }) {
  return <article className={`sensor-metric${accent ? ' accent-metric' : ''}`}><div className="metric-top"><h2>{label}</h2><span className="metric-icon">{icon}</span></div><div className="metric-value">{format(value, unit === 'ADC' ? 0 : 1)}<small>{unit}</small></div><p>{source}</p>{children ?? <span className="metric-note">{value == null ? 'Entri sensor belum diterima' : 'Pembacaan terakhir diterima'}</span>}</article>
}

const series = {
  gas: { label: 'VOC', unit: 'ADC', key: 'gas', digits: 0 },
  tempFood: { label: 'Suhu makanan', unit: '°C', key: 'tempFood', digits: 1 },
  tempAir: { label: 'Suhu udara', unit: '°C', key: 'tempAir', digits: 1 },
  humidity: { label: 'Kelembapan', unit: '% RH', key: 'humidity', digits: 1 },
} as const
type SeriesKey = keyof typeof series

function SensorChart({ device, now, onExport }: { device?: Device; now: number; onExport: () => void }) {
  const [metric, setMetric] = useState<SeriesKey>('gas')
  const [range, setRange] = useState('30mnt')
  const [active, setActive] = useState<number | null>(null)
  const reduce = useReducedMotion()
  const gradientId = useId().replace(/:/g, '')
  const config = series[metric]
  const samples = filterHistory(device?.history ?? [], range, now).filter(s => s[config.key] !== null)
  const values = samples.map(s => s[config.key] as number)
  const minValue = values.length ? Math.min(...values) : 0
  const maxValue = values.length ? Math.max(...values) : 1
  const pad = Math.max((maxValue - minValue) * 0.18, metric === 'gas' ? 10 : 1)
  const lower = metric === 'tempFood' || metric === 'tempAir' ? minValue - pad : Math.max(0, minValue - pad)
  const upper = maxValue + pad
  const width = 1000, height = 235
  const firstTime = samples[0]?.receivedAt ?? 0
  const timeSpan = (samples.at(-1)?.receivedAt ?? 0) - firstTime
  const points = samples.map((s, i) => ({ x: timeSpan > 0 ? ((s.receivedAt - firstTime) / timeSpan) * width : width / 2, y: height - ((values[i] - lower) / (upper - lower)) * height }))
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')
  const index = active !== null ? Math.min(active, samples.length - 1) : -1
  const point = points[index]
  const current = values.at(-1)

  function selectSample(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const targetTime = firstTime + Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * timeSpan
    let closest = 0
    samples.forEach((sample, i) => { if (Math.abs(sample.receivedAt - targetTime) < Math.abs(samples[closest].receivedAt - targetTime)) closest = i })
    setActive(closest)
  }

  return <section className="surface chart-panel" aria-labelledby="chart-heading">
    <div className="chart-header"><div><h2 id="chart-heading">Tren pembacaan sensor</h2><p>Data selama halaman ini terbuka. Pilih titik untuk melihat detail.</p></div><button className="export-button" onClick={onExport} disabled={!device?.history.length}><ArrowDownToLine size={16}/> Unduh CSV</button></div>
    <div className="chart-controls"><div className="series-tabs" role="group" aria-label="Jenis sensor">{Object.entries(series).map(([key, item]) => <button key={key} aria-pressed={metric === key} className={metric === key ? 'active' : ''} onClick={() => { setMetric(key as SeriesKey); setActive(null) }}>{item.label}</button>)}</div><div className="range-tabs" role="group" aria-label="Rentang grafik">{[['30mnt', '30 mnt'], ['2jam', '2 jam'], ['semua', 'Semua']].map(([key, label]) => <button key={key} className={range === key ? 'active' : ''} aria-pressed={range === key} onClick={() => { setRange(key); setActive(null) }}>{label}</button>)}</div></div>
    <div className="chart-summary"><span className="chart-current">{format(current, config.digits)} <small>{config.unit}</small></span><span className="chart-legend"><i/>{config.label}<span className="sample-count">{samples.length ? `${samples.length} sampel` : 'Belum ada sampel'}</span></span>{metric === 'gas' && <span className="chart-baseline">Baseline <strong>{format(device?.sensor?.baseline)} ADC</strong></span>}</div>
    {samples.length ? <>
      <div className="chart-layout"><div className="y-labels">{[upper, (upper + lower) / 2, lower].map((v, i) => <span key={i}>{format(v, config.digits)}</span>)}</div>
        <div className="chart-plot" onPointerDown={e => {
          if (e.pointerType !== 'touch') return
          e.preventDefault()
          e.currentTarget.querySelector('input')?.focus({ preventScroll: true })
          selectSample(e)
        }} onPointerMove={selectSample} onPointerLeave={e => { if (e.pointerType !== 'touch') setActive(null) }}>
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2"/><stop offset="100%" stopColor="var(--accent)" stopOpacity="0"/></linearGradient></defs>
            {[0, height / 2, height].map(y => <line key={y} x1="0" x2={width} y1={y} y2={y} className="chart-gridline"/>)}
            <path d={`${line} L ${points.at(-1)!.x} ${height} L ${points[0].x} ${height} Z`} fill={`url(#${gradientId})`}/>
            <motion.path key={`${metric}-${range}`} d={line} fill="none" stroke="var(--accent)" strokeWidth="3" vectorEffect="non-scaling-stroke" initial={{ pathLength: reduce ? 1 : 0.05, opacity: 0.5 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: reduce ? 0 : 0.25, ease }}/>
            {point && <line x1={point.x} x2={point.x} y1="0" y2={height} className="chart-crosshair"/>}
          </svg>
          {points.length === 1 && <span className="single-point" style={{ left: '50%', top: `${points[0].y / height * 100}%` }}/>}
          <input className="chart-scrubber" type="range" min="0" max={Math.max(0, samples.length - 1)} value={index >= 0 ? index : samples.length - 1} aria-label={`Telusuri grafik ${config.label}`} aria-valuetext={`${time(samples[index >= 0 ? index : samples.length - 1]?.receivedAt)}, ${format(values[index >= 0 ? index : samples.length - 1], config.digits)} ${config.unit}`} onChange={e => setActive(Number(e.target.value))} onFocus={() => setActive(current => current ?? samples.length - 1)} onBlur={() => setActive(null)}/>
          {point && <span className="selected-point" style={{ left: `${point.x / width * 100}%`, top: `${point.y / height * 100}%` }}/>}
          <AnimatePresence>{point && <motion.div key="tooltip" className={`chart-tooltip${point.x > width * 0.72 ? ' tooltip-left' : ''}`} style={{ left: `${point.x / width * 100}%` }} initial={{ opacity: 0, y: reduce ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.125, ease }}><span>{time(samples[index]?.receivedAt)}</span><strong>{format(values[index], config.digits)} <small>{config.unit}</small></strong></motion.div>}</AnimatePresence>
        </div>
      </div><div className="x-labels"><span>{time(samples[0].receivedAt)}</span><span>{samples.length > 2 ? time(samples[Math.floor(samples.length / 2)].receivedAt) : ''}</span><span>{samples.length > 1 ? time(samples.at(-1)?.receivedAt) : 'Sampel pertama'}</span></div>
    </> : <div className="chart-empty"><span><Activity size={28}/></span><strong>Belum ada data {config.label.toLowerCase()}</strong><p>{device?.history.length ? 'Tidak ada sampel valid pada rentang ini. Pilih rentang lain.' : 'Grafik terisi saat pesan mbg/sensor diterima dari perangkat.'}</p></div>}
    <div className="chart-footer"><span><Radio size={14}/> mbg/sensor</span><span>Waktu penerimaan browser · maksimal 1.440 sampel</span></div>
  </section>
}

function SessionDetails({ device }: { device?: Device }) {
  return <section className="surface details-panel"><div className="section-top"><h2>Detail pengujian</h2><Clock3 size={19}/></div><dl><div><dt>Jenis makanan</dt><dd>{device?.result?.food ?? 'Belum tersedia'}</dd></div><div><dt>Sejak dimasak</dt><dd>{duration(device?.result?.cooked)}</dd></div><div><dt>Timer dari payload</dt><dd>{device?.result?.danger == null ? 'Belum tersedia' : `${format(device.result.danger)} menit`}</dd></div><div><dt>Baseline VOC</dt><dd>{format(device?.sensor?.baseline)} ADC</dd></div><div><dt>Selisih VOC</dt><dd>{format(device?.sensor?.gasDelta)} ADC</dd></div></dl><p className="detail-note"><CircleHelp size={15}/> Model memakai data sintetis. Timer hanya menghitung interval teramati; riwayat hilang saat worker restart. Bukan pengukuran keamanan pangan.</p></section>
}

function DeviceDetails({ device, fresh, brokerOnline, expanded = false }: { device?: Device; fresh: boolean; brokerOnline: boolean; expanded?: boolean }) {
  const hb = device?.heartbeat
  return <section className={`surface details-panel${expanded ? ' expanded-details' : ''}`}><div className="section-top"><h2>Informasi perangkat</h2><span className={`device-health${fresh && brokerOnline ? ' healthy' : ''}`}>{fresh && brokerOnline ? <Check size={14}/> : <Radio size={14}/>} {fresh && brokerOnline ? 'Heartbeat aktif' : hb ? 'Heartbeat belum diperbarui' : 'Menunggu heartbeat'}</span></div><dl><div><dt>Device ID</dt><dd>{device?.id ?? 'Belum terdeteksi'}</dd></div><div><dt>Nama perangkat</dt><dd>{device?.name ?? 'Belum tersedia'}</dd></div><div><dt>Firmware</dt><dd>{hb?.firmware ?? 'Belum tersedia'}</dd></div><div><dt>Sinyal WiFi</dt><dd>{format(hb?.rssi)} dBm</dd></div><div><dt>Memori tersedia</dt><dd>{hb?.heap == null ? 'Belum tersedia' : `${format(hb.heap / 1024, 1)} KiB`}</dd></div><div><dt>Uptime perangkat</dt><dd>{hb?.uptime == null ? 'Belum tersedia' : duration(hb.uptime / 60_000)}</dd></div></dl>{expanded && <dl className="connection-details"><div><dt>Broker WebSocket</dt><dd>ws://127.0.0.1:9001</dd></div><div><dt>Topic sensor</dt><dd>mbg/sensor</dd></div><div><dt>Topic hasil</dt><dd>mbg/hasil-ml</dd></div><div><dt>Heartbeat terakhir diterima</dt><dd>{time(hb?.receivedAt)}</dd></div></dl>}<p className="detail-note"><ArrowUpRight size={15}/> Heartbeat perangkat tiap 30 detik. Koneksi broker tidak berarti perangkat sedang online; retained heartbeat bisa berasal dari sesi sebelumnya.</p></section>
}
