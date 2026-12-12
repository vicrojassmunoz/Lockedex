// 999 objetos por hueco en la mochila de Rubí, Zafiro y Esmeralda (mejora de comodidad). En el juego original son 99
// (999 en las bayas y en el PC); RojoFuego, VerdeHoja y los de DS ya admiten 999.
//
// La partida guarda cada cantidad en 16 bits, así que no cambia nada en el .sav. Son dos cosas (pret/pokeemerald y
// pret/pokeruby, src/item.c e item_menu.c):
//  · El tope: AddBagItem y CheckBagHasSpace cargan 999 y, si el bolsillo no es el de las bayas, lo pisan con
//    «movs r, #99». Se quita esa instrucción.
//  · Las cifras en pantalla. En Esmeralda, la lista y los selectores de tirar y vender piden 2 cifras: pasan a 3. En
//    Rubí y Zafiro las listas alinean solas, pero hay que hacer sitio (nombre de objeto y de MT) y los selectores usan
//    siempre la caja de las bayas, que ya es de 3 cifras.
// No se toca la tienda (compra de 99 en 99) ni la mochila de la Pirámide Batalla, que guarda cada cantidad en 8 bits.
// Se busca todo por su forma; si una sola pieza no sale las veces que tiene que salir, no se toca nada.

const NOP = [0xc0, 0x46]
const firma = (texto) => texto.split(' ').map((x) => (x === '..' ? null : parseInt(x, 16)))
// { patron, o: dónde se escribe dentro del patrón, bytes, veces }
const pieza = (texto, o, bytes, veces = 1) => ({ patron: firma(texto), o, bytes, veces })

const ESMERALDA = [
  pieza('.. 4f 03 2a 00 d0 63 27 00 26', 6, NOP), // CheckBagHasSpace
  pieza('.. 4a 50 46 03 28 00 d0 63 22 00 26', 8, NOP), // AddBagItem
  pieza('.. 48 49 46 01 22 02 23', 6, [3]), // la lista de la mochila
  pieza('02 23 03 28 00 d1 03 23 .. 48 09 04 09 14 02 22', 0, [3]), // cuántos tirar o dar
  pieza('02 23 03 28 00 d1 03 23 .. 48 02 22', 0, [3]) // cuántos vender
]
const RUBI_ZAFIRO = [
  pieza('.. 4d 03 29 00 d0 63 25 00 23', 6, NOP), // CheckBagHasSpace
  pieza('.. 4f 03 2e 00 d0 63 27 00 21', 6, NOP), // AddBagItem
  pieza('66 22 00 23 .. .. .. .. 06 1c b9 20', 0, [0x60]), // lista de objetos: el nombre deja sitio a «×999»
  pieza('43 88 02 20 00 90', 2, [3]), // lista de MT
  // los selectores (vender, tirar, meter en el PC, dar): «si es el bolsillo de las bayas» pasa a ser siempre
  pieza('03 28 .. d1 60 88 22 79 a3 79 03 21', 2, NOP),
  pieza('03 28 .. d1 03 20 00 90 01 90 20 1c 06 21 09 22 07 23', 2, NOP, 2),
  pieza('03 28 .. d1 03 20 00 90 01 20 01 21', 2, NOP)
]

const buscar = (b, patron) => {
  const out = []
  // el código del juego está en los primeros 8 MB; se busca alineado a 2 (Thumb) desde el primer byte fijo
  const fin = Math.min(b.length, 0x800000) - patron.length
  const desde = patron.findIndex((x) => x !== null)
  for (let o = 0; o <= fin; o += 2) {
    if (b[o + desde] !== patron[desde]) continue
    if (patron.every((x, k) => x === null || b[o + k] === x)) out.push(o)
  }
  return out
}

/** Los cambios de la mejora como [[dirección en la ROM, bytes]], o null si la ROM no es como las esperadas */
export const buscarMochila999 = (b, familia) => {
  const piezas = familia === 'e' ? ESMERALDA : familia === 'rs' ? RUBI_ZAFIRO : null
  if (!piezas) return null
  const cambios = []
  for (const p of piezas) {
    const sitios = buscar(b, p.patron)
    if (sitios.length !== p.veces) return null
    for (const s of sitios) cambios.push([s + p.o, p.bytes])
  }
  return cambios
}
