// Regla «Evoluciones por intercambio desde el .sav»: quién puede evolucionar sin intercambiarlo y la
// evolución en sí (Lockedex cambia la especie en el .sav vinculado, con el juego cerrado).
// Las evoluciones son las del juego (lx/evoluciones-gen3.json, de pret) con los cambios del randomizer de
// Lockedex encima: si la ROM ya las cambió (Kadabra al Nv. 37…), esas ya no son por intercambio.
import { cargar } from './datos.js'
import { leerRandom } from './random/registro.js'
import { claveRutaSav } from './equipo.js'
import { leerPartidaGen3 } from './sav/gen3.js'
import { evolucionarEnSav, codificarNombre } from './sav/evolucionGen3.js'

const INTERCAMBIO = 5
const CON_OBJETO = 6

/** Nivel mínimo de la regla (0 = cualquiera) o null si está apagada */
export const nivelDeRegla = (reglas) => {
  const v = reglas?.evoIntercambio
  return v === undefined || v === null || v === '' || v === false ? null : +v || 0
}

/** Las evoluciones por intercambio de la run: [{ de, a, objeto (id de la 3.ª gen) | null }] */
export const evolucionesPorIntercambio = async (partidaId = null) => {
  const d = await cargar('evoluciones-gen3.json')
  let cambios = []
  try {
    cambios = leerRandom(partidaId)?.evoluciones || []
  } catch {}
  const out = []
  for (const [de, lista] of Object.entries(d?.especies || {}))
    for (const [m0, p0, a] of lista) {
      const c = cambios.find((e) => e.de === de && e.a === a)
      const [m, p] = c?.ahora || [m0, p0]
      if (m === INTERCAMBIO || m === CON_OBJETO) out.push({ de, a, objeto: m === CON_OBJETO ? p : null })
    }
  return out
}

/**
 * Para un Pokémon del .sav, sus evoluciones por intercambio y si ya puede:
 * [{ de, a, objeto, puede, faltaNivel }]
 */
export const opcionesDe = (s, lista, nivelMin) =>
  (lista || [])
    .filter((x) => x.de === s?.especie)
    .map((x) => {
      if (x.objeto) return { ...x, puede: s.objeto === x.objeto, faltaNivel: 0 }
      const falta = Math.max(0, (nivelMin || 0) - (s.nivel || 0))
      return { ...x, puede: falta === 0, faltaNivel: falta }
    })

// Estadísticas base de la 3.ª gen (las de la calculadora de Smogon, que van por generación)
const basesGen3 = async () => {
  const calc = await import('@smogon/calc')
  const g = calc.Generations.get(3)
  return (alias) => g.species.get(String(alias).replace(/[^a-z0-9]/g, ''))?.baseStats || null
}

/**
 * Evoluciona en el .sav vinculado de la run. s: el Pokémon del .sav (con pv y otid); opcion: de opcionesDe.
 * Devuelve { nombreCopia, mote, estadisticas, objetoGastado, juego } o lanza un error con el motivo.
 */
export const evolucionarEnElSav = async (partidaId, s, opcion) => {
  const lx = typeof window !== 'undefined' ? window.lockedex : null
  if (!lx?.leerSav || !lx?.escribirSav) throw new Error('Esto solo funciona en la aplicación de escritorio.')
  const ruta = localStorage.getItem(claveRutaSav(partidaId))
  if (!ruta) throw new Error('Vincula el .sav de la partida (Importar) para poder hacerlo.')
  if (!Number.isFinite(s?.pv) || !Number.isFinite(s?.otid)) throw new Error('Recarga el .sav para poder hacerlo (la copia guardada es de una versión anterior).')

  const [tablas, especies, base] = await Promise.all([cargar('gen3.json'), cargar('especies.json'), basesGen3()])
  const interna = {}
  tablas.especies.forEach((e, i) => e && !(e.p in interna) && (interna[e.p] = i))
  if (!(opcion.de in interna) || !(opcion.a in interna)) throw new Error('No encuentro esa especie en la tabla del juego.')
  const nombre = (alias) => especies?.[alias]?.en || alias

  // Se lee justo antes, por si el juego ha guardado desde que se abrió la ficha
  const archivo = await lx.leerSav(ruta)
  if (!archivo?.datos) throw new Error('No se pudo leer la partida.')
  const buffer = archivo.datos.buffer.slice(archivo.datos.byteOffset, archivo.datos.byteOffset + archivo.datos.byteLength)
  const r = evolucionarEnSav(buffer, {
    personalidad: s.pv,
    idEntrenador: s.otid,
    de: interna[opcion.de],
    a: interna[opcion.a],
    numeroA: tablas.especies[interna[opcion.a]].n,
    objeto: opcion.objeto || null,
    moteDe: codificarNombre(nombre(opcion.de), tablas.caracteres),
    moteA: codificarNombre(nombre(opcion.a), tablas.caracteres),
    baseDe: base(opcion.de),
    baseA: base(opcion.a)
  })
  // Y con el lector de siempre: tiene que salir de la nueva especie
  const leido = leerPartidaGen3(r.buffer, tablas)
  const ahora = [...leido.equipo, ...leido.cajas].find((p) => p.pv === s.pv && p.otid === s.otid)
  if (ahora?.especie !== opcion.a) throw new Error('La comprobación de la partida ha fallado: no se guarda nada.')

  const w = await lx.escribirSav({ ruta, datos: new Uint8Array(r.buffer), fechaLeida: archivo.fecha })
  if (!w?.ok)
    throw new Error(
      w?.motivo === 'cambiado'
        ? 'La partida ha cambiado mientras tanto (¿el juego está abierto?). No se ha tocado nada.'
        : 'No se pudo escribir la partida: ' + (w?.detalle || w?.motivo || '')
    )
  // Como cuando el emulador guarda: se relee y la run se pone al día (la evolución se apunta sola)
  window.dispatchEvent(new CustomEvent('lx:recargar-sav'))
  return { nombreCopia: w.nombreCopia, mote: r.mote, estadisticas: r.estadisticas, objetoGastado: r.objetoGastado, juego: r.juego, nuevoMote: ahora.mote }
}
