// Olvidar MO como un movimiento normal (mejora de comodidad). En GBA, el juego pregunta «¿es una MO?» (IsHMMove2,
// pret/pokeemerald, pokefirered y pokeruby, pokemon.c) antes de dejarte olvidar un movimiento: en combate, al
// evolucionar y al enseñar desde la mochila. Recorre una lista de las ocho MO acabada en 0xFFFF, así que basta con
// escribir el final al principio. La lista no la usa nada más; las MT y MO que se enseñan van en otra tabla, y gastar
// o no el objeto se decide por su número, no por aquí.

// sHMMoves: Corte, Vuelo, Surf, Fuerza, Destello, Golpe Roca, Cascada, Buceo y el final
const LISTA_MO = [15, 19, 57, 70, 148, 249, 127, 291, 0xffff]
const BASE_ROM = 0x08000000

/** Dónde está la lista (una sola vez, y con un puntero a ella), o null */
export const buscarListaMO = (b) => {
  const firma = LISTA_MO.flatMap((x) => [x & 0xff, x >> 8])
  const hallados = []
  for (let i = b.indexOf(firma[0]); i !== -1 && i + firma.length <= b.length; i = b.indexOf(firma[0], i + 1))
    if (i % 2 === 0 && firma.every((x, k) => b[i + k] === x)) hallados.push(i)
  if (hallados.length !== 1) return null
  const p = BASE_ROM + hallados[0]
  const puntero = [p & 0xff, (p >> 8) & 0xff, (p >> 16) & 0xff, p >>> 24]
  for (let o = 0; o + 4 <= b.length; o += 4) if (puntero.every((x, k) => b[o + k] === x)) return hallados[0]
  return null
}

export const ponerOlvidarMO = (b, o) => b.set([0xff, 0xff], o)

// EN DS la misma pregunta (Item_IsHMMove, o MoveIsHM) la hacen tres sitios: el que decide si la MO se gasta al
// enseñarla (mtDS.js) y los dos de «¿qué movimiento olvidas?» (la ficha del Pokémon y el recordador o el combate).
// Por eso no se toca la función, sino solo esas dos llamadas: «bl» pasa a «movs r0, #0» dos veces, y el «cmp r0, #1»
// que las sigue ya no se cumple. El gasto se queda como estaba.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0
const destinoBl = (b, p) => {
  const x = u16(b, p)
  const y = u16(b, p + 2)
  if ((x & 0xf800) !== 0xf000 || (y & 0xf800) !== 0xf800) return null
  let d = ((x & 0x7ff) << 12) | ((y & 0x7ff) << 1)
  if (d & 0x400000) d -= 0x800000
  return p + 4 + d
}
const NO_ES_MO = [0x00, 0x20, 0x00, 0x20]

/**
 * nds9 = de donde se lee el ARM9 (en HGSS, la copia con él descomprimido); nds = la ROM, para los overlays; gasto = lo
 * de buscarGastoMTDS. Devuelve { arm9: [desplazamientos], overlays: [{ archivo, o }] }, o null si no son justo dos
 */
export const buscarOlvidarMODS = (nds9, nds, gasto, descomprimir) => {
  if (!gasto) return null
  const inicio = u32(nds9.rom, 0x20)
  const arm9 = nds9.rom.subarray(inicio, inicio + u32(nds9.rom, 0x2c))
  const ram = u32(nds9.rom, 0x28)
  const salto = destinoBl(arm9, gasto.bl)
  if (salto === null) return null
  const esMO = ram + salto
  const mira = (b, base) => {
    const out = []
    for (let p = 0; p + 6 <= b.length; p += 2) {
      const d = destinoBl(b, p)
      // «cmp r0, #1» detrás
      if (d !== null && base + d === esMO && b[p + 4] === 0x01 && b[p + 5] === 0x28) out.push(p)
    }
    return out
  }
  const hallado = { arm9: mira(arm9, ram), overlays: [] }
  for (const ov of nds.overlays) {
    const b = nds.leer(ov.archivo)
    const sitios = mira(ov.comprimido ? descomprimir(b) : b, ov.ram)
    // recomprimir un overlay no está hecho: si cayera en uno comprimido, no se toca nada
    if (sitios.length && ov.comprimido) return null
    for (const o of sitios) hallado.overlays.push({ archivo: ov.archivo, o })
  }
  return hallado.arm9.length + hallado.overlays.length === 2 ? hallado : null
}

/** Devuelve los parches del ARM9 ([desplazamiento, bytes]) y deja en `cambiados` los overlays */
export const aplicarOlvidarMODS = (nds, hallazgo, cambiados) => {
  for (const { archivo, o } of hallazgo.overlays) {
    const b = (cambiados.get(archivo) || nds.leer(archivo)).slice()
    b.set(NO_ES_MO, o)
    cambiados.set(archivo, b)
  }
  return hallazgo.arm9.map((o) => [o, new Uint8Array(NO_ES_MO)])
}
