// ROMs de Nintendo DS: leer la cabecera, el sistema de archivos (FNT/FAT), los overlays y los paquetes NARC,
// y volver a montar la ROM con archivos cambiados.
//
// Formato (GBATEK, «DS Cartridge Header» y «DS Cartridge NitroROM and NitroARC File Systems»):
//  · Cabecera de 0x200 bytes: título (0x00), código (0x0C), ARM9/ARM7 (0x20–0x3F), FNT (0x40), FAT (0x48),
//    overlays del ARM9 (0x50) y del ARM7 (0x58), icono (0x68), tamaño usado (0x80), CRC-16 de 0x000–0x15D en 0x15E.
//  · FNT: una entrada de 8 bytes por carpeta (subtabla, primer archivo, padre); cada subtabla, nombres con su
//    longitud (bit 7 = carpeta, seguida de su número 0xF0xx) hasta un 0.
//  · FAT: inicio y fin de cada archivo por número. Los overlays son archivos (los primeros números).
//  · NARC: «NARC» + BTAF (inicio/fin de cada archivo) + BTNF (nombres; en Pokémon, ninguno) + GMIF (los datos).

import { t } from '../idioma.js'

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const pon16 = (b, o, x) => {
  b[o] = x & 0xff
  b[o + 1] = (x >>> 8) & 0xff
}
const pon32 = (b, o, x) => {
  b[o] = x & 0xff
  b[o + 1] = (x >>> 8) & 0xff
  b[o + 2] = (x >>> 16) & 0xff
  b[o + 3] = (x >>> 24) & 0xff
}
const texto = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n)).replace(/\0+$/, '')

/** CRC-16 de la cabecera de DS (el de MODBUS: 0xA001 reflejado, desde 0xFFFF) */
export const crc16ds = (b, desde, hasta) => {
  let c = 0xffff
  for (let i = desde; i < hasta; i++) {
    c ^= b[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1
  }
  return c
}

/**
 * Lee una ROM de DS. Devuelve { rom (Uint8Array), cabecera, archivos: [{ id, ruta, inicio, fin }],
 * porRuta(ruta) → id, leer(id) → Uint8Array (copia), overlays: [{ id, archivo, comprimido, ram, tamRam }] }
 */
export const leerNDS = (datos) => {
  const rom = datos instanceof Uint8Array ? datos : new Uint8Array(datos)
  if (rom.length < 0x200) throw new Error(t('No parece una ROM de DS.', 'This does not look like a DS ROM.'))
  const cab = {
    titulo: texto(rom, 0, 12),
    codigo: texto(rom, 0x0c, 4),
    fnt: u32(rom, 0x40),
    tamFnt: u32(rom, 0x44),
    fat: u32(rom, 0x48),
    tamFat: u32(rom, 0x4c),
    ovl9: u32(rom, 0x50),
    tamOvl9: u32(rom, 0x54),
    usado: u32(rom, 0x80)
  }
  if (crc16ds(rom, 0, 0x15e) !== u16(rom, 0x15e)) throw new Error(t('La cabecera de la ROM no cuadra con su comprobación.', 'The ROM header does not match its checksum.'))
  if (cab.fat + cab.tamFat > rom.length || cab.fnt + cab.tamFnt > rom.length) throw new Error(t('La ROM está incompleta.', 'The ROM is incomplete.'))

  const nArchivos = cab.tamFat / 8
  const archivos = Array.from({ length: nArchivos }, (_, id) => ({ id, ruta: null, inicio: u32(rom, cab.fat + id * 8), fin: u32(rom, cab.fat + id * 8 + 4) }))

  // Nombres: se recorren las carpetas desde la raíz
  const nCarpetas = u16(rom, cab.fnt + 6)
  const recorrer = (carpeta, prefijo) => {
    const e = cab.fnt + (carpeta & 0xfff) * 8
    let o = cab.fnt + u32(rom, e)
    let id = u16(rom, e + 4)
    for (;;) {
      const lon = rom[o++]
      if (!lon) break
      const nombre = texto(rom, o, lon & 0x7f)
      o += lon & 0x7f
      if (lon & 0x80) {
        const sub = u16(rom, o)
        o += 2
        if ((sub & 0xfff) < nCarpetas) recorrer(sub, `${prefijo}${nombre}/`)
      } else {
        if (archivos[id]) archivos[id].ruta = prefijo + nombre
        id++
      }
    }
  }
  recorrer(0xf000, '')
  const indice = new Map(archivos.filter((a) => a.ruta).map((a) => [a.ruta, a.id]))

  const overlays = []
  for (let o = cab.ovl9; o < cab.ovl9 + cab.tamOvl9; o += 32) {
    const extra = u32(rom, o + 28)
    overlays.push({ id: u32(rom, o), ram: u32(rom, o + 4), tamRam: u32(rom, o + 8), archivo: u32(rom, o + 24), comprimido: !!(extra >>> 24 & 1), tamComprimido: extra & 0xffffff, entrada: o })
  }

  return {
    rom,
    cabecera: cab,
    archivos,
    overlays,
    porRuta: (ruta) => indice.get(ruta.replace(/^\//, '')) ?? null,
    leer: (id) => rom.slice(archivos[id].inicio, archivos[id].fin)
  }
}

/**
 * Monta la ROM con archivos cambiados: cambios = Map(id → Uint8Array). Si el archivo nuevo cabe en su hueco
 * (hasta donde empieza el siguiente), va en su sitio; si no, al final de lo usado (alineado a 0x200). Actualiza
 * la FAT, el tamaño usado y el CRC de la cabecera. No toca nada más.
 */
export const escribirNDS = (nds, cambios) => {
  const { rom, cabecera: cab, archivos } = nds
  const inicios = archivos.map((a) => a.inicio).filter((x) => x > 0).sort((a, b) => a - b)
  const hueco = (a) => {
    const sig = inicios.find((x) => x > a.inicio)
    return (sig ?? Math.max(cab.usado, a.fin)) - a.inicio
  }
  let final = cab.usado
  const alinear = (x) => (x + 0x1ff) & ~0x1ff
  const colocados = []
  for (const [id, datos] of cambios) {
    const a = archivos[id]
    if (!a) throw new Error(t(`No existe el archivo ${id} en la ROM.`, `File ${id} does not exist in the ROM.`))
    if (datos.length <= hueco(a)) colocados.push({ id, inicio: a.inicio, datos, viejoFin: a.fin })
    else {
      const inicio = alinear(final)
      final = inicio + datos.length
      colocados.push({ id, inicio, datos, viejoFin: a.fin, movido: true })
    }
  }
  const tam = Math.max(rom.length, alinear(final))
  const out = new Uint8Array(tam)
  out.set(rom)
  if (tam > rom.length) out.fill(0xff, rom.length)
  for (const c of colocados) {
    const a = archivos[c.id]
    if (!c.movido) out.fill(0xff, a.inicio, Math.max(c.viejoFin, a.inicio + c.datos.length))
    out.set(c.datos, c.inicio)
    pon32(out, cab.fat + c.id * 8, c.inicio)
    pon32(out, cab.fat + c.id * 8 + 4, c.inicio + c.datos.length)
  }
  if (final > cab.usado) pon32(out, 0x80, final)
  pon16(out, 0x15e, crc16ds(out, 0, 0x15e))
  return out
}

/** Lee un NARC: [Uint8Array de cada archivo] (copias), con lo necesario para volver a montarlo */
export const leerNARC = (b) => {
  if (texto(b, 0, 4) !== 'NARC') throw new Error(t('No es un paquete NARC.', 'Not a NARC archive.'))
  let o = u16(b, 0x0c)
  const bloques = {}
  for (let i = 0; i < u16(b, 0x0e); i++) {
    const id = texto(b, o, 4)
    const tam = u32(b, o + 4)
    bloques[id] = { o, tam }
    o += tam
  }
  const fat = bloques.BTAF
  const img = bloques.GMIF
  if (!fat || !img) throw new Error(t('El paquete NARC está incompleto.', 'The NARC archive is incomplete.'))
  const n = u16(b, fat.o + 8)
  const base = img.o + 8
  const archivos = []
  for (let i = 0; i < n; i++) archivos.push(b.slice(base + u32(b, fat.o + 12 + i * 8), base + u32(b, fat.o + 16 + i * 8)))
  return { archivos, nombres: bloques.BTNF ? b.slice(bloques.BTNF.o, bloques.BTNF.o + bloques.BTNF.tam) : null }
}

/** Vuelve a montar un NARC con sus archivos (alineados a 4 con 0xFF, como los del juego) */
export const escribirNARC = ({ archivos, nombres }) => {
  const posiciones = []
  let o = 0
  for (const a of archivos) {
    posiciones.push([o, o + a.length])
    o = (o + a.length + 3) & ~3
  }
  const tamImg = 8 + o
  const tamFat = 12 + archivos.length * 8
  const btnf = nombres || Uint8Array.from([0x42, 0x54, 0x4e, 0x46, 0x10, 0, 0, 0, 4, 0, 0, 0, 0, 0, 1, 0])
  const total = 0x10 + tamFat + btnf.length + tamImg
  const out = new Uint8Array(total).fill(0xff)
  out.set([0x4e, 0x41, 0x52, 0x43, 0xfe, 0xff, 0x00, 0x01], 0)
  pon32(out, 8, total)
  pon16(out, 0x0c, 0x10)
  pon16(out, 0x0e, 3)
  let p = 0x10
  out.set([0x42, 0x54, 0x41, 0x46], p)
  pon32(out, p + 4, tamFat)
  pon32(out, p + 8, archivos.length)
  posiciones.forEach(([i, f], k) => {
    pon32(out, p + 12 + k * 8, i)
    pon32(out, p + 16 + k * 8, f)
  })
  p += tamFat
  out.set(btnf, p)
  p += btnf.length
  out.set([0x47, 0x4d, 0x49, 0x46], p)
  pon32(out, p + 4, tamImg)
  archivos.forEach((a, k) => out.set(a, p + 8 + posiciones[k][0]))
  return out
}
