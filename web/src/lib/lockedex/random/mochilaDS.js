// Mochila inicial en Diamante, Perla y Platino: objetos que ya llevas al empezar la partida (mejoras de comodidad).
//
// Cómo empieza una partida nueva (pret/pokeplatinum, src/game_start.c, src/field_system.c y src/script_manager.c;
// pret/pokediamond hace lo mismo): StartNewSave vacía el guardado (Bag_Init pone la mochila a ceros), y al crear el
// campo, FieldSystem_SetLoadNewGameSpawnTask llama a FieldSystem_InitNewGameState, que ejecuta UNA vez el guion
// INIT_NEW_GAME (res/field/scripts/init_new_game.s). Es un miembro más del NARC de guiones (scr_seq.narc en Platino,
// scr_seq_release.narc en DP) y solo trae SetFlag/SetVar/InitSizeContestRecord/RandomizeJubilifeLottery/
// InitDailyRandomLevel y End. No se toca código (ni ARM9 ni overlays): se le añaden órdenes AddItem, y el NARC se
// vuelve a montar con escribirNARC, que ya admite miembros más largos.
//
// La orden AddItem (SCRCMD_ADDITEM = 0x007B, la misma en DP y Pt; pret: scrcmd_item.c / scrcmd_items.c) mide 8 bytes:
// 7B 00 | objeto u16 | cantidad u16 | variable de resultado u16. Llama a Bag_TryAddItem/Bag_AddItem, que elige el
// bolsillo del objeto (Objetos, Poké Balls, Medicinas…) y respeta su máximo (999, o 99 en MT/MO).
//
// La variable de resultado importa: debe ser una variable del guardado (0x4000..0x7FFF). Por debajo, el puntero sale
// NULL, y por encima (0x8000 en adelante, como VAR_RESULT) pasa por el gestor de guiones, que RunScript no crea. Por
// eso las órdenes se meten justo antes del ÚLTIMO SetVar del guion y usan su misma variable: el propio guion
// vuelve a poner después el valor de siempre (0x4040 = 9 en las tres ROMs).
//
// Todo se comprueba antes de tocar nada: el guion se recorre entero con una lista cerrada de órdenes y tamaños (si
// aparece otra, no es el que esperamos: null). Eso también demuestra que no hay saltos relativos que una inserción
// pudiera romper. No usa azar, así que no entra en el registro ni cambia la reproducibilidad.

import { leerNARC, escribirNARC } from './nds.js'

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

const FIN_TABLA = 0xfd13 // marca el final de la tabla de entradas del guion
const ORD_END = 0x0002
const ORD_SETFLAG = 0x001e
const ORD_SETVAR = 0x0028
const ORD_ADDITEM = 0x007b
// Órdenes que lleva el guion de partida nueva y lo que miden (2 bytes de orden + parámetros)
const TAM_ORDEN = { [ORD_SETFLAG]: 4, [ORD_SETVAR]: 6, 0x01c5: 2, 0x0250: 2, 0x027b: 2, [ORD_END]: 2 }
const ORDENES_CLAVE = [0x01c5, 0x0250, 0x027b] // InitSizeContestRecord, RandomizeJubilifeLottery, InitDailyRandomLevel

const MAX_CANTIDAD = 999 // BAG_MAX_QUANTITY_ITEM (pret/pokeplatinum, bag.c)
const MAX_CANTIDAD_MT = 99 // BAG_MAX_QUANTITY_TMHM
const MT_PRIMERA = 328 // TM01 … HM08 (objetos-gen4.json: ids 328–427)
const MT_ULTIMA = 427
const MAX_OBJETO = 467

/** Los objetos de la mejora: id de la 4.ª gen (objetos-gen4.json) y cantidad en la mochila */
export const OBJETOS_MOCHILA_DS = Object.freeze({ repelenteMaximo: 77, ultraBall: 2, carameloRaro: 50 })

/**
 * Recorre un guion: { fin (posición de End), setVars: [{ o, variable }] } o null si no cuadra con el de partida nueva.
 */
const recorrerGuion = (b) => {
  if (b.length < 8 || u32(b, 0) !== 2 || u16(b, 4) !== FIN_TABLA) return null // una sola entrada, justo detrás de la marca
  const setVars = []
  const vistas = new Set()
  let o = 6
  while (o + 2 <= b.length) {
    const orden = u16(b, o)
    const tam = TAM_ORDEN[orden]
    if (!tam || o + tam > b.length) return null
    vistas.add(orden)
    if (orden === ORD_SETVAR) setVars.push({ o, variable: u16(b, o + 2) })
    if (orden === ORD_END) return o + 2 === b.length || b.slice(o + 2).every((x) => x === 0) ? { fin: o, setVars, vistas } : null
    o += tam
  }
  return null
}

/**
 * Busca el guion de partida nueva. an = lo que devuelve analizarDS (an.guiones: número del NARC de guiones).
 * Devuelve { guion (miembro), insercion (posición), variable (de resultado), tam } o null si no es fiable
 * (no se encuentra, o hay más de uno que lo parezca).
 */
export const buscarMochilaInicialDS = (nds, an) => {
  if (an?.guiones === null || an?.guiones === undefined) return null
  let narc
  try {
    narc = leerNARC(nds.leer(an.guiones))
  } catch {
    return null
  }
  const candidatos = []
  narc.archivos.forEach((b, guion) => {
    const r = recorrerGuion(b)
    if (!r || r.setVars.length < 2 || !ORDENES_CLAVE.every((x) => r.vistas.has(x))) return
    // y las tres órdenes sueltas seguidas, como en init_new_game.s
    let juntas = false
    for (let o = 6; o + 6 <= r.fin; o++) if (u16(b, o) === ORDENES_CLAVE[0] && u16(b, o + 2) === ORDENES_CLAVE[1] && u16(b, o + 4) === ORDENES_CLAVE[2]) juntas = true
    // la lista de SetFlag es larga (decenas) en las tres ROMs
    let flags = 0
    for (let o = 6; o + 4 <= r.fin && u16(b, o) === ORD_SETFLAG; o += 4) flags++
    if (!juntas || flags < 8) return
    const ultimo = r.setVars[r.setVars.length - 1]
    if (ultimo.variable < 0x4000 || ultimo.variable >= 0x8000) return
    candidatos.push({ guion, insercion: ultimo.o, variable: ultimo.variable, tam: b.length })
  })
  return candidatos.length === 1 ? candidatos[0] : null
}

/**
 * Añade al guion de partida nueva un AddItem por objeto. objetos = [[idObjeto, cantidad], …] (ids de la 4.ª gen).
 * cambiados = Map(número de archivo → bytes) con lo que el motor ya cambió: si el NARC de guiones está ahí se parte
 * de ESE (los demás cambios de guiones se conservan) y el resultado se vuelve a poner. Llámala la última de las que
 * tocan los guiones. Devuelve el mismo Map.
 */
export const aplicarMochilaInicialDS = (nds, an, hallazgo, objetos, cambiados = new Map()) => {
  if (!hallazgo) return cambiados
  const lista = (objetos || []).filter(([, n]) => n > 0)
  if (!lista.length) return cambiados
  for (const [id, n] of lista) {
    if (!Number.isInteger(id) || id < 1 || id > MAX_OBJETO) throw new Error(`Objeto fuera de rango: ${id}`)
    const tope = id >= MT_PRIMERA && id <= MT_ULTIMA ? MAX_CANTIDAD_MT : MAX_CANTIDAD
    if (!Number.isInteger(n) || n > tope) throw new Error(`Cantidad no válida para el objeto ${id}: ${n} (máximo ${tope})`) // GetVar tomaría ≥ 0x4000 por una variable
  }
  const base = cambiados.get(an.guiones) ?? nds.leer(an.guiones)
  const narc = leerNARC(base)
  const viejo = narc.archivos[hallazgo.guion]
  // el miembro puede haber cambiado de sitio dentro del NARC en otra fase: se vuelve a comprobar
  const r = viejo && recorrerGuion(viejo)
  const ultimo = r?.setVars[r.setVars.length - 1]
  if (!ultimo || ultimo.o !== hallazgo.insercion || ultimo.variable !== hallazgo.variable) throw new Error('El guion de partida nueva no es el que se encontró.')
  const nuevo = new Uint8Array(viejo.length + lista.length * 8)
  nuevo.set(viejo.subarray(0, hallazgo.insercion), 0)
  lista.forEach(([id, n], k) => {
    const o = hallazgo.insercion + k * 8
    nuevo.set([ORD_ADDITEM & 0xff, ORD_ADDITEM >> 8, id & 0xff, id >> 8, n & 0xff, n >> 8, hallazgo.variable & 0xff, hallazgo.variable >> 8], o)
  })
  nuevo.set(viejo.subarray(hallazgo.insercion), hallazgo.insercion + lista.length * 8)
  narc.archivos[hallazgo.guion] = nuevo
  cambiados.set(an.guiones, escribirNARC(narc))
  return cambiados
}
