// La generación de lo que se está viendo: la del juego elegido en el Analista o, en el resto, la de la run
// activa. Sirve para enseñar bien la clase de los movimientos: hasta la 3.ª gen físico o especial lo decide
// el tipo (Puño Hielo es especial en Esmeralda), no el movimiento
import { partidaActiva } from './partida.js'
import { claseSegunGen } from './jefes.js'
import { divisionRun } from './random/registro.js'
import { LegacyMoveMap } from '$lib/data/legacy'

let genAnalista = null
let romhackAnalista = false
export const ponerGenAnalista = (g, romhack = false) => {
  genAnalista = g || null
  romhackAnalista = !!romhack
}

const enAnalista = () => !!genAnalista && location.pathname.startsWith('/analista')

export const genVista = () => {
  if (typeof window === 'undefined') return null
  if (enAnalista()) return genAnalista
  return partidaActiva()?.info?.gen || null
}

const esRomhackVista = () => typeof window !== 'undefined' && (enAnalista() ? romhackAnalista : !!partidaActiva()?.info?.romhack)

// Movimientos que antes eran de otro tipo (lib/data/legacy.js, que coincide con los past_values de PokéAPI):
// Encanto, Beso Dulce y Luz Lunar eran Normal hasta la 5.ª gen; Maldición era «???» hasta la 4.ª; Mordisco,
// Tornado, Ataque Arena y Golpe Kárate eran Normal en la 1.ª
const sinGuiones = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const antiguos = (mapa) => Object.fromEntries(Object.entries(mapa).map(([k, v]) => [sinGuiones(k), v.type]))
const TIPOS_ANTES = { 1: antiguos(LegacyMoveMap.pregen2), 4: antiguos(LegacyMoveMap.pregen5), 5: antiguos(LegacyMoveMap.pregen6) }

/** El tipo con el que se pinta un movimiento (por su nombre en inglés) en la generación que se está viendo.
 *  Solo para enseñarlo: los cálculos no pasan por aquí. En los ROM hacks no se toca (muchos añaden Hada) */
export const tipoVista = (nombre, tipo, gen = genVista()) => {
  if (!gen || gen >= 6 || esRomhackVista()) return tipo
  return TIPOS_ANTES[gen < 2 ? 1 : gen < 5 ? 4 : 5][sinGuiones(nombre)] || tipo
}

// En el Analista manda el juego elegido; en el resto, también la ROM de la run (división físico/especial)
export const claseVista = (clase, tipo, gen = genVista()) => claseSegunGen(clase, tipo, gen, typeof window !== 'undefined' && !enAnalista() && divisionRun())
