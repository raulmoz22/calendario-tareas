import { useEffect, useMemo, useState } from 'react'

const STORAGE_KEY = 'calendario-tareas:v1'
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const DIAS_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const ESTADOS = {
  pendiente: { label: 'Pendiente', className: 'pending' },
  completada: { label: 'Completada', className: 'done' },
  incompleta: { label: 'Incompleta', className: 'missed' },
}

// ---------- utilidades de fecha (todo en hora local) ----------
const pad = (n) => String(n).padStart(2, '0')
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromKey = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Fecha límite de una tarea: la hora indicada o, si no hay, el final del día. */
function deadlineOf(task) {
  const d = fromKey(task.date)
  if (task.time) {
    const [h, min] = task.time.split(':').map(Number)
    d.setHours(h, min, 0, 0)
  } else {
    d.setHours(23, 59, 59, 999)
  }
  return d
}

function statusOf(task, now) {
  if (task.completed) return 'completada'
  return deadlineOf(task) < now ? 'incompleta' : 'pendiente'
}

/** 42 celdas (6 semanas) empezando en lunes. */
function monthGrid(year, month) {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(year, month, 1 - offset)
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

// ---------- hooks ----------
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const id = setInterval(tick, intervalMs)
    // al volver a la app (iOS la congela en segundo plano) recalculamos al momento
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])
  return now
}

/**
 * Zona realmente visible de la pantalla. En iOS el teclado se dibuja encima
 * sin encoger la página, así que usamos visualViewport para colocar la hoja
 * justo por encima del teclado.
 */
function useVisualViewport() {
  const read = () => {
    const vv = window.visualViewport
    if (!vv) return { top: 0, height: window.innerHeight, keyboard: false }
    return {
      top: vv.offsetTop,
      height: vv.height,
      keyboard: window.innerHeight - vv.height > 120,
    }
  }
  const [state, setState] = useState(read)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setState(read())
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return state
}

// ---------- componentes ----------
export default function App() {
  const now = useNow()
  const todayKey = toKey(now)

  const [tasks, setTasks] = useState(loadTasks)
  const [view, setView] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }))
  const [selected, setSelected] = useState(todayKey)
  const [editing, setEditing] = useState(null) // null | { ...task } | { date } para nueva

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks))
  }, [tasks])

  const byDate = useMemo(() => {
    const map = {}
    for (const t of tasks) (map[t.date] ||= []).push(t)
    for (const k in map) map[k].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
    return map
  }, [tasks])

  const grid = useMemo(() => monthGrid(view.year, view.month), [view])

  const monthStats = useMemo(() => {
    const s = { pendiente: 0, completada: 0, incompleta: 0 }
    for (const t of tasks) {
      const d = fromKey(t.date)
      if (d.getFullYear() === view.year && d.getMonth() === view.month) s[statusOf(t, now)]++
    }
    return s
  }, [tasks, view, now])

  const moveMonth = (delta) =>
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })

  const goToday = () => {
    setView({ year: now.getFullYear(), month: now.getMonth() })
    setSelected(todayKey)
  }

  const selectDay = (d) => {
    setSelected(toKey(d))
    if (d.getMonth() !== view.month) setView({ year: d.getFullYear(), month: d.getMonth() })
  }

  const saveTask = (task) => {
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === task.id)
      return exists ? prev.map((t) => (t.id === task.id ? task : t)) : [...prev, task]
    })
    setSelected(task.date)
    const d = fromKey(task.date)
    setView({ year: d.getFullYear(), month: d.getMonth() })
    setEditing(null)
  }

  const deleteTask = (id) => {
    setTasks((prev) => prev.filter((t) => t.id !== id))
    setEditing(null)
  }

  const toggleTask = (task) => {
    // una tarea incompleta (fecha pasada) no se puede marcar: hay que reprogramarla
    if (statusOf(task, now) === 'incompleta') return
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, completed: !t.completed, completedAt: t.completed ? null : new Date().toISOString() } : t))
    )
  }

  const dayTasks = byDate[selected] || []
  const selDate = fromKey(selected)

  const viewport = useVisualViewport()
  // iOS desplaza toda la vista al abrir el teclado (offsetTop); movemos el fondo
  // la misma cantidad en sentido contrario para que se quede quieto.
  const pageStyle = editing && viewport.top ? { transform: `translateY(${viewport.top}px)` } : undefined

  return (
    <>
    <div className="app" style={pageStyle}>
      <header className="top">
        <div>
          <p className="eyebrow">{view.year}</p>
          <h1>{MESES[view.month]}</h1>
        </div>
        <div className="nav">
          <button className="icon-btn" onClick={() => moveMonth(-1)} aria-label="Mes anterior">‹</button>
          <button className="pill-btn" onClick={goToday}>Hoy</button>
          <button className="icon-btn" onClick={() => moveMonth(1)} aria-label="Mes siguiente">›</button>
        </div>
      </header>

      <section className="stats glass">
        <Stat value={monthStats.pendiente} label="Pendientes" tone="pending" />
        <Stat value={monthStats.completada} label="Completadas" tone="done" />
        <Stat value={monthStats.incompleta} label="Incompletas" tone="missed" />
      </section>

      <section className="calendar glass">
        <div className="weekdays">
          {DIAS_CORTOS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid">
          {grid.map((d) => {
            const key = toKey(d)
            const list = byDate[key] || []
            const classes = ['day']
            if (d.getMonth() !== view.month) classes.push('outside')
            if (key === todayKey) classes.push('today')
            if (key === selected) classes.push('selected')
            return (
              <button key={key} className={classes.join(' ')} onClick={() => selectDay(d)}>
                <span className="num">{d.getDate()}</span>
                <span className="dots">
                  {list.slice(0, 3).map((t) => (
                    <i key={t.id} className={`dot ${ESTADOS[statusOf(t, now)].className}`} />
                  ))}
                  {list.length > 3 && <i className="more">+</i>}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="day-panel">
        <div className="day-head">
          <h2>
            {selected === todayKey ? 'Hoy' : capitalize(DIAS_LARGOS[selDate.getDay()])}
            <span>
              {' '}
              · {selDate.getDate()} de {MESES[selDate.getMonth()].toLowerCase()}
            </span>
          </h2>
          <span className="count">{dayTasks.length ? `${dayTasks.length} ${dayTasks.length === 1 ? 'tarea' : 'tareas'}` : ''}</span>
        </div>

        {dayTasks.length === 0 ? (
          <div className="empty glass">
            <p>No hay tareas para este día.</p>
            <button className="link-btn" onClick={() => setEditing({ date: selected })}>Añadir una tarea</button>
          </div>
        ) : (
          <ul className="tasks">
            {dayTasks.map((t) => (
              <TaskRow key={t.id} task={t} status={statusOf(t, now)} onToggle={() => toggleTask(t)} onOpen={() => setEditing(t)} />
            ))}
          </ul>
        )}
      </section>
    </div>

      <button className="fab" onClick={() => setEditing({ date: selected })} aria-label="Nueva tarea">+</button>

      {editing && (
        <TaskSheet initial={editing} now={now} viewport={viewport} onSave={saveTask} onDelete={deleteTask} onClose={() => setEditing(null)} />
      )}
    </>
  )
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function Stat({ value, label, tone }) {
  return (
    <div className={`stat ${tone}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

function TaskRow({ task, status, onToggle, onOpen }) {
  const { label, className } = ESTADOS[status]
  return (
    <li className={`task glass ${className}`}>
      <button
        className="check"
        onClick={onToggle}
        disabled={status === 'incompleta'}
        aria-label={status === 'completada' ? 'Marcar como pendiente' : 'Marcar como completada'}
      >
        {status === 'completada' && '✓'}
        {status === 'incompleta' && '!'}
      </button>
      <button className="task-body" onClick={onOpen}>
        <span className="title">{task.title}</span>
        {task.notes && <span className="notes">{task.notes}</span>}
        <span className="meta">
          {task.time ? `Hasta las ${task.time}` : 'Todo el día'}
          <em className={`badge ${className}`}>{label}</em>
        </span>
      </button>
    </li>
  )
}

function TaskSheet({ initial, now, viewport, onSave, onDelete, onClose }) {
  const isNew = !initial.id
  const [title, setTitle] = useState(initial.title || '')
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time || '')
  const [notes, setNotes] = useState(initial.notes || '')
  const [completed, setCompleted] = useState(!!initial.completed)

  // vencida = la fecha límite ya pasó y no estaba completada
  const overdue = !completed && deadlineOf({ date, time }) < now

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // congela la página de fondo: iOS ignora overflow:hidden, así que fijamos el body
  // en su posición actual y la restauramos al cerrar
  useEffect(() => {
    const y = window.scrollY
    const b = document.body.style
    const prev = { position: b.position, top: b.top, left: b.left, right: b.right, overflow: b.overflow }
    Object.assign(b, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', overflow: 'hidden' })
    return () => {
      Object.assign(b, prev)
      window.scrollTo(0, y)
    }
  }, [])

  const submit = (e) => {
    e.preventDefault()
    if (!title.trim()) return
    onSave({
      id: initial.id || newId(),
      createdAt: initial.createdAt || new Date().toISOString(),
      title: title.trim(),
      date,
      time,
      notes: notes.trim(),
      completed,
      completedAt: completed ? initial.completedAt || new Date().toISOString() : null,
    })
  }

  return (
    <div
      className={`backdrop${viewport.keyboard ? ' keyboard' : ''}`}
      style={{ top: viewport.top, height: viewport.height }}
      onClick={onClose}
    >
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="grabber" />
        <div className="sheet-head">
          <button type="button" className="link-btn" onClick={onClose}>Cancelar</button>
          <h3>{isNew ? 'Nueva tarea' : 'Editar tarea'}</h3>
          <button type="submit" className="link-btn strong" disabled={!title.trim()}>Guardar</button>
        </div>

        <div className="field-group">
          <input autoFocus={isNew} placeholder="¿Qué tienes que hacer?" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
          <textarea placeholder="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </div>

        <div className="field-group">
          <label className="row">
            <span>Fecha límite</span>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} required />
          </label>
          <label className="row">
            <span>Hora</span>
            <span className="time-wrap">
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              {time && (
                <button type="button" className="clear" onClick={() => setTime('')} aria-label="Quitar hora">×</button>
              )}
            </span>
          </label>
          {!time && <p className="hint">Sin hora, la tarea vence al final del día.</p>}
        </div>

        {!isNew && (
          <div className="field-group">
            <label className="row">
              <span>Completada</span>
              <input
                type="checkbox"
                className="switch"
                checked={completed}
                disabled={overdue}
                onChange={(e) => setCompleted(e.target.checked)}
              />
            </label>
            {overdue && (
              <p className="hint warn">La fecha límite ya pasó. Cámbiala para poder completarla.</p>
            )}
          </div>
        )}

        {!isNew && (
          <button type="button" className="danger" onClick={() => onDelete(initial.id)}>Eliminar tarea</button>
        )}
      </form>
    </div>
  )
}
