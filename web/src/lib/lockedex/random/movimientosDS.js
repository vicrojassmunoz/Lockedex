// Actualizar movimientos en Diamante, Perla y Platino: lo mismo que `actualizarMovimientos` de la 3.ª gen
// (aleatorizar.js), sobre la tabla de la 4.ª. Potencia (nivel 1) y también precisión y PP (nivel 2) pasan a los
// valores actuales de movimientos.json (PokéAPI).
//
// Formato: poketool/waza/waza_tbl.narc (pret/pokediamond, pret/pokeplatinum: `MoveTable`/`WazaData`), un archivo de
// 16 bytes por movimiento y el índice del archivo es el número del movimiento (el 0 es «nada»; 471 archivos).
// Comprobado con las ROM de Diamante y Platino (Destructor, id 1: 00 00 | 00 | 28 | 00 | 64 | 23 …):
//   0  u16  efecto de batalla     3  u8  potencia      5  u8  precisión   6  u8  PP
//   2  u8   clase (0 físico, 1 especial, 2 estado)     4  u8  tipo        7… probabilidad del efecto, objetivo,
//   prioridad, banderas y concurso. Solo se escriben los bytes 3, 5 y 6: ni el tipo ni la clase ni los efectos.
// La 4.ª gen ya tiene la clase físico/especial por movimiento, así que aquí no hay nada pendiente de eso.
//
// Mismas exclusiones que en la 3.ª gen: los de potencia 0 o 1 en la ROM (estado, daño fijo, KO de un golpe, potencia
// variable: Patada Baja, Giro Bola, Retribución, Latigazo…) no se tocan, ni Corte Furia (210: duplica su potencia en
// cada golpe seguido y con 40 llegaría a 640), ni un movimiento sin dato válido en movimientos.json.
// Es idempotente: escribe lo mismo cada vez.

import { leerNARC, escribirNARC } from './nds.js'

export const RUTA_WAZA = 'poketool/waza/waza_tbl.narc'
const TAM_WAZA = 16
const ULTIMO_MOVIMIENTO_DS = 467 // Fuerza Umbría, el último de la 4.ª gen; la tabla trae 471 archivos

/**
 * nds: lo que devuelve leerNDS. movimientos: { id → fila de movimientos.json } (como datos.movimientos del motor de DS).
 * nivel: 0 (nada), 1 (potencia) o 2 (potencia, precisión y PP). cambiados: el Map(id de archivo → bytes) de
 * aleatorizarDS; si ya trae la tabla (otra función la ha tocado) se parte de ella, y el resultado se guarda ahí.
 * Devuelve { n, cambios, archivo }: cuántos movimientos cambian y { id → { potencia, precision, pp } } con lo que
 * tiene ahora cada uno de ellos en la ROM, para el registro (lo que lee el riesgo). Con nivel 0 no toca nada.
 */
export const actualizarMovimientosDS = (nds, movimientos, nivel, cambiados, ruta = RUTA_WAZA) => {
  const vacio = { n: 0, cambios: {}, archivo: null }
  nivel = Math.max(0, Math.min(2, Math.round(+nivel || 0)))
  if (!nivel || !movimientos) return vacio
  const archivo = nds.porRuta(ruta)
  if (archivo === undefined || archivo === null || archivo < 0) return vacio
  const narc = leerNARC(cambiados?.has(archivo) ? cambiados.get(archivo) : nds.leer(archivo))
  if (narc.archivos.length <= ULTIMO_MOVIMIENTO_DS || narc.archivos[1].length !== TAM_WAZA) return vacio
  let n = 0
  const cambios = {}
  for (const m of Object.values(movimientos)) {
    if (!m || !(m.id >= 1 && m.id <= ULTIMO_MOVIMIENTO_DS) || m.id === 210) continue
    const b = narc.archivos[m.id]
    const pot = +m.potencia
    if (b[3] <= 1 || !(pot > 1) || pot > 255) continue
    let cambia = b[3] !== pot
    b[3] = pot
    if (nivel >= 2) {
      const prec = m.precision === null || m.precision === undefined ? null : +m.precision
      const pp = +m.pp
      if (prec !== null && prec >= 1 && prec <= 100) (cambia ||= b[5] !== prec), (b[5] = prec)
      if (pp >= 1 && pp <= 64) (cambia ||= b[6] !== pp), (b[6] = pp)
    }
    if (cambia) {
      n++
      cambios[m.id] = { potencia: b[3], precision: b[5], pp: b[6] }
    }
  }
  if (n && cambiados) cambiados.set(archivo, escribirNARC(narc))
  return { n, cambios, archivo, narc: n && !cambiados ? escribirNARC(narc) : null }
}
