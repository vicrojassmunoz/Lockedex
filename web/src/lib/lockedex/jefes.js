// Equipos de jefes apuntados a mano (Randomlocke)
import { movimientos } from './datos.js'
import { leerRandom, leerMejoras, equiposDelRandom, tiposDelRandom } from './random/registro.js'
import { datosRun } from './random/datosRun.js'
import { divisionRun } from './random/registro.js'
import { cargarCalc } from './analista.js'
import { cargarObjetosJuego } from './objetosJuego.js'

const clave = (id) => `lockedex.jefes.${id}`

// Los apuntados a mano mandan; si la run tiene una ROM aleatoria de Lockedex, el resto sale de su registro
// (según el inicial de la run, porque el rival cambia con él)
const inicialDe = (partidaId) => {
  try {
    return JSON.parse(localStorage.getItem(`nuzlocke.${partidaId}`) || '{}')?.__starter || 'fire'
  } catch {
    return 'fire'
  }
}
// Los apuntados a mano. Hasta la 1.33.0, al guardar uno se guardaban con él todos los del registro de la ROM;
// esos se reconocen porque llevan la especie como en el registro («torchic»), y los apuntados con el nombre de
// la calculadora («Torchic»): no cuentan como apuntados
const formatoRegistro = (equipo) => Array.isArray(equipo) && equipo.length > 0 && equipo.every((p) => /^[a-z0-9-]+$/.test(String(p?.especie || '')))
const leerAMano = (partidaId) => {
  if (typeof window === 'undefined' || !partidaId) return {}
  let todos = {}
  try {
    todos = JSON.parse(localStorage.getItem(clave(partidaId)) || '{}') || {}
  } catch {}
  return Object.fromEntries(Object.entries(todos).filter(([, eq]) => !formatoRegistro(eq)))
}
// ¿Ese equipo lo apuntó el usuario (lo ha visto), o viene del registro del randomizer?
export const apuntadoAMano = (partidaId, jefeId) => !!leerAMano(partidaId)[jefeId]?.length
export const leerEquiposJefes = (partidaId) => {
  if (typeof window === 'undefined' || !partidaId) return {}
  const aMano = leerAMano(partidaId)
  // sin ROM aleatoria, los equipos de una ROM con «Dificultad» (niveles, evoluciones, Pokémon de más)
  const r = leerRandom(partidaId) || leerMejoras(partidaId)?.dificultad
  if (!r?.jefes) return aMano
  return { ...equiposDelRandom(r, inicialDe(partidaId), nombreMovimiento), ...aMano }
}
// El tipo que el randomizer de Lockedex dio a cada jefe (líderes con otro tipo al azar)
export const leerTiposJefes = (partidaId) => {
  if (typeof window === 'undefined' || !partidaId) return {}
  const r = leerRandom(partidaId)
  return r?.jefes ? tiposDelRandom(r, inicialDe(partidaId)) : {}
}
// Movimientos del registro (números de la 3.ª gen) por su nombre en inglés, como los apuntados a mano
let porId = null
const nombreMovimiento = (id) => {
  if (!porId && typeof window !== 'undefined') {
    porId = {}
    movimientos()
      .then((m) => Object.values(m || {}).forEach((x) => (porId[x.id] = x.en)))
      .catch(() => {})
  }
  return porId?.[id] || null
}

// Solo guarda los apuntados a mano (antes se colaban todos los del registro de la ROM)
export const guardarEquipoJefe = (partidaId, jefeId, equipo) => {
  const todos = leerAMano(partidaId)
  if (equipo?.length) todos[jefeId] = equipo
  else delete todos[jefeId]
  localStorage.setItem(clave(partidaId), JSON.stringify(todos))
}

// Lo convierte al formato de la liga para el cálculo de riesgo
// Hasta la 3.ª gen la clase del movimiento (físico/especial) la decide su tipo; la división por
// movimiento llega con Diamante y Perla (4.ª gen)
const TIPOS_FISICOS = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel']
// porMovimiento: la ROM de la run separa físico y especial por movimiento (fisicoEspecial.js)
export const claseSegunGen = (clase, tipo, gen, porMovimiento = false) =>
  !porMovimiento && gen && gen <= 3 && clase && clase !== 'status' && tipo
    ? TIPOS_FISICOS.includes(String(tipo).toLowerCase()) ? 'physical' : 'special'
    : clase

// random: datos de la ROM aleatoria de Lockedex (random/datosRun.js), con los tipos de cada especie en la ROM
export const comoJefe = async (nombre, equipo, datosCalc, random = null) => {
  const [movs, objs] = await Promise.all([movimientos(), cargarObjetosJuego()])
  // su objeto: por su número de la 3.ª gen (registro de la ROM) o por su nombre (apuntado a mano)
  const objeto = (p) => (p.objetoClave ? objs.deSav({ objetoClave: p.objetoClave }) : null) || (p.objetoId ? objs.deGen3(p.objetoId) : null) || (p.objeto ? objs.porNombre(p.objeto) : null)
  const norm = (s = '') => ('' + s).toLowerCase().replace(/[^a-z0-9]/g, '')
  return {
    name: nombre,
    pokemon: equipo.map((p) => {
      const sp = datosCalc?.porId?.[norm(p.especie)]
      return {
        name: p.especie,
        level: p.nivel,
        ...(Number.isInteger(p.hueco) ? { hueco: p.hueco } : {}),
        ...(p.nat ? { nat: p.nat } : {}),
        ...(Number.isFinite(p.iv) ? { iv: p.iv } : {}),
        ...(objeto(p) ? { held: { name: objeto(p).en, es: objeto(p).es } } : {}),
        types: (random?.cambiaTipos && random.tipos(p.especie)) || sp?.tipos || [],
        moves: (p.movimientos || [])
          .map((m) => movs[norm(m)])
          .filter(Boolean)
          .map((m) => ({ name: m.en, type: m.tipo, damage_class: claseSegunGen(m.clase, m.tipo, datosCalc?.g?.num, divisionRun()), power: m.potencia }))
      }
    })
  }
}

// El jefe con el que calcular en una run: el de la liga (ya con los niveles de la regla) o, en Randomlocke
// con entrenadores aleatorios, el apuntado a mano o el del registro de la ROM (null si no se sabe). Con una
// ROM aleatoria de Lockedex que cambia tipos, habilidades o movimientos, el del registro también cuando los
// entrenadores no se tocaron: sus movimientos son los de la ROM.
export const jefeParaCalculo = async ({ partidaId, valor, nombre, liga = null, gen = 3, reglas = {} }) => {
  const aleatorio = !!(reglas.randomlocke && reglas.entrenadoresAleatorios)
  const random = datosRun(partidaId)
  const real = leerEquiposJefes(partidaId)[valor]
  const conRegistro = !!(random || leerMejoras(partidaId)?.dificultad)
  if (!aleatorio && !(conRegistro && real?.length)) return liga
  if (!real?.length) return null
  return comoJefe(nombre || liga?.name || valor, real, await cargarCalc(gen || 9), random)
}

// Las fichas detalladas de un jefe cuando la ROM cambia su equipo (evolución por nivel, Pokémon de más…): las de la
// liga solo valen si la especie es la misma. Para las demás se arma una ficha con lo que sí se sabe de la especie de
// la ROM: sus estadísticas base (la calculadora de Smogon, que es lo que usa el riesgo), su habilidad (la de la ROM si
// la cambia), sus tipos, su sprite y lo que lleva y sabe el Pokémon en la ROM. equipoRom es el de comoJefe y
// ligaPokemon, el de la liga ya ajustado de nivel; el orden es el de la ROM
export const fichasDeLaRom = (equipoRom, ligaPokemon, { datosCalc = null, random = null, pokedex = {} } = {}) => {
  const norm = (s = '') => ('' + s).toLowerCase().replace(/[^a-z0-9]/g, '')
  const libres = [...(ligaPokemon || [])]
  return (equipoRom || []).map((e) => {
    // la ficha de la liga de esa misma especie, si queda alguna (cada una se usa una sola vez)
    const k = libres.findIndex((l) => norm(l.name) === norm(e.name))
    if (k >= 0) return libres.splice(k, 1)[0]
    const sp = datosCalc?.porId?.[norm(e.name)]
    const hueco = e.hueco || 0
    const habilidad = (random?.cambiaHabilidades && random.habilidad(e.name, hueco)) || sp?.habilidades?.[hueco] || sp?.habilidades?.[0] || null
    const dex = pokedex?.[norm(e.name)] || pokedex?.[norm(String(e.name).replace(/-.*/, ''))]
    return {
      ...e,
      stats: sp?.base || {},
      ...(habilidad ? { ability: { name: habilidad } } : {}),
      ...(dex?.imgId ? { imgId: dex.imgId } : {})
    }
  })
}
