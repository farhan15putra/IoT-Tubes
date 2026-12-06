import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, Bell, ChefHat, Leaf, Moon, Radio, Sun, Thermometer, Waves, Wind } from 'lucide-react'
import mqtt from 'mqtt'
import gsap from 'gsap'
import './App.css'

const mockData = {
  '30mnt': { status: 'AMAN', food: 'Ayam panggang', session: 'CH-2408-17', cooked: '2j 18m', danger: 86, gas: 184, gasDelta: 12.4, tempFood: 31.8, tempAir: 28.4, humidity: 62.1, tvoc: 148, probs: [92, 6, 2], bars: [42,58,46,65,54,72,61,84,76,92] },
  '2jam': { status: 'WASPADA', food: 'Ayam panggang', session: 'CH-2408-17', cooked: '2j 45m', danger: 145, gas: 198, gasDelta: 8.2, tempFood: 33.2, tempAir: 29.1, humidity: 58.4, tvoc: 162, probs: [65, 28, 7], bars: [35,42,38,51,45,58,52,68,61,75] },
  'semua': { status: 'AMAN', food: 'Ayam panggang', session: 'CH-2408-17', cooked: '3j 20m', danger: 62, gas: 176, gasDelta: 5.1, tempFood: 30.5, tempAir: 27.8, humidity: 64.3, tvoc: 141, probs: [88, 10, 2], bars: [38,45,41,52,48,61,54,72,65,88] }
}

const chartTimes = ['19:22', '19:27', '19:32', '19:37', '19:42', '19:47', '19:52', '19:57', '20:02', '20:07']

export default function App() {
  const [dark, setDark] = useState(false)
  const [trend, setTrend] = useState(false)
  const [range, setRange] = useState('30mnt')
  const [chartType, setChartType] = useState('Gas')
  const [hover, setHover] = useState<number | null>(null)
  const [liveData, setLiveData] = useState<typeof mockData['30mnt'] | null>(null)
  const [connection, setConnection] = useState('Menghubungkan')
  const [lastUpdate, setLastUpdate] = useState('Data mock')
  const root = useRef<HTMLDivElement>(null)
  const data = liveData ?? mockData[range as keyof typeof mockData]

  useEffect(() => {
    const client = mqtt.connect('ws://127.0.0.1:9001', { reconnectPeriod: 3000, connectTimeout: 5000 })
    client.on('connect', () => { setConnection('Terhubung'); client.subscribe('mbg/chamber/+/telemetry'); client.subscribe('mbg/chamber/+/prediction') })
    client.on('reconnect', () => setConnection('Menghubungkan'))
    client.on('offline', () => setConnection('Terputus'))
    client.on('error', () => setConnection('Terputus'))
    client.on('message', (topic, raw) => {
      try {
        const p = JSON.parse(raw.toString())
        setLastUpdate(`Update ${new Date().toLocaleTimeString('id-ID')}`)
        setLiveData(current => {
          const base = current ?? mockData['30mnt']
          if (topic.endsWith('/prediction')) {
            const probs = p.probabilities ?? {}
            return { ...base, status: String(p.status ?? base.status).toUpperCase(), danger: Number(p.danger_minutes ?? base.danger), probs: [Number(probs.aman ?? 0) * 100, Number(probs.waspada ?? 0) * 100, Number(probs.basi ?? 0) * 100] }
          }
          const gas = Number(p.gas ?? base.gas)
          return { ...base, gas, gasDelta: gas - Number(p.gas_baseline ?? 0), tempFood: Number(p.temp_food ?? base.tempFood), tempAir: Number(p.temp_air ?? base.tempAir), humidity: Number(p.humidity ?? base.humidity), tvoc: Number(p.tvoc ?? base.tvoc), session: p.device_id ?? base.session, food: p.food_type ?? base.food, cooked: p.minutes_since_cooked ? `${Math.floor(p.minutes_since_cooked / 60)}j ${Math.floor(p.minutes_since_cooked % 60)}m` : base.cooked, bars: [...base.bars.slice(1), Math.min(100, Math.max(5, gas / 2))] }
        })
      } catch { /* Ignore malformed MQTT payload. */ }
    })
    return () => { client.end(true) }
  }, [])

  useEffect(() => {
    const ctx = gsap.context(() => gsap.from('.animate-in', { y: 24, opacity: 0, scale: .98, duration: .6, stagger: .06, ease: 'power3.out' }), root)
    return () => ctx.revert()
  }, [trend, range])

  return <div ref={root} className={dark ? 'app dark' : 'app'}>
    <aside className="rail">
      <div className="brand">M<span>BG</span></div>
      <button className={!trend ? 'rail-btn active' : 'rail-btn'} onClick={() => setTrend(false)}><Radio />Live</button>
      <button className={trend ? 'rail-btn active' : 'rail-btn'} onClick={() => setTrend(true)}><Activity />Tren</button>
      <button className="rail-btn theme" onClick={() => setDark(!dark)}>{dark ? <Sun /> : <Moon />}Tema</button>
    </aside>
    <main className="panel">
      <header>
        <div>
          <div className="eyebrow">MBG / CHAMBER 01 <i className="live-dot" /> LIVE</div>
          <h1><em>Chamber</em> Monitor <span className="tiny-badge"><ChefHat size={14} /></span></h1>
        </div>
        <div className="toolbar">
          <span className="connection"><i />{connection}</span>
          <span className="date">{lastUpdate}</span>
          <div className="seg">
            <button className={range === '30mnt' ? 'selected' : ''} onClick={() => setRange('30mnt')}>30 mnt</button>
            <button className={range === '2jam' ? 'selected' : ''} onClick={() => setRange('2jam')}>2 jam</button>
            <button className={range === 'semua' ? 'selected' : ''} onClick={() => setRange('semua')}>Semua</button>
          </div>
          <button className="icon-btn"><Bell size={17} /></button>
        </div>
      </header>
      {trend ? <Trend /> : <Live data={data} chartType={chartType} setChartType={setChartType} hover={hover} setHover={setHover} />}
    </main>
    <nav className="bottom-nav">
      <button className={!trend ? 'active' : ''} onClick={() => setTrend(false)}><Radio />Live</button>
      <button className={trend ? 'active' : ''} onClick={() => setTrend(true)}><Activity />Tren</button>
    </nav>
  </div>
}

function Live({data, chartType, setChartType, hover, setHover}: any) {
  return <>
    <section className="bento">
      <article className="hero-card animate-in">
        <div className="card-label">STATUS SAAT INI</div>
        <div className="status-line">
          <span className="status-light" aria-label={`Indikator status ${data.status}`} />
          <strong>{data.status}</strong>
        </div>
        <p>Kondisi makanan berada dalam batas aman.</p>
        <div className="probs">
          {['Aman','Waspada','Basi'].map((x,i)=>
            <div key={x}>
              <div className="prob-head"><span>{x}</span><b>{data.probs[i]}%</b></div>
              <div className="prob-track"><i style={{width:`${data.probs[i]}%`}} /></div>
            </div>
          )}
        </div>
        <div className="hero-info">
          <div><small>JENIS MAKANAN</small><b>{data.food}</b></div>
          <div><small>SESI</small><b>{data.session}</b></div>
          <div><small>SEJAK DIMASAK</small><b>{data.cooked}</b></div>
        </div>
        <div className="chips">
          <span>Kalibrasi selesai</span>
          <span>Tidak ada override</span>
        </div>
      </article>

      <article className="chart-card animate-in">
        <div className="card-top">
          <div className="card-label">
            <Waves size={15}/> SENSOR STREAM
            <h2>{data.gas} <small>ppm</small> <span>+{data.gasDelta}%</span></h2>
          </div>
          <div className="seg">
            <button className={chartType === 'Gas' ? 'selected' : ''} onClick={() => setChartType('Gas')}>Gas</button>
            <button className={chartType === 'Suhu' ? 'selected' : ''} onClick={() => setChartType('Suhu')}>Suhu</button>
            <button className={chartType === 'Lembap' ? 'selected' : ''} onClick={() => setChartType('Lembap')}>Lembap</button>
          </div>
        </div>

        <div className="bar-chart">
          {data.bars.map((v:number, i:number) => (
            <div
              key={i}
              className={`bar ${i===9?'latest':''} ${hover===i?'hovered':''}`}
              style={{height:`${v}%`}}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {i===9 && <b>{data.gas}</b>}
              {hover === i && <div className="tooltip">{chartTimes[i]}<br/>{v}%</div>}
            </div>
          ))}
        </div>

        <div className="chart-foot">
          <span>{chartTimes[0]}</span>
          <span>{chartTimes[9]} · sekarang</span>
        </div>
      </article>

      <article className="timer-card animate-in">
        <div className="card-label"><Thermometer size={15}/> DANGER TIMER</div>
        <div className="ring"><strong>{data.danger}</strong><small>/ 240 min</small></div>
        <b>Dalam batas aman</b>
        <span className="muted">Zona bahaya kumulatif hari ini</span>
      </article>

      <Metric icon={<Thermometer/>} label="Suhu makanan" value={data.tempFood} unit="C" delta="-0.8 C"/>
      <Metric icon={<Wind/>} label="Suhu udara" value={data.tempAir} unit="C" delta="+0.2 C"/>
      <Metric icon={<Waves/>} label="Kelembapan" value={data.humidity} unit="%" delta="+1.4%"/>
      <Metric icon={<Activity/>} label="Gas delta" value={data.gasDelta} unit="ppm" delta="+3.2"/>
      <Metric icon={<Leaf/>} label="TVOC" value={data.tvoc} unit="ppb" delta="+8"/>

      <article className="phase-card animate-in">
        <div className="card-label"><Radio size={15}/> FASE PROSES</div>
        <div className="phase-icon">●</div>
        <strong>Sampling</strong>
        <span className="muted">Membaca sensor chamber</span>
      </article>
    </section>
    <footer>Peringatan dini, bukan pengganti uji laboratorium.</footer>
  </>
}

function Metric({icon,label,value,unit,delta}:{icon:ReactNode;label:string;value:number;unit:string;delta:string}) {
  return <article className="metric-card animate-in">
    <div className="metric-label">{icon}{label}</div>
    <div className="metric-value">{value} <small>{unit}</small></div>
    <span className="delta">{delta}</span>
  </article>
}

function Trend() {
  return <section className="trend-view animate-in">
    <div className="eyebrow">RIWAYAT SESI</div>
    <h2>Tren chamber</h2>
    <article className="trend-card">
      <div className="trend-bars">
        {[32,38,44,40,52,48,64,58,72,69,81,76,88,82].map((v,i)=>
          <i key={i} style={{height:`${v}%`}} onMouseEnter={(e)=>{e.currentTarget.style.opacity='1'}} onMouseLeave={(e)=>{e.currentTarget.style.opacity='0.8'}} />
        )}
      </div>
      <div className="chart-foot">
        <span>18:00</span>
        <span>19:52 · sekarang</span>
      </div>
    </article>
  </section>
}
