// Tu equipo con todos los datos disponibles (run + partida .sav importada)
import { fetchData } from '$utils/fetchers'
import { norm } from './datos.js'
import { mismoLugar, lugarDeEncuentro } from './lugares.js'
import { cargarObjetosJuego } from './objetosJuego.js'
import { partidaActiva, cargarRutas, resumirPartida } from './partida.js'

export const claveSav = (idPartida) => `lockedex.sav.${idPartida}`
export const claveRutaSav = (idPartida) => `lockedex.savruta.${idPartida}`

// Vincula (o desvincula, sin ruta) la partida del emulador a la run y pone al programa a vigilar ese archivo.
// Todo cambio de vínculo pasa por aquí: el proceso principal sigue vigilando el último que se le dijo, así que
// guardar solo la clave dejaba la app sin enterarse de lo que se guardaba en la partida nueva
export const vincularSav = async (idPartida, ruta) => {
  if (ruta) localStorage.setItem(claveRutaSav(idPartida), ruta)
  else localStorage.removeItem(claveRutaSav(idPartida))
  await window.lockedex?.vigilarSav?.(ruta || null)
}

export const leerSavGuardado = (idPartida) => {
  try {
    return conHabilidadesRandom(idPartida, JSON.parse(localStorage.getItem(claveSav(idPartida)) || 'null'))
  } catch {
    return null
  }
}

// En una ROM aleatoria de Lockedex con las habilidades cambiadas, la habilidad de cada Pokémon es la de su
// especie en esa ROM (la primera o la segunda, según su .sav), no la del juego original
const conHabilidadesRandom = (idPartida, sav) => {
  if (!sav) return sav
  let esp = null
  try {
    esp = JSON.parse(localStorage.getItem(`lockedex.random.${idPartida}`) || 'null')?.especies
  } catch {}
  if (!esp) return sav
  const ajustar = (p) => {
    const h = esp[p?.especie]?.habilidades
    if (!p || !h?.length || p.habilidadSlot === undefined) return p
    return { ...p, habilidad: h[p.habilidadSlot] || h[0] }
  }
  return { ...sav, equipo: (sav.equipo || []).map(ajustar), cajas: Array.isArray(sav.cajas) ? sav.cajas.map((c) => (Array.isArray(c) ? c.map(ajustar) : ajustar(c))) : sav.cajas }
}

// Empareja un Pokémon de la run con uno de la partida del emulador
export const emparejar = (encuentro, candidatos = [], usados = new Set(), linea = null) => {
  // Los muertos y fallidos no se emparejan con Pokémon vivos del emulador
  if ([4, 5, 7].includes(+encuentro.status)) return null
  const libres = candidatos.filter((c) => !usados.has(c))
  const mote = norm(encuentro.nickname)
  const especie = norm(encuentro.pokemon)
  // Misma línea evolutiva (si se pasa linea(especie)): para reconocerlo después de evolucionar
  const familia = linea ? linea(encuentro.pokemon) : null
  const mismaLinea = (c) => !!familia && linea(c.especie) === familia
  return (
    (mote && libres.find((c) => norm(c.mote) === mote && norm(c.especie) === especie)) ||
    libres.find((c) => mismoLugar(lugarDeEncuentro(c), encuentro.lugar) && norm(c.especie) === especie) ||
    libres.find((c) => mismoLugar(lugarDeEncuentro(c), encuentro.lugar) && mismaLinea(c)) ||
    (mote && libres.find((c) => norm(c.mote) === mote)) ||
    libres.find((c) => norm(c.especie) === especie) ||
    libres.find((c) => mismaLinea(c)) ||
    null
  )
}

// Qué Pokémon del .sav es cada entrada de la run (lugar → Pokémon del .sav). Los que llevan mote van primero
// para que no se los quede otro de la misma especie
export const emparejarRun = (sav, datos = {}, linea = null) => {
  const m = new Map()
  if (!sav) return m
  const todos = [...(sav.equipo || []).map((x) => ({ ...x, enEquipo: true })), ...(sav.cajas || [])]
  const usados = new Set()
  const entradas = Object.entries(datos || {})
    .filter(([k, e]) => !k.startsWith('__') && e?.pokemon)
    .map(([k, e]) => ({ ...e, lugar: k }))
    .sort((a, b) => (b.nickname ? 1 : 0) - (a.nickname ? 1 : 0))
  for (const e of entradas) {
    const x = emparejar(e, todos, usados, linea)
    if (x) {
      usados.add(x)
      m.set(e.lugar, x)
    }
  }
  return m
}

const ficha = (pkdx, encuentro, sav, objs = null) => ({
  nombre: encuentro?.nickname || sav?.mote || pkdx?.name || encuentro?.pokemon,
  alias: pkdx?.alias || encuentro?.pokemon,
  especie: sav?.especie || encuentro?.pokemon,
  types: pkdx?.types || [],
  imgId: pkdx?.imgId,
  sprite: pkdx?.sprite,
  lugar: encuentro?.lugar,
  nivel: sav?.nivel,
  movimientos: sav?.movimientos,
  naturaleza: sav?.naturaleza,
  habilidad: sav?.habilidad,
  ivs: sav?.ivs,
  evs: sav?.evs,
  // el objeto que lleva (del .sav): en inglés para la calculadora
  objeto: objs?.deSav(sav)?.en,
  ps: sav?.ps,
  psMax: sav?.psMax
})

// equipo de la run (o caja si no hay equipo) enriquecido con la partida del emulador
export const equipoCompleto = async (partida, resumen) => {
  const datos = await fetchData()
  const busca = (alias) => datos?.aliasMap?.[norm(alias)] || datos?.nameMap?.[norm(alias)]
  const sav = leerSavGuardado(partida.id)
  const candidatos = sav ? [...sav.equipo, ...(sav.cajas || [])] : []
  const usados = new Set()
  const objs = sav ? await cargarObjetosJuego() : null

  let base = resumen.equipo.length ? resumen.equipo : resumen.vivos
  const fuente = resumen.equipo.length ? 'equipo' : 'caja'

  // Sin nada en la run pero con partida importada: usa el equipo del emulador
  if (!base.length && sav?.equipo?.length) {
    return {
      fuente: 'sav',
      miembros: sav.equipo.map((s) => ficha(busca(s.especie), null, s, objs))
    }
  }

  // Si hay partida importada, prioriza a los que llevas encima en el emulador
  if (sav?.equipo?.length && fuente === 'caja') {
    const enEquipo = base.filter((e) => emparejar(e, sav.equipo))
    if (enEquipo.length) base = enEquipo
  }

  const miembros = base.slice(0, fuente === 'caja' ? 12 : 6).map((e) => {
    const s = emparejar(e, candidatos, usados)
    if (s) usados.add(s)
    return ficha(busca(e.pokemon), e, s, objs)
  })
  return { fuente, miembros, sav }
}

// Partida activa + resumen + equipo, calculado una sola vez por cada cambio
// guardado (todas las tarjetas de jefe comparten el mismo resultado)
let memo = { clave: null, promesa: null }
export const equipoActual = () => {
  const clave = `${localStorage.getItem('nuzlocke')}|${localStorage.getItem('__escritorio.rev')}`
  if (memo.clave === clave && memo.promesa) return memo.promesa
  memo.clave = clave
  memo.promesa = (async () => {
    const partida = partidaActiva()
    if (!partida?.info) return null
    const rutas = await cargarRutas(partida.info.lid)
    const resumen = resumirPartida(partida, rutas)
    const eq = await equipoCompleto(partida, resumen)
    return { partida, rutas, resumen, eq }
  })()
  return memo.promesa
}
