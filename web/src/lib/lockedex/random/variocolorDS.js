// «Más variocolores» en Diamante, Perla y Platino (4.ª gen). Misma idea y mismos niveles que en GBA
// (aleatorizar.js: NIVELES_VARIOCOLOR y umbralVariocolor): nivel 0 = como siempre; del 1 al 7 el umbral de
// «(TID ^ SID ^ PID alto ^ PID bajo) < 8» se duplica cada vez (8 << nivel: 1/4096 … 1/64).
//
// Dónde está en la ROM compilada (se ha mirado desensamblando el ARM9 de Diamante, Perla y Platino; no hay
// más sitios: la paleta de los sprites, el combate y el resumen llaman a estos dos):
//  · BoxMon_IsShiny (pret/pokediamond y pret/pokeplatinum, pokemon.c): una función Thumb pequeña. Las dos mitades
//    del ID del entrenador y de la personalidad se separan con «lsrs», se juntan con tres «eors r0, rX» y acaba
//    en «cmp r0, #8 ; bhs no ; movs r0, #1 ; b fin ; movs r0, #0».
//  · La tirada de personalidad (el mismo pokemon.c, el que genera un Pokémon con variocolor prohibido): repite
//    la tirada mientras salga variocolor. Termina igual, en «cmp r0, #8 ; blo repetir» (blo = variocolor, y
//    se vuelve a tirar). Después de la comparación, r0 se sobrescribe en los dos sitios, así que se puede
//    estropear.
//  · Los dos están en el ARM9, que en estas tres ROM va sin comprimir (los overlays tampoco llevan marca de
//    compresión), así que se cambia en su sitio, sin espacio libre. Otros «eors» seguidos de un cmp #7/#8
//    (en los overlays 13 de DP y 18 de Platino son contadores de un cifrado) existen, pero no son esto: la búsqueda
//    solo mira el ARM9 y exige «cmp r0».
//  · Overlays: ninguno compila su propia comprobación. Se han recorrido todos (87 en DP, 122 en Platino, ninguno
//    comprimido) buscando «eors» seguidos de una comparación con 7/8 o de «lsrs #3», y en pret/pokeplatinum el
//    combate, el resumen, la guardería, la Frontera y el Pokéradar llaman a Pokemon_IsShiny o
//    Pokemon_IsPersonalityShiny, del ARM9.
//
// El truco: «cmp r0, #imm8» no llega a 8 << 7 = 1024. Como el valor es no negativo, «r0 < 8 << n» equivale
// a «(r0 >> (3 + n)) == 0», y «lsrs r0, r0, #(3 + n)» deja la bandera Z a 1 justo en ese caso. Se cambia el
// «cmp» (2 bytes) por el «lsrs» y la condición del salto, que sigue en el mismo sitio con el mismo desplazamiento:
//    IsShiny:  bhs (D2) → bne (D1)   (no es variocolor si el resultado no es 0)
//    Tirada:   blo (D3) → beq (D0)   (variocolor si el resultado es 0: se repite)
// Los dos cambian a la vez, para que «sin variocolor» siga siendo coherente con lo que el juego llama variocolor.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

const NIVELES = 7

/** El ARM9 de la ROM (vista, no copia) y su dirección de carga */
const arm9De = (nds) => {
  const rom = nds.rom
  const ini = u32(rom, 0x20)
  const tam = u32(rom, 0x2c)
  return ini > 0 && ini + tam <= rom.length ? rom.subarray(ini, ini + tam) : null
}

/**
 * Busca los dos sitios. Devuelve { sitios: [{ o, tipo }] } (o = posición del «cmp» dentro del ARM9; tipo =
 * 'esVariocolor' para «bhs» o 'repetir' para «blo») o null si no sale exactamente lo esperado: un «cmp r0, #8»
 * seguido de «bhs» con tres «eors» a r0 antes y otro seguido de «blo» con lo mismo, ni uno más ni uno menos.
 * La ROM tiene que ser la original (ya cambiada no se reconoce).
 */
export const buscarVariocolorDS = (nds, an) => {
  const arm9 = arm9De(nds)
  if (!arm9) return null
  const sitios = []
  for (let i = 16; i + 4 <= arm9.length; i += 2) {
    if (u16(arm9, i) !== 0x2808) continue // cmp r0, #8
    const salto = arm9[i + 3]
    if (salto !== 0xd2 && salto !== 0xd3) continue // bhs / blo
    // «eors r0, rX» = 0x4040 | X << 3: justo antes y tres dentro de las ocho instrucciones anteriores
    if ((u16(arm9, i - 2) & 0xffc7) !== 0x4040) continue
    let eors = 0
    for (let k = i - 2; k >= i - 16; k -= 2) if ((u16(arm9, k) & 0xffc7) === 0x4040) eors++
    if (eors < 3) continue
    sitios.push({ o: i, tipo: salto === 0xd2 ? 'esVariocolor' : 'repetir' })
  }
  if (sitios.length !== 2 || sitios.filter((s) => s.tipo === 'esVariocolor').length !== 1) return null
  return { sitios }
}

/**
 * Los cambios del ARM9 para un nivel de variocolor (0 a 7): [[desplazamiento en el ARM9, bytes]], el mismo
 * formato que la lista `arm9` de aleatorizarDS. Nivel 0 (o fuera de rango por abajo): lista vacía, ningún byte
 * cambia. El umbral que queda es 8 << nivel, como umbralVariocolor de aleatorizar.js.
 */
export const aplicarVariocolorDS = (nds, an, hallazgo, nivel) => {
  const n = Math.max(0, Math.min(NIVELES, Math.round(+nivel || 0)))
  if (!hallazgo?.sitios || n === 0) return []
  const lsrs = 0x0800 | ((3 + n) << 6) // lsrs r0, r0, #(3 + n)
  const arm9 = arm9De(nds)
  return hallazgo.sitios.map(({ o, tipo }) => {
    const desplazamiento = arm9[o + 2]
    const cond = tipo === 'esVariocolor' ? 0xd1 : 0xd0 // bne / beq
    return [o, Uint8Array.from([lsrs & 0xff, lsrs >> 8, desplazamiento, cond])]
  })
}
