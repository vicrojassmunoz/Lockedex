// Los premios de la ruleta escritos en la partida (.sav) vinculada a la run. Se lee justo antes de escribir, se
// comprueba que la partida es de la run y el proceso principal deja su copia de seguridad (escribirSav).
import { getGameStore, patch } from '$lib/store'
import { cargar, norm } from './datos.js'
import { claveRutaSav, claveSav, admitirSav } from './equipo.js'
import { leerPartida, SAV_DE_JUEGO } from './partida.js'
import { leerPartidaSav, tablasGen4 } from './sav/leer.js'
import { darObjetoGen3, cambiarPokemonGen3 } from './sav/premiosGen3.js'
import { darObjetoGen4, cambiarPokemonGen4 } from './sav/premiosGen4.js'
import * as huevos3 from './sav/huevosGen3.js'
import * as huevos4 from './sav/huevosGen4.js'
import { generarHuevos, paraSavGen3, paraSavGen4 } from './egglocke.js'
import { basesGen3 } from './evoIntercambio.js'
import { leerRandom, nivelVariocolor } from './random/registro.js'
import { objetoElegible, MT_ORIGINAL } from './ruleta.js'
import { t } from './idioma.js'

const lx = () => (typeof window !== 'undefined' ? window.lockedex : null)

export const juegoSavDe = (partida) => SAV_DE_JUEGO[partida?.juego] || null
const genDe = (juegoSav) => (['rfvh', 'rz', 'esmeralda'].includes(juegoSav) ? 3 : 4)

/** La partida vinculada, leída ahora: { ruta, fecha, nombre, buffer, sav } o un error con el motivo */
export const abrirSav = async (id) => {
  if (!lx()?.leerSav) throw new Error(t('Esto solo funciona en la aplicación de escritorio.', 'This only works in the desktop app.'))
  const ruta = localStorage.getItem(claveRutaSav(id))
  if (!ruta) throw new Error(t('Vincula el .sav de la partida para cobrar el premio.', 'Link the run’s .sav to claim the prize.'))
  const r = await lx().leerSav(ruta)
  if (!r?.datos) throw new Error(t('No se pudo leer la partida.', 'Could not read the save.'))
  const buffer = r.datos.buffer.slice(r.datos.byteOffset, r.datos.byteOffset + r.datos.byteLength)
  const sav = await leerPartidaSav(buffer)
  const admitida = admitirSav(leerPartida(id), sav, false, false)
  if (!admitida.ok) throw new Error(admitida.motivo)
  return { ruta: r.ruta, fecha: r.fecha, nombre: r.nombre, buffer, sav }
}

const escribir = async (abierta, buffer) => {
  const w = await lx().escribirSav({ ruta: abierta.ruta, datos: new Uint8Array(buffer), fechaLeida: abierta.fecha })
  if (!w?.ok)
    throw new Error(
      w?.motivo === 'cambiado'
        ? t('La partida ha cambiado mientras tanto (¿el juego está abierto?). No se ha tocado nada.', 'The save changed meanwhile (is the game open?). Nothing was touched.')
        : t('No se pudo escribir la partida: ', 'Could not write the save: ') + (w?.detalle || w?.motivo || '')
    )
  return w.nombreCopia
}

/** Lo que hace falta para elegir: nombres de objetos, MT, movimientos, habilidades y especies de ese juego */
export const datosRuleta = async (id) => {
  const partida = leerPartida(id)
  const juegoSav = juegoSavDe(partida)
  const gen = genDe(juegoSav)
  const [tablas, claves, objetos, movs, habs, huevos, genero] = await Promise.all([
    gen === 3 ? cargar('gen3.json') : tablasGen4(),
    cargar(`objetos-gen${gen}.json`),
    cargar('objetos.json'),
    cargar('movimientos.json'),
    cargar('habilidades.json'),
    cargar(`huevos-gen${gen}.json`),
    cargar('huevos-gen4.json')
  ])
  const random = leerRandom(id)
  const movPorId = {}
  for (const m of Object.values(movs)) movPorId[m.id] = m
  const nombre = (x) => (x ? t(x.es, x.en) : '')
  const nombreMov = (n) => nombre(movPorId[n]) || `#${n}`
  const nombreHab = (alias) => nombre(habs[alias]) || nombre(Object.values(habs).find((h) => norm(h.en) === norm(alias))) || alias || '—'
  const interna = {}
  if (gen === 3) tablas.especies.forEach((e, i) => e && !(e.p in interna) && (interna[e.p] = i))
  const datos = {
    gen,
    juegoSav,
    tablas,
    random,
    nombreMov,
    nombreHab,
    objetos: claves
      .map((k, i) => ({ id: i, clave: k, nombre: nombre(objetos[k]) || k, otro: `${objetos[k]?.es} ${objetos[k]?.en}` }))
      .filter((o) => objetoElegible(juegoSav, o.id, o.clave))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    mt: (random?.mt || MT_ORIGINAL[gen]).map((mov, i) => ({
      id: claves.indexOf('tm01') + i,
      nombre: `${t('MT', 'TM')}${String(i + 1).padStart(2, '0')} · ${nombreMov(mov)}`,
      otro: `MT${i + 1} TM${i + 1} ${movPorId[mov]?.es} ${movPorId[mov]?.en}`
    })),
    proporcion: (p) => genero.genero[p.numero],
    huevoMovs: (p) => (gen === 3 ? huevos.huevo?.[interna[p.especie]] : huevos.huevo?.[p.numero]) || [],
    pp: (n) => genero.pp[n] || 10,
    // las dos habilidades de la especie (las de la ROM, si es aleatoria): [{ slot, numero, nombre }]
    habilidades: (p) => {
      const suyas = random?.especies?.[p.especie]?.habilidades
      let lista
      if (suyas?.length) lista = suyas.map((h, slot) => ({ slot, numero: gen === 4 ? tablas.habilidades.findIndex((x) => x && norm(x) === norm(h)) : slot, nombre: nombreHab(h) }))
      else if (gen === 3) lista = (tablas.especies[interna[p.especie]]?.h || []).map((h, slot) => ({ slot, numero: slot, nombre: nombreHab(h) }))
      else lista = (tablas.especies[p.numero]?.h || []).map((h, slot) => ({ slot, numero: h, nombre: nombreHab(tablas.habilidades[h]) }))
      return lista.filter((h, i) => (gen === 3 || h.numero > 0) && lista.findIndex((x) => x.nombre === h.nombre) === i)
    }
  }
  // a cuál se puede cambiar: la otra (en 3.ª gen la que tiene la dice su bit; en 4.ª, el número guardado)
  datos.otrasHabilidades = (p) =>
    datos.habilidades(p).filter((h) => (gen === 3 ? h.slot !== p.habilidadSlot : norm(tablas.habilidades[h.numero]) !== norm(p.habilidad)))
  return datos
}

// Al cambiar la personalidad, la run tiene que seguir reconociendo a ese Pokémon: se cambia donde esté apuntada
const conPersonalidad = (x, antes, ahora, otid) => {
  if (Array.isArray(x)) return x.map((y) => conPersonalidad(y, antes, ahora, otid))
  if (!x || typeof x !== 'object') return x
  const out = {}
  for (const [k, v] of Object.entries(x)) out[k] = conPersonalidad(v, antes, ahora, otid)
  if (out.pv === antes && out.otid === otid) out.pv = ahora
  return out
}
const cambiarPersonalidad = (id, antes, ahora, otid) => {
  const datos = leerPartida(id)?.datos || {}
  const parche = {}
  for (const [k, v] of Object.entries(datos)) {
    const nuevo = conPersonalidad(v, antes, ahora, otid)
    if (JSON.stringify(nuevo) !== JSON.stringify(v)) parche[k] = nuevo
  }
  if (Object.keys(parche).length) getGameStore(id).update(patch(parche))
  try {
    const guardado = JSON.parse(localStorage.getItem(claveSav(id)) || 'null')
    if (guardado) localStorage.setItem(claveSav(id), JSON.stringify(conPersonalidad(guardado, antes, ahora, otid)))
  } catch {}
}

export const darObjeto = async (id, objeto, cantidad = 1) => {
  const a = await abrirSav(id)
  const dar = a.sav.gen === 4 ? darObjetoGen4 : darObjetoGen3
  return escribir(a, dar(a.buffer, objeto, cantidad).buffer)
}

/** p: el Pokémon del .sav; cambios: los de cambiarPokemonGen3/4 (naturaleza, variocolor, perfectos…) */
export const cambiarPokemon = async (id, p, cambios, datos) => {
  const a = await abrirSav(id)
  if (![...a.sav.equipo, ...a.sav.cajas].some((x) => x.pv === p.pv && x.otid === p.otid)) throw new Error(t('Ese Pokémon ya no está en la partida.', 'That Pokémon is no longer in the save.'))
  const pedido = { personalidad: p.pv, idEntrenador: p.otid, proporcion: datos.proporcion(p), umbral: 8 << nivelVariocolor(id), ...cambios }
  let r
  if (datos.gen === 4) r = cambiarPokemonGen4(a.buffer, { ...pedido, base: datos.tablas.especies[p.numero]?.b })
  else {
    const base = await basesGen3()
    r = cambiarPokemonGen3(a.buffer, { ...pedido, base: base(p.especie) })
  }
  const copia = await escribir(a, r.buffer)
  if (r.personalidad !== p.pv) cambiarPersonalidad(id, p.pv, r.personalidad, p.otid)
  return copia
}

/** Un huevo al azar (o legendario) al PC; devuelve el nombre de lo que lleva dentro */
export const darHuevo = async (id, datos, legendario) => {
  const partida = leerPartida(id)
  const opciones = { cantidad: 1, basicas: !legendario, sinLegendarios: !legendario, soloLegendarios: legendario, sinRepetir: false }
  const { lista } = await generarHuevos(datos.gen, opciones)
  if (!lista.length) throw new Error(t('No encuentro ninguna especie para el huevo.', 'No species found for the egg.'))
  const a = await abrirSav(id)
  let r
  if (datos.gen === 4) {
    const huevos = await paraSavGen4(lista, { rapida: true, movimientosHuevo: true, random: datos.random })
    r = huevos4.meterHuevos(a.buffer, huevos, await tablasGen4())
  } else {
    const huevos = await paraSavGen3(lista, partida.info.grupo, { rapida: true, movimientosHuevo: !datos.random?.aprendizaje, aprendizajeRandom: datos.random?.aprendizaje || null })
    r = huevos3.meterHuevos(a.buffer, huevos, { version: huevos3.VERSION_JUEGO[partida.juego] || 4 })
  }
  await escribir(a, r.buffer)
  return { especie: lista[0].alias, caja: r.colocados[0].caja + 1 }
}
