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
