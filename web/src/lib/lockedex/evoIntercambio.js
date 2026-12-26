// Regla «Evoluciones por intercambio desde el .sav»: quién puede evolucionar sin intercambiarlo y la
// evolución en sí (Lockedex cambia la especie en el .sav vinculado, con el juego cerrado). GBA (3.ª gen) y
// Diamante, Perla y Platino.
// Las evoluciones son las del juego (lx/evoluciones-gen3.json y -gen4.json, de pret); en la 3.ª, con los
// cambios del randomizer de Lockedex encima: si la ROM ya las cambió (Kadabra al Nv. 37…), ya no son por intercambio.
import { t } from './idioma.js'
import { cargar } from './datos.js'
import { leerRandom } from './random/registro.js'
import { claveRutaSav, admitirSav } from './equipo.js'
import { leerPartida } from './partida.js'
import { leerPartidaGen3 } from './sav/gen3.js'
import { evolucionarEnSav, codificarNombre } from './sav/evolucionGen3.js'
import { evolucionarEnSavDS, codificarNombreDS } from './sav/evolucionGen4.js'
import { juegoDeDS } from './sav/gen4.js'
import { tablasGen4, leerPartidaSav } from './sav/leer.js'

const INTERCAMBIO = 5
const CON_OBJETO = 6
const BELLEZA = 15

// Feebas evoluciona por belleza (Pokocubos o Pokochos). Desde el .sav, con la misma regla: al Nv. 20 y
// llevando una Piedra Agua, que se gasta. 97 es la Piedra Agua en la 3.ª gen
const FEEBAS = { de: 'feebas', a: 'milotic', nivel: 20, belleza: true }
const feebas = (gen) => ({ ...FEEBAS, objeto: gen === 4 ? 'waterstone' : 97 })

/** Nivel mínimo de la regla (0 = cualquiera) o null si está apagada */
export const nivelDeRegla = (reglas) => {
  const v = reglas?.evoIntercambio
  return v === undefined || v === null || v === '' || v === false ? null : +v || 0
}

/** Las evoluciones por intercambio de la run: [{ de, a, objeto }]: en la 3.ª gen, objeto es su número;
 *  en la 4.ª, su clave de objetos.json */
export const evolucionesPorIntercambio = async (partidaId = null, gen = 3) => {
  if (gen === 4) {
    // En HeartGold y SoulSilver aún no se puede escribir en la partida: no se ofrece
    try {
      if (JSON.parse(localStorage.getItem(`lockedex.sav.${partidaId}`) || 'null')?.juego === 'hgss') return []
    } catch {}
    const d4 = await cargar('evoluciones-gen4.json')
    // con una ROM aleatoria de Lockedex que las cambió («Evolucionar sin intercambiar»), esas ya no son por
    // intercambio: evolucionan por nivel o subiendo de nivel con el objeto
    let cambios4 = []
    try {
      cambios4 = leerRandom(partidaId)?.evoluciones || []
    } catch {}
    const out4 = []
    for (const [de, lista] of Object.entries(d4?.especies || {}))
      for (const [m, p, a] of lista) if ((m === 'TRADE' || m === 'TRADE_WITH_HELD_ITEM') && !cambios4.some((e) => e.de === de && e.a === a)) out4.push({ de, a, objeto: m === 'TRADE' ? null : p })
    if ((d4?.especies?.feebas || []).some(([m]) => m === 'LEVEL_BEAUTY') && !cambios4.some((e) => e.de === 'feebas')) out4.push(feebas(4))
    return out4
  }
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
      else if (m === BELLEZA && de === FEEBAS.de) out.push(feebas(3))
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
      if (x.objeto) {
        const lleva = typeof x.objeto === 'string' ? s.objetoClave === x.objeto : s.objeto === x.objeto
        const faltaNivel = Math.max(0, (x.nivel || 0) - (s.nivel || 0))
        return { ...x, lleva, puede: lleva && !faltaNivel, faltaNivel }
      }
      const falta = Math.max(0, (nivelMin || 0) - (s.nivel || 0))
      return { ...x, puede: falta === 0, faltaNivel: falta }
    })

// Estadísticas base de la 3.ª gen (las de la calculadora de Smogon, que van por generación)
export const basesGen3 = async () => {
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
  if (!lx?.leerSav || !lx?.escribirSav) throw new Error(t('Esto solo funciona en la aplicación de escritorio.', 'This only works in the desktop app.'))
  const ruta = localStorage.getItem(claveRutaSav(partidaId))
  if (!ruta) throw new Error(t('Vincula el .sav de la partida (Importar) para poder hacerlo.', 'Link the run\'s .sav (Import) to do this.'))
  if (!Number.isFinite(s?.pv) || !Number.isFinite(s?.otid)) throw new Error(t('Recarga el .sav para poder hacerlo (la copia guardada es de una versión anterior).', 'Reload the .sav to do this (the stored copy is from an older version).'))

  // Se lee justo antes, por si el juego ha guardado desde que se abrió la ficha
  const archivo = await lx.leerSav(ruta)
  if (!archivo?.datos) throw new Error(t('No se pudo leer la partida.', 'The save could not be read.'))
  const buffer = archivo.datos.buffer.slice(archivo.datos.byteOffset, archivo.datos.byteOffset + archivo.datos.byteLength)
  // y no se escribe en una partida que la run no admitiría: de otro juego, de otro entrenador o de un ROM hack de DS
  const admitida = admitirSav(leerPartida(partidaId), await leerPartidaSav(buffer), false, false)
  if (!admitida.ok) throw new Error(admitida.motivo)
  const r = juegoDeDS(buffer) ? await evolucionDS(buffer, s, opcion, partidaId) : await evolucionGBA(buffer, s, opcion)

  const w = await lx.escribirSav({ ruta, datos: new Uint8Array(r.buffer), fechaLeida: archivo.fecha })
  if (!w?.ok)
    throw new Error(
      w?.motivo === 'cambiado'
        ? t('La partida ha cambiado mientras tanto (¿el juego está abierto?). No se ha tocado nada.', 'The save changed in the meantime (is the game open?). Nothing was touched.')
        : t('No se pudo escribir la partida: ', 'The save could not be written: ') + (w?.detalle || w?.motivo || '')
    )
  // Como cuando el emulador guarda: se relee y la run se pone al día (la evolución se apunta sola)
  window.dispatchEvent(new CustomEvent('lx:recargar-sav'))
  return { nombreCopia: w.nombreCopia, mote: r.mote, estadisticas: r.estadisticas, objetoGastado: r.objetoGastado, juego: r.juego, nuevoMote: r.ahora?.mote }
}

// En la 4.ª gen la habilidad se escribe en la partida: en una ROM aleatoria de Lockedex tiene que ser la de la
// especie en esa ROM. El registro la guarda por nombre («speed-boost») y aquí se vuelve a su número
export const habilidadesDS = async (partidaId, alias, originales) => {
  const registro = leerRandom(partidaId)
  const propias = registro?.especies?.[alias]?.habilidades
  const cambiadas = (registro?.ajustes?.habilidades?.modo || 'mantener') !== 'mantener'
  // con las habilidades aleatorizadas no vale volver a las del juego: sin la de la ROM, no se escribe
  if (!propias?.length) {
    if (cambiadas) throw new Error(t('El registro de tu ROM no tiene la habilidad de esa especie: no se toca nada.', 'Your ROM\'s record does not have that species\' ability: nothing is touched.'))
    return originales
  }
  const numero = {}
  for (const h of Object.values((await cargar('habilidades.json')) || {})) if (h.id <= 123) numero[String(h.en).toLowerCase().replace(/[^a-z0-9]+/g, '-')] = h.id
  const lista = propias.map((n) => numero[n])
  if (lista.some((n) => !n)) throw new Error(t('No reconozco la habilidad que tiene esa especie en tu ROM: no se toca nada.', 'I don\'t recognise the ability that species has in your ROM: nothing is touched.'))
  return [lista[0], lista[1] || 0]
}

// 4.ª gen: números nacionales, habilidades y bases de la 4.ª gen (gen4.json, de pret)
const evolucionDS = async (buffer, s, opcion, partidaId) => {
  const [tablas, especies] = await Promise.all([tablasGen4(), cargar('especies.json')])
  const num = (alias) => tablas.especies.findIndex((e) => e?.p === alias)
  const de = num(opcion.de)
  const a = num(opcion.a)
  if (de < 1 || a < 1) throw new Error(t('No encuentro esa especie en la tabla del juego.', 'I can\'t find that species in the game\'s table.'))
  const objeto = opcion.objeto ? tablas.objetos.indexOf(opcion.objeto) : null
  if (opcion.objeto && objeto < 1) throw new Error(t('No encuentro ese objeto en la tabla del juego.', 'I can\'t find that item in the game\'s table.'))
  return evolucionarEnSavDS(
    buffer,
    {
      personalidad: s.pv,
      idEntrenador: s.otid,
      de,
      a,
      objeto,
      nombreA: codificarNombreDS(especies?.[opcion.a]?.en || opcion.a, tablas.caracteres),
      habilidadesA: await habilidadesDS(partidaId, opcion.a, tablas.especies[a].h),
      baseDe: tablas.especies[de].b,
      baseA: tablas.especies[a].b
    },
    tablas
  )
}

const evolucionGBA = async (buffer, s, opcion) => {
  const [tablas, especies, base] = await Promise.all([cargar('gen3.json'), cargar('especies.json'), basesGen3()])
  const interna = {}
  tablas.especies.forEach((e, i) => e && !(e.p in interna) && (interna[e.p] = i))
  if (!(opcion.de in interna) || !(opcion.a in interna)) throw new Error(t('No encuentro esa especie en la tabla del juego.', 'I can\'t find that species in the game\'s table.'))
  const nombre = (alias) => especies?.[alias]?.en || alias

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
  if (ahora?.especie !== opcion.a) throw new Error(t('La comprobación de la partida ha fallado: no se guarda nada.', 'The save check failed: nothing is saved.'))
  return { ...r, ahora }
}
