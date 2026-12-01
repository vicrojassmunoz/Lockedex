// Textos de la 4.ª gen (archivos de msg.narc): cada archivo lleva su número de cadenas y una semilla; la tabla de
// (posición, longitud) va cifrada con una clave por entrada y cada cadena, carácter a carácter (16 bits), con una
// clave que avanza. 0xFFFF termina, 0xFFFE abre un código de control (nombre de variable, color…) y 0xE000 es
// salto de línea. Los caracteres, con la tabla de gen4.json (pret/pokeplatinum).

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

/** Las cadenas de un archivo de texto, como listas de códigos de 16 bits (sin el 0xFFFF del final) */
export function leerTextos(b) {
  const n = u16(b, 0)
  const semilla = u16(b, 2)
  const out = []
  for (let i = 0; i < n; i++) {
    const clave = (semilla * 0x2fd * (i + 1)) & 0xffff
    const k2 = (clave | (clave << 16)) >>> 0
    const o = (u32(b, 4 + i * 8) ^ k2) >>> 0
    const len = (u32(b, 8 + i * 8) ^ k2) >>> 0
    let k = (0x91bd3 * (i + 1)) & 0xffff
    const cs = []
    for (let j = 0; j < len; j++) {
      cs.push(u16(b, o + j * 2) ^ k)
      k = (k + 0x493d) & 0xffff
    }
    if (cs[cs.length - 1] === 0xffff) cs.pop()
    out.push(cs)
  }
  return { semilla, textos: out }
}

/** Vuelve a montar el archivo con las cadenas (listas de códigos) y la misma semilla */
export function escribirTextos({ semilla, textos }) {
  const n = textos.length
  const cuerpo = textos.map((cs) => [...cs, 0xffff])
  const total = 4 + n * 8 + cuerpo.reduce((s, cs) => s + cs.length * 2, 0)
  const b = new Uint8Array(total)
  const pon16 = (o, x) => {
    b[o] = x & 0xff
    b[o + 1] = (x >>> 8) & 0xff
  }
  const pon32 = (o, x) => {
    pon16(o, x & 0xffff)
    pon16(o + 2, (x >>> 16) & 0xffff)
  }
  pon16(0, n)
  pon16(2, semilla)
  let o = 4 + n * 8
  cuerpo.forEach((cs, i) => {
    const clave = (semilla * 0x2fd * (i + 1)) & 0xffff
    const k2 = (clave | (clave << 16)) >>> 0
    pon32(4 + i * 8, (o ^ k2) >>> 0)
    pon32(8 + i * 8, (cs.length ^ k2) >>> 0)
    let k = (0x91bd3 * (i + 1)) & 0xffff
    for (const c of cs) {
      pon16(o, c ^ k)
      k = (k + 0x493d) & 0xffff
      o += 2
    }
  })
  return b
}

/** Códigos ↔ texto. caracteres: { código: carácter } de gen4.json. Los controles salen como «\x{FFFE…}» */
export function tablasTexto(caracteres) {
  const aTexto = new Map(Object.entries(caracteres).map(([c, s]) => [+c, s]))
  const aCodigo = new Map()
  for (const [c, s] of aTexto) if (!aCodigo.has(s)) aCodigo.set(s, c)
  return { aTexto, aCodigo }
}
export const codigosATexto = (cs, { aTexto }) => cs.map((c) => (c === 0xe000 ? '\n' : aTexto.get(c) ?? `\\x${c.toString(16)}`)).join('')
/** Texto → códigos; null si algún carácter no está en la tabla */
export function textoACodigos(s, { aCodigo }) {
  const out = []
  for (const ch of s) {
    const c = ch === '\n' ? 0xe000 : aCodigo.get(ch)
    if (c === undefined) return null
    out.push(c)
  }
  return out
}

/** Cambia en cada cadena los textos de `cambios` ([códigos viejos, nuevos]) a la vez: lo ya cambiado no se vuelve
 * a mirar, así que un nombre puede pasar a ser otro de la lista sin cambiar dos veces */
export function cambiarNombres(cs, cambios) {
  const lista = cambios.filter(([v]) => v.length).sort((x, y) => y[0].length - x[0].length)
  const out = []
  let n = 0
  for (let i = 0; i < cs.length; ) {
    const par = lista.find(([v]) => v.every((c, k) => cs[i + k] === c))
    if (par) {
      out.push(...par[1])
      i += par[0].length
      n++
    } else out.push(cs[i++])
  }
  return { codigos: out, n }
}
