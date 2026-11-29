// Datos de las especies en una ROM aleatoria de Lockedex: los tipos, las habilidades y los movimientos por
// nivel que dejó el randomizer en el registro de la run (lockedex.random.<id>). Con ellos el riesgo, el
// asistente, el duelo, la Caja y el análisis de tipos usan los de la run en vez de los del juego original.
import { aprendizaje as aprendizajeJuego, movimientos, norm } from '../datos.js'

const nombreBonito = (n = '') => String(n).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

// Se lee de localStorage cada vez (es barato) y solo se vuelve a montar si el registro cambia
const memo = new Map()
export const datosRun = (id) => {
  if (typeof localStorage === 'undefined' || !id) return null
  let raw = null
  try {
    raw = localStorage.getItem(`lockedex.random.${id}`)
  } catch {
    return null
  }
  if (!raw) return null
  const previo = memo.get(id)
  if (previo && previo.raw === raw) return previo.d
  let r = null
  try {
    r = JSON.parse(raw)
  } catch {}
  const d = r && (r.especies || r.aprendizaje) ? montar(id, r) : null
  memo.set(id, { raw, d })
  return d
}
export const datosRunActiva = () => (typeof localStorage === 'undefined' ? null : datosRun(localStorage.getItem('nuzlocke')))

const montar = (id, r) => {
  const esp = {}
  for (const [k, v] of Object.entries(r.especies || {})) esp[norm(k)] = v
  const apr = {}
  for (const [k, v] of Object.entries(r.aprendizaje || {})) apr[norm(k)] = v
  const tablas = {}
  const d = {
    firma: `${id}|${r.semilla}|${r.fecha}`,
    cambiaTipos: !!r.especies && r.ajustes?.tipos?.modo !== 'mantener',
    cambiaHabilidades: !!r.especies && r.ajustes?.habilidades?.modo !== 'mantener',
    cambiaMovimientos: !!r.aprendizaje,
    // Tipos en minúsculas e inglés (['fire', 'water']) o null si no se sabe
    tipos: (especie) => {
      const t = esp[norm(especie)]?.tipos
      return t?.length ? t : null
    },
    // Habilidad para la calculadora («Speed Boost»): la de su hueco si se sabe (bit de habilidad del .sav o del
    // entrenador) o la primera de su especie
    habilidad: (especie, hueco = 0) => {
      const h = esp[norm(especie)]?.habilidades
      return h?.length ? nombreBonito(h[hueco] || h[0]) : null
    },
    habilidades: (especie) => esp[norm(especie)]?.habilidades || null,
    // Movimientos por nivel de la especie en la ROM: [[nivel, número de movimiento]]
    porNivel: (especie) => apr[norm(especie)] || null,
    // La tabla de aprendizaje del juego (aprendizaje/<grupo>.json) con los movimientos por nivel de la ROM
    aprendizaje: (grupo) =>
      (tablas[grupo] ||= Promise.all([aprendizajeJuego(grupo), movimientos()]).then(([tabla, movs]) => {
        if (!r.aprendizaje) return tabla
        const clave = {}
        for (const [k, m] of Object.entries(movs || {})) clave[m.id] = k
        const nivel = { ...(tabla?.nivel || {}) }
        for (const [alias, lista] of Object.entries(r.aprendizaje)) {
          const l = lista.map(([nv, mid]) => [nv, clave[mid]]).filter(([, k]) => k)
          if (l.length) nivel[alias] = l
        }
        return { ...(tabla || {}), nivel }
      }))
  }
  return d
}

// Opciones de la calculadora de Smogon con los tipos de la ROM (overrides) y su habilidad si no se sabe otra
export const opcionesCalc = (d, especie, opciones = {}, { habilidadSegura = false, hueco = 0 } = {}) => {
  if (!d) return opciones
  const o = { ...opciones }
  const t = d.cambiaTipos ? d.tipos(especie) : null
  if (t) o.overrides = { ...(o.overrides || {}), types: t.map(nombreBonito) }
  const h = d.cambiaHabilidades ? d.habilidad(especie, hueco) : null
  if (h && !(habilidadSegura && o.ability)) o.ability = h
  return o
}

// El equipo y el jefe con los tipos y habilidades de la ROM (para la estimación por tipos y los consejos)
export const jefeConDatosRun = (d, jefe) =>
  !d || !jefe?.pokemon
    ? jefe
    : {
        ...jefe,
        pokemon: jefe.pokemon.map((b) => ({
          ...b,
          types: (d.cambiaTipos && d.tipos(b.name)) || b.types,
          ...(d.cambiaHabilidades && d.habilidad(b.name, b.hueco || 0) ? { ability: { name: d.habilidad(b.name, b.hueco || 0) } } : {})
        }))
      }
export const equipoConDatosRun = (d, equipo = []) =>
  !d
    ? equipo
    : equipo.map((y) => ({
        ...y,
        types: (d.cambiaTipos && d.tipos(y.especie || y.alias)) || y.types,
        // la del .sav ya es la de la ROM (equipo.js); si no hay .sav, la primera de su especie en la ROM
        ...(!y.habilidad && d.cambiaHabilidades && d.habilidad(y.especie || y.alias) ? { habilidadNombre: d.habilidad(y.especie || y.alias) } : {})
      }))
