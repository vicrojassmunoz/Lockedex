// Tu equipo con todos los datos disponibles (run + partida .sav importada)
import { fetchData } from '$utils/fetchers'
import { norm } from './datos.js'
import { mismoLugar, lugarDeEncuentro } from './lugares.js'
import { cargarObjetosJuego } from './objetosJuego.js'
import { partidaActiva, cargarRutas, resumirPartida, SAV_DE_JUEGO } from './partida.js'
import { t } from './idioma.js'
import { nivelVariocolor } from './random/registro.js'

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

// De quién es la partida del emulador de cada run: { juego, id, nombre } del entrenador
export const claveDuenoSav = (idPartida) => `lockedex.savdueno.${idPartida}`
const duenoDe = (sav) => (sav?.entrenador ? { juego: sav.juego, id: sav.entrenador.id, nombre: sav.entrenador.nombre } : null)
const leerClave = (clave) => {
  try {
    return JSON.parse(localStorage.getItem(clave) || 'null')
  } catch {
    return null
  }
}

/**
 * Comprueba que una partida leída sea de la run antes de guardarla o aplicar nada, para que el .sav de otra run
 * no cambie especies y equipo. Con preguntar (el usuario la está eligiendo) puede dar por buena la de otro
 * entrenador, por ejemplo la de una ROM nueva. Con apuntar a false solo se comprueba, sin recordar al dueño
 * (para quien no vincula la partida). Devuelve { ok } o { ok: false, motivo (texto para el usuario) }
 */
export const admitirSav = (partida, sav, preguntar = false, apuntar = true) => {
  if (!partida?.id) return { ok: true }
  const esperado = SAV_DE_JUEGO[partida.juego]
  if (esperado && sav.juego !== esperado)
    return { ok: false, motivo: t('Esa partida es de otro juego distinto al de esta run: no se ha tocado nada.', 'That save is from a different game than this run: nothing was changed.') }
  // Los ROM hacks de DS (Renegade Platinum…) guardan como el original pero cambian sus datos: con las tablas de
  // Platino saldrían mal
  if (!esperado && sav.gen === 4)
    return { ok: false, motivo: t('En esta run no puedo leer partidas de DS: solo las de juegos sin modificar (Diamante, Perla, Platino, HeartGold y SoulSilver) (un ROM hack como Renegade Platinum cambia los datos y saldrían mal). No se ha tocado nada.', 'I cannot read DS saves in this run: only unmodified games (Diamond, Pearl, Platinum, HeartGold and SoulSilver; a ROM hack like Renegade Platinum changes the data and they would be wrong). Nothing was changed.') }
  const antes = leerClave(claveDuenoSav(partida.id)) || duenoDe(leerClave(claveSav(partida.id)))
  const ahora = duenoDe(sav)
  const conCapturas = Object.entries(partida.datos || {}).some(([k, e]) => !k.startsWith('__') && e?.pokemon)
  if (antes && ahora && conCapturas && (antes.id !== ahora.id || antes.nombre !== ahora.nombre)) {
    const quien = `${ahora.nombre} (ID ${ahora.id})`
    const suyo = `${antes.nombre} (ID ${antes.id})`
    // si ya se le ha preguntado y ha dicho que no, no se le manda a repetirlo
    const comoSeguir = preguntar ? '' : t(' Si es la buena, elígela con «Cambiar .sav» en la partida y acéptalo.', ' If it is the right one, pick it with “Change .sav” on the run and accept.')
    const motivo = t(`Esa partida es de ${quien} y la de esta run era de ${suyo}: no se ha tocado nada.`, `That save belongs to ${quien} but this run used ${suyo}: nothing was changed.`) + comoSeguir
    if (!preguntar || !window.confirm(t(`Esa partida es de ${quien} y la de esta run era de ${suyo}.

¿Es la partida nueva de esta run (por ejemplo, de una ROM nueva)? Si aceptas, se actualizará con ella.`, `That save belongs to ${quien} but this run used ${suyo}.

Is it the new save of this run (for example, from a new ROM)? If you accept, the run will be updated from it.`)))
      return { ok: false, motivo }
  }
  if (ahora && apuntar) localStorage.setItem(claveDuenoSav(partida.id), JSON.stringify(ahora))
  return { ok: true }
}

export const leerSavGuardado = (idPartida) => {
  try {
    return conVariocolorDeLaRom(idPartida, conHabilidadesRandom(idPartida, JSON.parse(localStorage.getItem(claveSav(idPartida)) || 'null')))
  } catch {
    return null
  }
}

// Con «Más variocolores» la ROM da variocolor a más personalidades: se vuelve a decidir con su umbral
const conVariocolorDeLaRom = (idPartida, sav) => {
  const nivel = nivelVariocolor(idPartida)
  if (!sav || !nivel) return sav
  const ajustar = (p) => (p && p.valorVariocolor !== undefined ? { ...p, variocolor: p.valorVariocolor < 8 << nivel } : p)
  return { ...sav, equipo: (sav.equipo || []).map(ajustar), cajas: Array.isArray(sav.cajas) ? sav.cajas.map((c) => (Array.isArray(c) ? c.map(ajustar) : ajustar(c))) : sav.cajas }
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
export const emparejar = (encuentro, candidatos, usados = new Set(), linea = null) => {
  if (!seEmpareja(encuentro)) return null
  const libres = candidatos.filter((c) => !usados.has(c))
  const como = comparaciones(linea)
  for (const [, coincide] of como) {
    const c = libres.find((x) => coincide(encuentro, x))
    if (c) return c
  }
  return null
}

// los caídos, liberados y fallidos no están en tu equipo del emulador (o ya no cuentan)
const seEmpareja = (encuentro) => !!encuentro && ![4, 5, 7].includes(+encuentro.status)

// Formas de reconocer en el .sav una entrada de la run, de la más fiable a la menos. [fuerte, comparación]: solo
// con las fuertes se aplica algo sin preguntar y se recuerda quién es quién
const comparaciones = (linea) => {
  const mote = (e, c) => !!norm(e.nickname) && norm(c.mote) === norm(e.nickname)
  const especie = (e, c) => norm(c.especie) === norm(e.pokemon)
  // Misma línea evolutiva (si se pasa linea(especie)): para reconocerlo después de evolucionar
  const familia = (e, c) => {
    const f = linea ? linea(e.pokemon) : null
    return !!f && linea(c.especie) === f
  }
  const parecido = (e, c) => especie(e, c) || familia(e, c)
  const sitio = (e, c) => mismoLugar(lugarDeEncuentro(c), e.lugar)
  return [
    // el mismo Pokémon que otras veces: su personalidad y su entrenador no cambian nunca
    [true, (e, c) => e.pv !== undefined && c.pv === e.pv && c.otid === e.otid && parecido(e, c)],
    [true, (e, c) => mote(e, c) && especie(e, c)],
    [true, (e, c) => sitio(e, c) && especie(e, c)],
    [true, (e, c) => sitio(e, c) && familia(e, c)],
    [true, (e, c) => mote(e, c) && familia(e, c)],
    // el inicial se apunta en «Starter», pero en la partida figura la ruta o el pueblo donde te lo dieron
    [true, (e, c) => e.lugar === 'Starter' && +c.nivelCaptura === 5 && parecido(e, c)],
    [false, mote],
    [false, especie],
    [false, familia]
  ]
}

// Qué Pokémon del .sav es cada entrada: se reparten primero todos los reconocimientos seguros y después los
// dudosos, para que una entrada no se quede con el Pokémon que otra reconoce mejor.
// Devuelve Map(entrada → { s, fuerte }); los asignados quedan en «usados»
export const emparejarTodos = (entradas, candidatos, linea = null, usados = new Set(), { egglocke = false } = {}) => {
  const pares = new Map()
  const asignar = (e, s, fuerte) => {
    usados.add(s)
    pares.set(e, { s, fuerte })
  }
  const pasada = ([fuerte, coincide]) => {
    for (const e of entradas) {
      if (pares.has(e) || !seEmpareja(e)) continue
      const s = candidatos.find((x) => !usados.has(x) && coincide(e, x))
      if (s) asignar(e, s, fuerte)
    }
  }
  const todas = comparaciones(linea)
  todas.filter(([fuerte]) => fuerte).forEach(pasada)
  // Egglocke: lo que salió del huevo figura en la partida donde nació, no donde está apuntado, así que ni el
  // lugar ni (la primera vez) el mote lo reconocen. Si de su especie, o de su línea, solo hay un nacido de huevo
  // y una sola entrada que lo pueda reclamar, no hay duda
  const especie = (e, c) => norm(c.especie) === norm(e.pokemon)
  const familia = (e, c) => !!linea?.(e.pokemon) && linea(c.especie) === linea(e.pokemon)
  const parecido = (e, c) => especie(e, c) || familia(e, c)
  const deHuevo = (e) => egglocke || e.cambio?.tipo === 'huevo'
  // Quedan fuera las entradas que ya saben quién es su nacido (aunque ahora no esté: en la guardería, por
  // ejemplo) y aquellas en las que se deshizo el cambio
  const esperan = (e) => !pares.has(e) && seEmpareja(e) && deHuevo(e) && !e.nacido && !e.sinNacido
  // Los caídos y descartados no se emparejan, pero su nacido es suyo: el que se reconoce por quién es o por el
  // mote se aparta; si no se reconoce, cuenta como otro que lo puede reclamar
  const apartados = new Set()
  const perdidos = []
  for (const e of entradas.filter((e) => e.pokemon && !seEmpareja(e))) {
    const libre = (x) => !usados.has(x) && !apartados.has(x) && parecido(e, x)
    const suyo =
      candidatos.find((x) => libre(x) && e.pv !== undefined && x.pv === e.pv && x.otid === e.otid) ||
      candidatos.find((x) => libre(x) && !!norm(e.nickname) && norm(x.mote) === norm(e.nickname))
    if (suyo) apartados.add(suyo)
    else if (deHuevo(e)) perdidos.push(e)
  }
  const nacido = (x) => +x.nivelCaptura === 0 && !usados.has(x) && !apartados.has(x)
  const reclama = (o, x) => especie(o, x) || (familia(o, x) && !candidatos.some((n) => nacido(n) && especie(o, n)))
  for (const coincide of [especie, familia])
    // por la línea (lo nacido ya ha evolucionado) solo si la entrada no tiene a nadie apuntado
    for (const e of entradas.filter((e) => esperan(e) && (coincide === especie || e.pv === undefined))) {
      const suyos = candidatos.filter((x) => nacido(x) && coincide(e, x))
      // debilitado no se asigna solo: acabaría preguntando si se marca como caído a quien quizá no es
      if (suyos.length !== 1 || suyos[0].debilitado) continue
      const x = suyos[0]
      if (entradas.filter((o) => esperan(o) && reclama(o, x)).length === 1 && !perdidos.some((o) => parecido(o, x))) asignar(e, x, true)
    }
  todas.filter(([fuerte]) => !fuerte).forEach(pasada)
  return pares
}

const paresDeRun = (sav, datos, linea) => {
  if (!sav) return []
  const todos = [...(sav.equipo || []).map((x) => ({ ...x, enEquipo: true })), ...(sav.cajas || [])]
  const entradas = Object.entries(datos || {})
    .filter(([k, e]) => !k.startsWith('__') && e?.pokemon)
    .map(([k, e]) => ({ ...e, lugar: k }))
  return [...emparejarTodos(entradas, todos, linea)]
}

// Qué Pokémon del .sav es cada entrada de la run (lugar → Pokémon del .sav)
export const emparejarRun = (sav, datos = {}, linea = null) => new Map(paresDeRun(sav, datos, linea).map(([e, { s }]) => [e.lugar, s]))

// Iniciales de la 3.ª gen sin aleatorizar, en el orden planta, fuego, agua (pret, starter_choose.c y el
// laboratorio de Oak)
const INICIALES_HOENN = ['treecko', 'torchic', 'mudkip']
const INICIALES_KANTO = ['bulbasaur', 'charmander', 'squirtle']

/**
 * El Pokémon concreto que es tu inicial, según lo que el juego apuntó al elegirlo (sav.inicial, de los
 * lectores). Es el de la línea de esa especie, con tu ID de entrenador, conocido a nivel 5 en el lugar donde
 * se recibe. Devuelve { pv, otid }, o null si no hay ninguno o hay más de uno (ante la duda no se marca).
 * iniciales: los del registro de la ROM aleatoria; solo hacen falta cuando el juego guarda la posición y no la
 * especie (3.ª gen). Las copias del .sav leídas por versiones anteriores no traen el dato
 */
export const inicialDelSav = (sav, linea = null, iniciales = []) => {
  const x = sav?.inicial
  if (!x) return null
  const especie = x.indice === undefined ? x.especie : (iniciales?.length ? iniciales : sav.juego === 'rfvh' ? INICIALES_KANTO : INICIALES_HOENN)[x.indice]
  if (!especie) return null
  const familia = linea?.(especie)
  const suyos = [...(sav.equipo || []), ...(sav.cajas || [])].filter(
    (c) =>
      c?.pv !== undefined &&
      c.otid === x.otid &&
      +c.nivelCaptura === 5 &&
      c.idLugarCaptura === x.lugar &&
      (norm(c.especie) === norm(especie) || (!!familia && linea(c.especie) === familia))
  )
  return suyos.length === 1 ? { pv: suyos[0].pv, otid: suyos[0].otid } : null
}

// Se compara por personalidad y entrenador: las listas del .sav guardan copias
export const esElInicial = (inicial, s) => !!inicial && !!s && s.pv === inicial.pv && s.otid === inicial.otid

// En qué entrada de la run está el inicial; solo si se reconoce con seguridad (un parecido por especie o mote
// no basta para ponerle la marca a otra entrada)
export const lugarDelInicial = (sav, datos, linea, inicial) =>
  paresDeRun(sav, datos, linea).find(([, { s, fuerte }]) => fuerte && esElInicial(inicial, s))?.[0].lugar ?? null

const ficha = (pkdx, encuentro, sav, objs = null) => ({
  nombre: encuentro?.nickname || sav?.mote || pkdx?.name || encuentro?.pokemon,
  alias: pkdx?.alias || encuentro?.pokemon,
  especie: sav?.especie || encuentro?.pokemon,
  forma: sav?.forma,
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
  // Con forma alternativa (Rotom con electrodoméstico, Wormadam, Giratina Origen…) valen los datos de su forma: tipos,
  // stats, habilidades y sprite. Si la Pokédex no la tiene, se queda la de la especie (sav/formas.js)
  const buscaForma = (s, alias) => (s?.aliasForma && busca(s.aliasForma)) || busca(alias)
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
      miembros: sav.equipo.map((s) => ficha(buscaForma(s, s.especie), null, s, objs))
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
    return ficha(buscaForma(s, e.pokemon), e, s, objs)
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
