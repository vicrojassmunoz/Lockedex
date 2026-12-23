// Mochila inicial en Diamante, Perla y Platino: objetos que llegan a la mochila en la escena en que tu madre te da las
// deportivas (las Zapatillas de correr), al salir de casa por primera vez en Pueblo Hojas (mejoras de comodidad).
//
// Por qué ahí y no al crear la partida: el primer intento metía órdenes AddItem en el guion INIT_NEW_GAME (pret/pokeplatinum,
// res/field/scripts/init_new_game.s, que corre dentro de FieldSystem_InitNewGameState). Probado en DeSmuME en Perla y en
// Platino, el juego se cuelga tras la noticia de la tele del Lago Veraz (pantalla negra); agrandar ese guion sin AddItem no
// lo cuelga, así que el fallo es ejecutar AddItem en ese contexto, antes de que el campo esté en marcha.
// La escena de la madre es un guion normal del mapa, con el campo ya funcionando, y es de una sola vez: la misma que da
// las deportivas (SCRCMD_GIVERUNNINGSHOES = 0x015A, scrcmd_system_flags.c), que se queda sin repetir porque el propio
// guion cambia su variable de estado después.
//
// Cómo es la escena en las tres ROMs (miembro 981 de scr_seq_release.narc en DP; 1055 de scr_seq.narc en Platino; es el
// guion de «Twinleaf Town», el de las cadenas 7 a 10 del texto de ese lugar):
//   2C 00 07           Message 7      (la madre: «espera, toma esto…»)
//   5A 01              GiveRunningShoes
//   CD 00 00           BufferPlayerName 0
//   2C 00 08           Message 8      («¡<nombre> ha recibido deportivas!»)
//
// Los guiones de 4.ª gen llevan saltos relativos (Goto, GotoIf, la tabla de entradas…): meter bytes en medio los rompería
// todos los que cruzan el sitio. Por eso NO se inserta: los 8 bytes «GiveRunningShoes + BufferPlayerName + Message 8» se
// sustituyen por un Goto (16 00 + desplazamiento de 32 bits, relativo al final de la orden: ctx->scriptPtr + ReadWord en
// scrcmd.c, comprobado en el propio guion con otros Goto) hacia un trozo nuevo AÑADIDO AL FINAL del miembro. Ese trozo
// repite GiveRunningShoes, hace los AddItem, repite BufferPlayerName y Message 8 y vuelve con otro Goto a lo que seguía.
// Así nada de lo que había se mueve de sitio y el resto del guion queda igual.
//
// El mensaje de la madre: si hay textos y tabla de caracteres, el trozo nuevo sigue la escena (tras «ha recibido deportivas»,
// su fanfarria 4E 00 xx xx y la espera 4F 00, que están justo detrás de los 8 bytes) con un Message propio: una cadena
// NUEVA añadida al final del archivo de textos del lugar (501 en DP, 557 en Pt de msg.narc / pl_msg.narc; Message lleva un
// u8, y los dos archivos tienen unas 40 cadenas). Dice «¡Y toma también esto!» y cada objeto con su cantidad. El nombre de
// cada objeto sale del propio juego (archivo de nombres de objeto: 344 en DP, 392 en Pt, la cadena número id de objeto),
// así sale en el idioma de la ROM; la frase de la madre, solo en español e inglés (otro idioma: inglés). Dos líneas por
// caja, con 0xE000 de salto de línea y 0x25BC de «espera a que pulses» (los códigos de textoDS.js). Sin tabla de
// caracteres o con otro banco distinto, no hay mensaje y los objetos se dan igual, en silencio.
//
// AddItem (SCRCMD_ADDITEM = 0x007B, la misma en DP y Pt) mide 8 bytes: 7B 00 | objeto u16 | cantidad u16 | variable de
// resultado u16, y llama a Bag_TryAddItem (bolsillo según el objeto; máximo 999, o 99 en MT/MO). La variable de resultado
// es VAR_RESULT (0x800C), la misma que usa este guion en otras órdenes (el campo ya tiene gestor de guiones).
//
// Todo se comprueba antes de tocar nada: el patrón exacto tiene que estar UNA sola vez en todo el NARC (con los dos números
// de mensaje seguidos), el miembro tiene que acabar en End, y ningún entero de 32 bits del miembro, mirado como
// desplazamiento relativo, puede caer dentro de los bytes que se sustituyen (si no, null). No usa azar: no entra en el
// registro ni cambia la reproducibilidad. Con la mejora apagada la ROM sale igual, byte a byte.

import { leerNARC, escribirNARC } from './nds.js'
import { leerTextos, escribirTextos, tablasTexto, textoACodigos } from './textoDS.js'

const ORD_ADDITEM = 0x007b
const ORD_GOTO = 0x0016
const VAR_RESULT = 0x800c
// Los 8 bytes que se sustituyen, precedidos del Message anterior (2C 00 nn): 5A 01 | CD 00 00 | 2C 00 mm
const PREVIO = [0x2c, 0x00] // ... nn
const SUSTITUIDO = [0x5a, 0x01, 0xcd, 0x00, 0x00, 0x2c, 0x00] // ... mm
const TAM_SUSTITUIDO = 8
const ORD_MESSAGE = 0x002c
// Archivos de textos (índice dentro de msg.narc o pl_msg.narc): el de Pueblo Hojas y el de nombres de objeto
const BANCOS = { dp: { escena: 501, objetos: 344 }, pt: { escena: 557, objetos: 392 }, hgss: { escena: 545, objetos: 222 } }
const CODIGO_SALTO = 0xe000
const CODIGO_ESPERA = 0x25bc // «▼»: espera a que pulses y borra la caja
const FRASES = { es: '¡Y toma también esto!', en: 'And take these too!' }

const MAX_CANTIDAD = 999 // BAG_MAX_QUANTITY_ITEM (pret/pokeplatinum, bag.c)
const MAX_CANTIDAD_MT = 99 // BAG_MAX_QUANTITY_TMHM
const MT_PRIMERA = 328 // TM01 … HM08 (objetos-gen4.json: ids 328–427)
const MT_ULTIMA = 427
const MAX_OBJETO = 467

/** Los objetos de la mejora: id de la 4.ª gen (objetos-gen4.json) y cantidad en la mochila */
export const OBJETOS_MOCHILA_DS = Object.freeze({ repelenteMaximo: 77, velozBall: 15, carameloRaro: 50, escamaCorazon: 93 })

const i32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) | 0
const pone32 = (b, o, v) => { b[o] = v & 0xff; b[o + 1] = (v >> 8) & 0xff; b[o + 2] = (v >> 16) & 0xff; b[o + 3] = (v >> 24) & 0xff }

/** Posiciones de la escena de las deportivas dentro de un guion (el inicio de «5A 01 CD 00 00 2C 00 mm») */
const buscarEscena = (b) => {
  const r = []
  for (let o = 3; o + TAM_SUSTITUIDO <= b.length; o++) {
    if (!SUSTITUIDO.every((x, k) => b[o + k] === x)) continue
    if (b[o - 3] !== PREVIO[0] || b[o - 2] !== PREVIO[1]) continue
    if (b[o + 7] !== b[o - 1] + 1) continue // Message n, …, Message n+1
    r.push(o)
  }
  return r
}

/** ¿Algún entero de 32 bits del guion, leído como salto relativo, cae dentro de los bytes que se van a sustituir? */
const hayAlgunSaltoDentro = (b, o) => {
  for (let p = 0; p + 4 <= b.length; p++) {
    const destino = p + 4 + i32(b, p)
    if (destino > o && destino < o + TAM_SUSTITUIDO) return true
  }
  return false
}

/** ¿Acaba el guion en End (0x0002), salvo relleno de ceros? Lo que se añade al final no puede ser alcanzado por caída. */
const acabaEnEnd = (b) => {
  let e = b.length
  while (e > 0 && b[e - 1] === 0) e--
  return e > 0 && e < b.length && b[e - 1] === 0x02
}

/**
 * Busca la escena en que la madre da las deportivas. an = lo que devuelve analizarDS (an.guiones: número del NARC de
 * guiones). Devuelve { guion (miembro), pos (inicio de los 8 bytes), tam } o null si no es fiable
 * (no se encuentra, hay más de una, o falla alguna comprobación).
 */
export const buscarMochilaInicialDS = (nds, an) => {
  if (an?.guiones === null || an?.guiones === undefined) return null
  if (an.juego?.familia === 'hgss') return buscarEscenaHGSS(nds, an)
  let narc
  try {
    narc = leerNARC(nds.leer(an.guiones))
  } catch {
    return null
  }
  const candidatos = []
  narc.archivos.forEach((b, guion) => {
    for (const pos of buscarEscena(b)) candidatos.push({ guion, pos, tam: b.length })
  })
  if (candidatos.length !== 1) return null
  const c = candidatos[0]
  const b = narc.archivos[c.guion]
  if (!acabaEnEnd(b) || hayAlgunSaltoDentro(b, c.pos)) return null
  // justo detrás: PlayFanfare (4E 00 + u16) y WaitFanfare (4F 00); sin ellos no se pone mensaje propio
  c.fanfarria = b[c.pos + 8] === 0x4e && b[c.pos + 9] === 0 && b[c.pos + 12] === 0x4f && b[c.pos + 13] === 0
  return c
}

/**
 * Añade al archivo de textos del lugar la cadena de la madre y devuelve su número (u8), o null si no se puede.
 * Parte del msg.narc que ya haya en `cambiados` y lo vuelve a poner.
 */
const anadirMensaje = (nds, an, lista, cambiados, texto) => {
  const bancos = BANCOS[an?.juego?.familia]
  if (!bancos || !texto?.caracteres || an.textos === null || an.textos === undefined) return null
  try {
    const msg = leerNARC(cambiados.get(an.textos) ?? nds.leer(an.textos))
    const escena = msg.archivos[bancos.escena] && leerTextos(msg.archivos[bancos.escena])
    const objetos = msg.archivos[bancos.objetos] && leerTextos(msg.archivos[bancos.objetos]).textos
    // el archivo de la escena lleva «ha recibido…» (cadena 8) con el código de color 0xFF00; Message solo lleva un u8
    if (!escena || !objetos || escena.textos.length > 200) return null
    if (an.juego.familia === 'hgss' ? escena.textos.length < 6 : escena.textos.length < 9 || !escena.textos[8].includes(0xff00)) return null
    const tb = tablasTexto(texto.caracteres)
    const frase = textoACodigos(FRASES[texto.idioma] || FRASES.en, tb)
    const lineas = [frase]
    for (const [id, n] of lista) {
      const nombre = objetos[id]
      const resto = textoACodigos(` x${n}`, tb)
      if (!nombre?.length || nombre.some((c) => c >= 0xfffe) || !resto) return null // un código de control en el nombre: no se toca
      lineas.push([...nombre, ...resto])
    }
    if (!frase) return null
    // dos líneas por caja; al final de cada caja, la espera
    const cs = []
    for (let i = 0; i < lineas.length; i += 2) {
      cs.push(...lineas[i])
      if (lineas[i + 1]) cs.push(CODIGO_SALTO, ...lineas[i + 1])
      cs.push(CODIGO_ESPERA)
    }
    const id = escena.textos.length
    escena.textos.push(cs)
    msg.archivos[bancos.escena] = escribirTextos(escena)
    cambiados.set(an.textos, escribirNARC(msg))
    return id
  } catch {
    return null
  }
}

/**
 * Hace que la escena de las deportivas también dé los objetos. objetos = [[idObjeto, cantidad], …] (ids de la 4.ª gen).
 * cambiados = Map(número de archivo → bytes) con lo que el motor ya cambió: si el NARC de guiones está ahí se parte
 * de ESE (los demás cambios de guiones se conservan) y el resultado se vuelve a poner. Llámala la última de las que
 * tocan los guiones. Devuelve el mismo Map.
 * texto = { idioma ('es', 'en'…), caracteres (gen4.json) } para el mensaje de la madre (opcional: sin él, en silencio).
 */
export const aplicarMochilaInicialDS = (nds, an, hallazgo, objetos, cambiados = new Map(), texto = null) => {
  if (!hallazgo) return cambiados
  const lista = (objetos || []).filter(([, n]) => n > 0)
  if (!lista.length) return cambiados
  for (const [id, n] of lista) {
    if (!Number.isInteger(id) || id < 1 || id > MAX_OBJETO) throw new Error(`Objeto fuera de rango: ${id}`)
    const tope = id >= MT_PRIMERA && id <= MT_ULTIMA ? MAX_CANTIDAD_MT : MAX_CANTIDAD
    if (!Number.isInteger(n) || n > tope) throw new Error(`Cantidad no válida para el objeto ${id}: ${n} (máximo ${tope})`)
  }
  if (an.juego?.familia === 'hgss') return aplicarHGSS(nds, an, hallazgo, lista, cambiados, texto)
  const base = cambiados.get(an.guiones) ?? nds.leer(an.guiones)
  const narc = leerNARC(base)
  const viejo = narc.archivos[hallazgo.guion]
  // el miembro puede haber cambiado en otra fase: se vuelve a comprobar que sigue siendo la escena y solo una vez
  const escena = viejo ? buscarEscena(viejo) : []
  if (escena.length !== 1 || escena[0] !== hallazgo.pos || !acabaEnEnd(viejo) || hayAlgunSaltoDentro(viejo, hallazgo.pos)) throw new Error('El guion de las deportivas no es el que se encontró.')
  const pos = hallazgo.pos
  // el mensaje (una cadena nueva al final del archivo de textos del lugar); null si algo no cuadra
  const idMensaje = viejo[pos + 8] === 0x4e && viejo[pos + 9] === 0 && viejo[pos + 12] === 0x4f && viejo[pos + 13] === 0 ? anadirMensaje(nds, an, lista, cambiados, texto) : null
  // trozo nuevo: GiveRunningShoes, los AddItem, BufferPlayerName 0, Message mm y Goto de vuelta
  const cola = [0x5a, 0x01]
  for (const [id, n] of lista) cola.push(ORD_ADDITEM & 0xff, ORD_ADDITEM >> 8, id & 0xff, id >> 8, n & 0xff, n >> 8, VAR_RESULT & 0xff, VAR_RESULT >> 8)
  cola.push(0xcd, 0x00, 0x00, 0x2c, 0x00, viejo[pos + 7])
  // con mensaje: la fanfarria y su espera se repiten aquí y el Message nuevo va detrás; se vuelve a pos + 14
  if (idMensaje !== null) cola.push(...viejo.subarray(pos + 8, pos + 14), ORD_MESSAGE & 0xff, ORD_MESSAGE >> 8, idMensaje)
  const vuelta = pos + (idMensaje !== null ? 14 : TAM_SUSTITUIDO)
  cola.push(ORD_GOTO & 0xff, ORD_GOTO >> 8, 0, 0, 0, 0)
  const inicioCola = viejo.length
  const nuevo = new Uint8Array(viejo.length + cola.length)
  nuevo.set(viejo, 0)
  nuevo.set(cola, inicioCola)
  // vuelta: a lo que había justo después de los 8 bytes. El desplazamiento va desde el final de la orden Goto.
  pone32(nuevo, nuevo.length - 4, vuelta - nuevo.length)
  // ida: Goto al trozo nuevo y los 2 bytes que sobran como NOOP (nunca se ejecutan)
  nuevo[pos] = ORD_GOTO & 0xff
  nuevo[pos + 1] = ORD_GOTO >> 8
  pone32(nuevo, pos + 2, inicioCola - (pos + 6))
  nuevo[pos + 6] = 0
  nuevo[pos + 7] = 0
  narc.archivos[hallazgo.guion] = nuevo
  cambiados.set(an.guiones, escribirNARC(narc))
  return cambiados
}

// HeartGold y SoulSilver (pret/pokeheartgold, scr_seq_0845_T20R0201): al empezar, tu madre te da la Mochila, la Ficha y
// lo demás en una escena que no se puede saltar. Tras su última frase van «CloseMsg; Wait 15» (8 bytes), que pasan a un
// GoTo hacia un trozo añadido al final: GiveItem (125: objeto, cantidad, resultado) por cada objeto, su mensaje
// (NPCMsg 45), los dos que se han quitado y otro GoTo de vuelta. Mismas comprobaciones que en DP y Platino
const GUION_MADRE = 845
const DESPEDIDA = [0x35, 0x00, 0x03, 0x00, 0x0f, 0x00, 0x0c, 0x80] // CloseMsg; Wait 15, VAR_SPECIAL_RESULT

const escenasHGSS = (b) => {
  const r = []
  // justo detrás de un NPCMsg
  for (let o = 3; o + TAM_SUSTITUIDO <= b.length; o++) if (b[o - 3] === 0x2d && b[o - 2] === 0 && DESPEDIDA.every((x, k) => b[o + k] === x)) r.push(o)
  return r
}
const buscarEscenaHGSS = (nds, an) => {
  let b
  try {
    b = leerNARC(nds.leer(an.guiones)).archivos[GUION_MADRE]
  } catch {
    return null
  }
  const hay = b ? escenasHGSS(b) : []
  if (hay.length !== 1 || !acabaEnEnd(b) || hayAlgunSaltoDentro(b, hay[0])) return null
  return { guion: GUION_MADRE, pos: hay[0], tam: b.length }
}
const aplicarHGSS = (nds, an, hallazgo, lista, cambiados, texto) => {
  const narc = leerNARC(cambiados.get(an.guiones) ?? nds.leer(an.guiones))
  const viejo = narc.archivos[hallazgo.guion]
  const hay = viejo ? escenasHGSS(viejo) : []
  if (hay.length !== 1 || hay[0] !== hallazgo.pos || !acabaEnEnd(viejo) || hayAlgunSaltoDentro(viejo, hallazgo.pos)) throw new Error('El guion de la madre no es el que se encontró.')
  const pos = hallazgo.pos
  const cola = []
  for (const [id, n] of lista) cola.push(125, 0, id & 0xff, id >> 8, n & 0xff, n >> 8, VAR_RESULT & 0xff, VAR_RESULT >> 8)
  const idMensaje = anadirMensaje(nds, an, lista, cambiados, texto)
  if (idMensaje !== null) cola.push(45, 0, idMensaje)
  cola.push(...DESPEDIDA, ORD_GOTO & 0xff, ORD_GOTO >> 8, 0, 0, 0, 0)
  const nuevo = new Uint8Array(viejo.length + cola.length)
  nuevo.set(viejo, 0)
  nuevo.set(cola, viejo.length)
  pone32(nuevo, nuevo.length - 4, pos + TAM_SUSTITUIDO - nuevo.length)
  nuevo[pos] = ORD_GOTO & 0xff
  nuevo[pos + 1] = ORD_GOTO >> 8
  pone32(nuevo, pos + 2, viejo.length - (pos + 6))
  nuevo[pos + 6] = 0
  nuevo[pos + 7] = 0
  narc.archivos[hallazgo.guion] = nuevo
  cambiados.set(an.guiones, escribirNARC(narc))
  return cambiados
}
