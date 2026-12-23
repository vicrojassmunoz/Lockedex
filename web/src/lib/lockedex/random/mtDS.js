// MT infinitas en Diamante, Perla y Platino (mejora de comodidad): enseñar una MT ya no la gasta. Las MO no se
// gastaban nunca y siguen igual.
//
// Dónde se gasta la MT (pret/pokeplatinum, src/applications/party_menu/callbacks.c, «TeachMove»; pret/pokediamond,
// arm9/asm/unk_0207550C.s, sub_02076F2C):
//
//     if (usedItemID != ITEM_NONE) {
//         if (Item_IsHMMove(learnedMove) == FALSE) Bag_TryRemoveItem(bag, usedItemID, 1, heap);
//         Pokemon_UpdateFriendship(mon, FRIENDSHIP_EVENT_LEARN_TMHM, ...);
//     }
//
// Es el ÚNICO sitio: las MT se usan desde la mochila con UseTMHMFromMenu (modo TEACH_MOVE del menú del equipo), y
// tanto enseñarla con hueco (callbacks.c, PartyMenuCB_TeachMove) como olvidando un movimiento antes (el «sí» de
// «¿olvidar cuál?») acaban en esta misma función; también la usa el aprendizaje al subir de nivel con Caramelo Raro
// tras olvidar un movimiento, pero ahí start_menu.c (levelUpOverwriteData->usedItemID = ITEM_NONE) deja el objeto en
// 0 y el «if» de arriba no entra: en esa función solo llega un objeto distinto de 0 si es una MT o una MO. En
// batalla no se pueden usar MT, y los demás «Bag_TakeItem» son otras cosas (Ceniza Sagrada, subir PP, regalar
// objeto). Se comprobó con el desensamblado de Diamante y Perla (MoveIsHM solo la llaman este sitio y la ficha del
// Pokémon, que no gasta nada).
//
// El parche son dos cambios de 2 y 4 bytes en el mismo sitio, sin código nuevo (en DS no hay hueco libre):
//   1. «ldrh r0, [r1, #0x26]» (el movimiento que enseña) pasa a «ldrh r0, [r1, #0x24]» (el objeto usado).
//   2. «bl MoveIsHM» pasa a «bl TMHMGetMove» (la función justo antes en el ARM9: devuelve el movimiento de una MT o
//      MO, y 0 si el objeto no lo es; pret/pokediamond, itemtool.c).
// Así la condición pasa de «el movimiento es de MO» a «el objeto es MT o MO», y se salta el gasto. Para una MO es lo
// mismo que antes y para una MT ya no se gasta; sin objeto (0), el «if» de fuera ya lo saltaba.
//
// Está en el ARM9 (sin comprimir en estas ROM) y se parchea en su sitio, igual que la tabla de MT: no toca overlays,
// así que no hace falta recomprimir nada (ningún overlay de las tres ROM probadas va comprimido con BLZ; nds.js
// tampoco sabría recomprimirlos). No cambia la cabecera: el CRC de 0x15E solo cubre 0x000–0x15D.
// Se busca por su forma, no por dirección, y tiene que salir una sola vez; si no, no se toca nada.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

// El ARM9 de la ROM (sin copiar): empieza en el desplazamiento de la cabecera 0x20 y mide lo de 0x2C
const arm9De = (nds) => nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))

// destino de un «bl» (dos medias palabras Thumb) en p, o null
const destinoBl = (b, p) => {
  const x = u16(b, p)
  const y = u16(b, p + 2)
  if ((x & 0xf800) !== 0xf000 || (y & 0xf800) !== 0xf800) return null
  let d = ((x & 0x7ff) << 12) | ((y & 0x7ff) << 1)
  if (d & 0x400000) d -= 0x800000
  return p + 4 + d
}

// «bl» de p hacia destino, en 4 bytes
const codificarBl = (p, destino) => {
  const d = destino - (p + 4)
  if (d % 2 || d < -0x400000 || d >= 0x400000) throw new Error('Salto fuera de alcance')
  const x = 0xf000 | ((d >> 12) & 0x7ff)
  const y = 0xf800 | ((d >> 1) & 0x7ff)
  return [x & 0xff, x >> 8, y & 0xff, y >> 8]
}

// «null» en un patrón = cualquier byte
const coincide = (b, o, patron) => o >= 0 && o + patron.length <= b.length && patron.every((x, k) => x === null || b[o + k] === x)

// Cuerpo de TMHMGetMove (pret/pokediamond, itemtool.c): «movs r2, #0x52; lsls r2, r2, #2» (= 328, ITEM_TM01),
// «cmp r0, r2; bcc», «adds r1, r2, #0; adds r1, #99» (ITEM_TM01 + 99 = ITEM_HM08), «cmp r0, r1; bls», «movs r0, #0; bx lr»
const TMHM_GET_MOVE = [0x52, 0x22, 0x92, 0x00, 0x90, 0x42, 0x03, 0xd3, 0x11, 0x1c, 0x63, 0x31, 0x88, 0x42, 0x01, 0xd9, 0x00, 0x20, 0x70, 0x47]
// Largo de TMHMGetMove: MoveIsHM va pegada justo detrás (el literal de la tabla va al final de cada función)
const LARGO_TMHM_GET_MOVE = 0x24
// Cuerpo de MoveIsHM: «ldr r2, [pc, #x]» (la tabla sTMHMMoves), «movs r3, #0; lsls r1, r3, #1; adds r1, r2, r1;
// adds r1, #184» (+ 92 MT × 2 bytes: salta a las MO), «ldrh r1, [r1]; cmp r0, r1; bne», «movs r0, #1; bx lr»
const MOVE_IS_HM = [null, 0x4a, 0x00, 0x23, 0x59, 0x00, 0x51, 0x18, 0xb8, 0x31, 0x09, 0x88, 0x88, 0x42, null, 0xd1, 0x01, 0x20, 0x70, 0x47]

// El sitio, desde el «ldrh r0, [r1, #0x24]» (el objeto):
//   +0 ldrh r0,[r1,#0x24]   +2 cmp r0,#0   +4 beq fin   +6 ldrh r0,[r1,#0x26] (el movimiento)   +8 bl MoveIsHM
//   +12 cmp r0,#0   +14 bne +32   +16 ldr r0,[pc,#x]   +18 movs r2,#1   +20 ldr r1,[r5,r0]   +22 movs r3,#12 (heap)
//   +24 ldr r0,[r1,#4] (la mochila)   +26 ldrh r1,[r1,#0x24]   +28 bl Bag_TakeItem   +32 lo que sigue
const SITIO = [0x88, 0x8c, 0x00, 0x28, null, 0xd0, 0xc8, 0x8c, null, null, null, null, 0x00, 0x28, 0x07, 0xd1, null, 0x48, 0x01, 0x22, 0x29, 0x58, 0x0c, 0x23, 0x48, 0x68, 0x89, 0x8c, null, null, null, null]
// HeartGold y SoulSilver (pret/pokeheartgold, party_menu_items.c, PartyMenu_LearnMoveToSlot; en el ARM9 descomprimido):
// lo mismo, con el objeto en +0x28 y el movimiento en +0x2A
const SITIO_HGSS = SITIO.map((x, k) => ({ 0: 0x08, 1: 0x8d, 6: 0x48, 7: 0x8d, 26: 0x09, 27: 0x8d })[k] ?? x)
const SITIOS = [[SITIO, [0x88, 0x8c]], [SITIO_HGSS, [0x08, 0x8d]]] // firma y «ldrh r0, [r1, #objeto]»

/**
 * Busca dónde se gasta la MT en el ARM9. Devuelve { o, bl, antes, destino } con desplazamientos del ARM9
 * (o = el «ldrh» del movimiento, bl = el «bl MoveIsHM», antes = los 6 bytes originales que se cambian, destino =
 * TMHMGetMove), o null si la firma no sale una sola vez y bien formada (otra región, ROM ya parcheada, HGSS…).
 * `an` (el análisis de la ROM) se admite por simetría con el resto de mejoras; hoy no hace falta.
 */
export const buscarGastoMTDS = (nds, an) => {
  const b = arm9De(nds)
  const hallados = []
  for (let p = 0; p + SITIO.length <= b.length; p += 2) {
    const sitio = SITIOS.find(([firma]) => coincide(b, p, firma))
    if (!sitio) continue
    const moveIsHM = destinoBl(b, p + 8)
    const takeItem = destinoBl(b, p + 28)
    if (moveIsHM === null || takeItem === null) continue
    // el salto de «sin objeto» cae pasado el gasto, hacia delante y dentro de la misma función
    const beq = p + 4 + 4 + (b[p + 4] < 0x80 ? b[p + 4] * 2 : -1e9)
    if (beq < p + 32 || beq > p + 0x40) continue
    // MoveIsHM de verdad, y TMHMGetMove pegada delante
    if (!coincide(b, moveIsHM, MOVE_IS_HM)) continue
    const tmhm = moveIsHM - LARGO_TMHM_GET_MOVE
    if (!coincide(b, tmhm, TMHM_GET_MOVE)) continue
    hallados.push({ o: p + 6, bl: p + 8, antes: Array.from(b.subarray(p + 6, p + 12)), destino: tmhm, objeto: sitio[1] })
  }
  // tiene que salir una sola vez
  return hallados.length === 1 ? hallados[0] : null
}

/**
 * Los cambios de las MT infinitas como [[desplazamiento en el ARM9, bytes]], listos para sumarlos a los parches del
 * ARM9 del motor (`arm9.push(...)`; se escriben tras montar la ROM, en `u32(rom, 0x20) + o`). Comprueba que los
 * bytes siguen siendo los originales; si no (ROM ya parcheada o `hallazgo` de otra ROM), lanza un error.
 */
export const aplicarMTInfinitasDS = (nds, an, hallazgo) => {
  if (!hallazgo) throw new Error('MT infinitas: no se encontró dónde se gasta la MT')
  const b = arm9De(nds)
  if (!coincide(b, hallazgo.o, hallazgo.antes) || destinoBl(b, hallazgo.bl) === null) throw new Error('MT infinitas: el código no es el esperado')
  return [
    [hallazgo.o, new Uint8Array(hallazgo.objeto)], // ldrh r0, [r1, #objeto]: el objeto usado en vez del movimiento
    [hallazgo.bl, new Uint8Array(codificarBl(hallazgo.bl, hallazgo.destino))] // bl TMHMGetMove en vez de MoveIsHM
  ]
}

/** Lo mismo escrito directamente en una ROM ya montada (`rom` = la salida de escribirNDS, con la misma cabecera) */
export const parchearMTInfinitasDS = (rom, nds, an, hallazgo) => {
  const base = u32(rom, 0x20)
  for (const [o, bytes] of aplicarMTInfinitasDS(nds, an, hallazgo)) rom.set(bytes, base + o)
  return rom
}
