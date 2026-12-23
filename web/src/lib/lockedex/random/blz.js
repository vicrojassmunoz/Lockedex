// BLZ: la compresión «hacia atrás» del código de la DS. HeartGold y SoulSilver llevan así el ARM9 y casi todos los
// overlays (Diamante, Perla y Platino, no), así que para cambiar algo del código hay que descomprimir y volver a
// comprimir. Formato (GBATEK, «LZ Decompression Functions», y la rutina MIi_UncompressBackward del SDK; escrito
// desde cero):
//   [cabeza sin comprimir][datos comprimidos][relleno 0xFF][u32: largo comprimido | cola << 24][u32: lo que crece]
// «cola» son los 8 bytes del pie más el relleno. Se lee de atrás adelante: un byte de banderas (de la más alta a la
// más baja) y, por cada una, un byte suelto (0) o dos con longitud (3–18) y distancia (3–4098) hacia lo ya escrito.
// La consola descomprime encima de sí misma, así que lo escrito no puede alcanzar nunca a lo que falta por leer.

import { t } from '../idioma.js'

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const pon32 = (b, o, x) => {
  b[o] = x & 0xff
  b[o + 1] = (x >>> 8) & 0xff
  b[o + 2] = (x >>> 16) & 0xff
  b[o + 3] = (x >>> 24) & 0xff
}
const mal = () => new Error(t('El código comprimido de la ROM no tiene el formato esperado.', 'The compressed code in this ROM has an unexpected format.'))

/** Descomprime un módulo BLZ. Devuelve { datos, cabeza } (cabeza = bytes del principio que iban sin comprimir) */
export function descomprimirBLZ(b) {
  if (b.length < 8) throw mal()
  const sube = u32(b, b.length - 4)
  const a = u32(b, b.length - 8)
  const cola = a >>> 24
  const largo = a & 0xffffff
  const cabeza = b.length - largo
  if (cola < 8 || largo < cola || cabeza < 0 || sube > 0x2000000) throw mal()
  const out = new Uint8Array(b.length + sube)
  out.set(b)
  let lee = b.length - cola
  let escribe = out.length
  while (lee > cabeza) {
    const banderas = out[--lee]
    for (let k = 0; k < 8 && lee > cabeza; k++) {
      if (!(banderas & (0x80 >> k))) {
        if (escribe <= cabeza) throw mal()
        out[--escribe] = out[--lee]
        continue
      }
      if (lee - 2 < cabeza) throw mal()
      const x = out[--lee]
      const y = out[--lee]
      const n = (x >> 4) + 3
      const d = (((x & 0xf) << 8) | y) + 3
      if (escribe - n < cabeza || escribe - 1 + d >= out.length) throw mal()
      for (let i = 0; i < n; i++) {
        escribe--
        out[escribe] = out[escribe + d]
      }
    }
  }
  if (escribe !== cabeza) throw mal()
  return { datos: out, cabeza }
}

/**
 * Comprime `datos` en exactamente `tam` bytes (lo que ocupaba el original), dejando sin comprimir al menos los
 * `minCabeza` primeros. Con el mismo tamaño no hay que mover nada en la ROM ni tocar la tabla de overlays ni el pie
 * de parámetros del ARM9. Devuelve null si no cabe.
 */
export function comprimirBLZ(datos, tam, minCabeza) {
  const n = datos.length
  // al revés, la compresión es un LZ normal (hacia delante)
  const r = new Uint8Array(n)
  for (let i = 0; i < n; i++) r[i] = datos[n - 1 - i]
  const tope = n - minCabeza
  const coste = new Int32Array(tope + 1).fill(0x7fffffff) // en bits
  const paso = new Uint8Array(tope + 1) // 1 = byte suelto; 3–18 = repetición
  const desde = new Uint16Array(tope + 1)
  const cabezas = new Int32Array(1 << 16).fill(-1)
  const antes = new Int32Array(n)
  const clave = (i) => (((r[i] << 10) ^ (r[i + 1] << 5) ^ r[i + 2]) & 0xffff) >>> 0
  const meter = (i) => {
    if (i + 2 >= n) return
    const h = clave(i)
    antes[i] = cabezas[h]
    cabezas[h] = i
  }
  coste[0] = 0
  let metidos = 0
  for (let i = 0; i < tope; i++) {
    // en la cadena solo lo que está a 3 o más (la distancia mínima del formato)
    while (metidos <= i - 3) meter(metidos++)
    if (coste[i] + 9 < coste[i + 1]) {
      coste[i + 1] = coste[i] + 9
      paso[i + 1] = 1
    }
    if (i + 2 >= n) continue
    const max = Math.min(18, tope - i)
    let mejor = 2
    let dist = 0
    let vueltas = 0
    for (let j = cabezas[clave(i)]; j >= 0 && i - j <= 4098 && vueltas < 256 && mejor < max; j = antes[j], vueltas++) {
      let l = 0
      while (l < max && r[j + l] === r[i + l]) l++
      if (l > mejor) {
        mejor = l
        dist = i - j
      }
    }
    for (let l = 3; l <= mejor; l++)
      if (coste[i] + 17 < coste[i + l]) {
        coste[i + l] = coste[i] + 17
        paso[i + l] = l
        desde[i + l] = dist
      }
  }
  // Dónde cortar: el resto queda sin comprimir delante. Para que la consola no se pise al descomprimir, en el corte
  // lo ganado tiene que ser el máximo hasta ahí
  let record = -Infinity
  for (let k = 1; k <= tope; k++) {
    if (coste[k] === 0x7fffffff) continue
    // recorrido desde k para montar las fichas solo cuando el tamaño puede cuadrar
    const gana = k - Math.ceil(coste[k] / 8)
    if (gana <= record) continue
    record = gana
    if (gana < n - tam + 8 - 1 || gana > n - tam + 8 + 247) continue
    const fichas = []
    for (let i = k; i > 0; i -= paso[i]) fichas.push([paso[i], desde[i], i - paso[i]])
    fichas.reverse()
    const flujo = [] // en el orden en que se lee
    for (let f = 0; f < fichas.length; f += 8) {
      const banderas = flujo.length
      flujo.push(0)
      for (let j = 0; j < 8 && f + j < fichas.length; j++) {
        const [l, d, i] = fichas[f + j]
        if (l === 1) flujo.push(r[i])
        else {
          flujo[banderas] |= 0x80 >> j
          flujo.push(((l - 3) << 4) | ((d - 3) >> 8), (d - 3) & 0xff)
        }
      }
    }
    const cabeza = n - k
    const relleno = tam - 8 - cabeza - flujo.length
    if (relleno < 0 || relleno > 247) continue
    const out = new Uint8Array(tam).fill(0xff)
    out.set(datos.subarray(0, cabeza))
    for (let i = 0; i < flujo.length; i++) out[cabeza + flujo.length - 1 - i] = flujo[i]
    const cola = 8 + relleno
    pon32(out, tam - 8, ((flujo.length + cola) | (cola << 24)) >>> 0)
    pon32(out, tam - 4, n - tam)
    return out
  }
  return null
}
