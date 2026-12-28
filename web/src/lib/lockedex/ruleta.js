// Ruleta de premio por medalla (regla «ruleta»): tras cada gimnasio, un premio. Aquí, qué premios hay, con qué
// probabilidad sale cada uno y lo que la run recuerda; escribirlo en la partida es cosa de RuletaMedallas.svelte.
// «lockedex.ruleta.<id>» = { semilla, vistos: [id de líder], premios: [{ jefe, nombre, medalla, premio, fecha,
// hecho: null | { texto, fecha } }], excluidos: [id de premio] }
// El premio sale de la semilla de la run y del número de medalla: recargar o volver a marcar el líder no lo cambia.
import { crearAzar } from './random/azar.js'

export const RAREZAS = {
  comun: { es: 'Común', en: 'Common', color: '#8a93a6' },
  raro: { es: 'Raro', en: 'Rare', color: '#2f7de1' },
  epico: { es: 'Épico', en: 'Epic', color: '#9b4de0' },
  legendario: { es: 'Legendario', en: 'Legendary', color: '#e8a013' },
  cruel: { es: 'Cruel', en: 'Cruel', color: '#dc0a2d' }
}

export const PREMIOS = [
  { id: 'objeto', rareza: 'comun', peso: 22, es: 'Objeto a elegir', en: 'An item of your choice' },
  { id: 'mt', rareza: 'comun', peso: 13, es: 'MT a elegir', en: 'A TM of your choice' },
  { id: 'huevo', rareza: 'raro', peso: 15, es: 'Huevo aleatorio', en: 'Random egg' },
  { id: 'naturaleza', rareza: 'raro', peso: 12, es: 'Cambiar la naturaleza (elige entre 3)', en: 'Change a nature (pick from 3)' },
  { id: 'habilidad', rareza: 'raro', peso: 8, es: 'Cambiar la habilidad', en: 'Change an ability' },
  { id: 'movimiento', rareza: 'raro', peso: 8, es: 'Movimiento huevo', en: 'Egg move' },
  { id: 'ivs', rareza: 'epico', peso: 11, es: 'IV perfectos en dos estadísticas', en: 'Perfect IVs in two stats' },
  { id: 'variocolor', rareza: 'epico', peso: 7, es: 'Volver variocolor', en: 'Make one shiny' },
  { id: 'revivir', rareza: 'legendario', peso: 3, es: 'Revivir a un caído', en: 'Revive a fallen Pokémon' },
  { id: 'huevoLegendario', rareza: 'legendario', peso: 1, es: 'Huevo legendario', en: 'Legendary egg' },
  // solo con la regla «Ruleta cruel»
  { id: 'cruelNaturaleza', rareza: 'cruel', peso: 8, es: 'Naturaleza al azar para uno del equipo', en: 'A random nature for one of your team' },
  { id: 'cruelObjeto', rareza: 'cruel', peso: 6, es: 'Uno del equipo pierde su objeto', en: 'One of your team loses its item' }
]
export const premio = (id) => PREMIOS.find((p) => p.id === id)

// Se puede elegir cualquier objeto del juego (la posición en objetos-gen3/gen4.json es su número) menos los
// objetos clave, las cartas, las MT/MO (tienen su premio) y las balls que no van en la mochila (Safari, Competi, Parque)
export const objetoElegible = (juegoSav, id, clave) => {
  if (!clave || /mail$/.test(clave) || ['safariball', 'sportball', 'parkball'].includes(clave)) return false
  // 3.ª gen: del 259 en adelante son objetos clave y MT/MO
  if (['rfvh', 'rz', 'esmeralda'].includes(juegoSav)) return id < 259
  // 4.ª gen: del 328 en adelante, lo mismo, salvo las balls de bonguri de HeartGold y SoulSilver
  if (juegoSav === 'dp' && clave === 'griseousorb') return false
  return id < 328 || (juegoSav === 'hgss' && id >= 492 && id <= 498)
}

// Qué movimiento enseña cada MT en el juego original (la tabla del ARM9 o de la ROM: igual en toda la generación)
export const MT_ORIGINAL = {
  3: [264, 337, 352, 347, 46, 92, 258, 339, 331, 237, 241, 269, 58, 59, 63, 113, 182, 240, 202, 219, 218, 76, 231, 85, 87, 89, 216, 91, 94, 247, 280, 104, 115, 351, 53, 188, 201, 126, 317, 332, 259, 263, 290, 156, 213, 168, 211, 285, 289, 315],
  4: [264, 337, 352, 347, 46, 92, 258, 339, 331, 237, 241, 269, 58, 59, 63, 113, 182, 240, 202, 219, 218, 76, 231, 85, 87, 89, 216, 91, 94, 247, 280, 104, 115, 351, 53, 188, 201, 126, 317, 332, 259, 263, 290, 156, 213, 168, 211, 285, 289, 315, 355, 411, 412, 206, 362, 374, 451, 203, 406, 409, 261, 318, 373, 153, 421, 371, 278, 416, 397, 148, 444, 419, 86, 360, 14, 446, 244, 445, 399, 157, 404, 214, 363, 398, 138, 447, 207, 365, 369, 164, 430, 433]
}

/** Lo que no se puede dar en ese juego (el de su .sav): en Diamante y Perla aún no hay huevos */
export const posibles = (juegoSav) => PREMIOS.filter((p) => !(juegoSav === 'dp' && ['huevo', 'huevoLegendario'].includes(p.id))).map((p) => p.id)

/**
 * El premio de una medalla. Tras dos comunes seguidos, y en la 8.ª (y la 16.ª), sale raro o mejor.
 * historial: premios anteriores (ids, en orden)
 */
export const sortear = ({ semilla, medalla, historial = [], disponibles, excluidos = [], cruel = false }) => {
  let bolsa = PREMIOS.filter((p) => disponibles.includes(p.id) && !excluidos.includes(p.id) && (cruel || p.rareza !== 'cruel'))
  const dosComunes = historial.length >= 2 && historial.slice(-2).every((id) => premio(id)?.rareza === 'comun')
  if (dosComunes || medalla % 8 === 0) {
    const buenos = bolsa.filter((p) => !['comun', 'cruel'].includes(p.rareza))
    if (buenos.length) bolsa = buenos
  }
  if (!bolsa.length) bolsa = PREMIOS.filter((p) => disponibles.includes(p.id) && p.rareza !== 'cruel')
  const azar = crearAzar(`${semilla}|medalla ${medalla}`)
  let x = azar.entero(bolsa.reduce((s, p) => s + p.peso, 0))
  return bolsa.find((p) => (x -= p.peso) < 0).id
}

const clave = (id) => `lockedex.ruleta.${id}`
export const leerRuleta = (id) => {
  try {
    return JSON.parse(localStorage.getItem(clave(id)) || 'null')
  } catch {
    return null
  }
}
export const guardarRuleta = (id, e) => localStorage.setItem(clave(id), JSON.stringify(e))
export const nuevaRuleta = (vistos) => ({ semilla: crypto.getRandomValues(new Uint32Array(1))[0].toString(36), vistos, premios: [], excluidos: [] })

/** Huevos ya cobrados cuyo Pokémon aún no está en la run: [{ medalla, especie | null }], primero los de especie sabida */
export const huevosPorNacer = (id, datos = {}) =>
  (leerRuleta(id)?.premios || [])
    .filter((p) => ['huevo', 'huevoLegendario'].includes(p.premio) && p.hecho && !datos[`Ruleta ${p.medalla}`]?.pokemon)
    .map((p) => ({ medalla: p.medalla, especie: p.hecho.especie || null }))
    .sort((a, b) => !a.especie - !b.especie)
