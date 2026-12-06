// Texto instantáneo en RojoFuego, VerdeHoja y Esmeralda.
//
// El juego pinta el texto en RunTextPrinters (pret/pokefirered, text_printer.c): una letra por fotograma como
// mucho, aun en «Rápido». Poner la velocidad a 0 no sirve: AddTextPrinter pinta entonces todo de golpe y apaga la
// impresora, y un diálogo de varias cajas se quedaría cortado en la primera pulsación. Lo que se hace es reescribir
// RunTextPrinters en su mismo sitio para que, con la velocidad en 0 (la opción «Rápido», y los textos que el juego
// pinta a esa velocidad) y sin función de aviso, siga pidiendo letras mientras RenderFont devuelva «he pintado»
// (0). Las pausas, las pulsaciones y el desplazamiento devuelven otra cosa y esperan como siempre. Con «Lento»,
// «Normal» o un texto con función de aviso, hace lo mismo que la rutina original.
// Esmeralda (pret/pokeemerald) es igual, salvo que RunTextPrinters mira antes gDisableTextPrinters y, si está
// activo, no hace nada: la rutina nueva conserva esa guarda.

// RunTextPrinters compilada. null = lo que cambia de una ROM a otra (llamadas y direcciones)
const hex = (t) => t.split(' ').map((x) => (x === '..' ? null : parseInt(x, 16)))
const VARIANTES = [
  {
    // RojoFuego y VerdeHoja: 124 bytes. Dentro de ella: las llamadas a RenderFont, CopyWindowToVram y «bx r2», y la
    // dirección de las impresoras (dos veces)
    firma: hex('f0 b5 47 46 80 b4 0a 48 00 26 05 1d 80 46 1f 27 e8 7d 00 28 26 d0 40 46 .. .. .. .. 00 04 04 0c 01 2c 1d d0 01 2c 05 dc 00 2c 06 d0 1a e0 00 00 .. .. .. .. 03 2c 04 d0 14 e0 28 78 02 21 .. .. .. .. 06 49 08 1c 10 30 30 18 02 68 00 2a 09 d0 70 18 21 1c .. .. .. .. 04 e0 00 00 .. .. .. .. 00 20 e8 75 24 36 24 35 24 20 80 44 01 3f 00 2f ce da 08 bc 98 46 f0 bc 01 bc 00 47'),
    pintar: 0x18, copiar: 0x3e, aviso: 0x54, impresoras: [0x30, 0x5c], guardia: null
  },
  {
    // Esmeralda: 136 bytes, con la guarda gDisableTextPrinters (su dirección está en +0x38)
    firma: hex('f0 b5 47 46 80 b4 0c 48 00 78 00 28 37 d1 0b 48 00 26 05 1d 80 46 1f 27 e8 7d 00 28 28 d0 40 46 .. .. .. .. 00 04 04 0c 01 2c 1f d0 01 2c 07 dc 00 2c 08 d0 1c e0 00 00 .. .. .. .. .. .. .. .. 03 2c 04 d0 14 e0 28 78 02 21 .. .. .. .. 06 49 08 1c 10 30 30 18 02 68 00 2a 09 d0 70 18 21 1c .. .. .. .. 04 e0 00 00 .. .. .. .. 00 20 e8 75 24 36 24 35 24 20 80 44 01 3f 00 2f cc da 08 bc 98 46 f0 bc 01 bc 00 47'),
    pintar: 0x20, copiar: 0x4a, aviso: 0x60, impresoras: [0x3c, 0x68], guardia: 0x38
  }
]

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

// La rutina original, si sale una sola vez; ya cambiada no se reconoce (la ROM tiene que ser la de siempre)
export const buscarTextoGradual = (b) => {
  const out = []
  for (const v of VARIANTES) {
    for (let i = b.indexOf(v.firma[0]); i !== -1 && i + v.firma.length <= b.length; i = b.indexOf(v.firma[0], i + 1)) {
      if (i % 4 || !v.firma.every((x, k) => x === null || b[i + k] === x)) continue
      const pintar = destinoBl(b, i + v.pintar)
      const copiar = destinoBl(b, i + v.copiar)
      const aviso = destinoBl(b, i + v.aviso)
      const impresoras = u32(b, i + v.impresoras[0])
      if (pintar === null || copiar === null || aviso === null || impresoras !== u32(b, i + v.impresoras[1])) continue
      out.push({ o: i, n: v.firma.length, pintar, copiar, aviso, impresoras, guardia: v.guardia === null ? null : u32(b, i + v.guardia) })
    }
  }
  return out.length === 1 ? out[0] : null
}

// La rutina nueva (Thumb). struct TextPrinter, 0x24 bytes: +0x04 ventana, +0x10 función de aviso, +0x1B activa,
// +0x1D velocidad. r4 = impresora, r5 = las que quedan, r6 = ¿ha pintado algo?, r7 = tope de letras por fotograma
export const rutinaNueva = ({ o, n, pintar, copiar, aviso, impresoras, guardia = null }) => {
  const codigo = [] // medias palabras
  const etiquetas = {}
  const saltos = []
  const op = (x) => codigo.push(x)
  const aqui = (e) => (etiquetas[e] = codigo.length)
  const salto = (base, e) => (saltos.push({ k: codigo.length, base, e }), op(base))
  const si = { igual: 0xd000, distinto: 0xd100 }
  const SIEMPRE = 0xe000
  const bl = (destino) => {
    const d = destino - (o + codigo.length * 2 + 4)
    op(0xf000 | ((d >> 12) & 0x7ff))
    op(0xf800 | ((d >> 1) & 0x7ff))
  }
  const movs = (r, v) => op(0x2000 | (r << 8) | v)
  const cmp = (r, v) => op(0x2800 | (r << 8) | v)
  const subs = (r, v) => op(0x3800 | (r << 8) | v)
  const adds = (r, v) => op(0x3000 | (r << 8) | v)
  const ldrb = (rt, rn, d) => op(0x7800 | (d << 6) | (rn << 3) | rt)
  const strb = (rt, rn, d) => op(0x7000 | (d << 6) | (rn << 3) | rt)
  const ldr = (rt, rn, d) => op(0x6800 | ((d / 4) << 6) | (rn << 3) | rt)
  const R0_ES_R4 = 0x1c20

  op(0xb5f0) // push {r4-r7, lr}
  let cargaGuardia = -1
  if (guardia !== null) {
    // Esmeralda: con gDisableTextPrinters distinto de 0, no se pinta nada
    cargaGuardia = codigo.length
    op(0x4800) // ldr r0, =gDisableTextPrinters
    ldrb(0, 0, 0)
    cmp(0, 0)
    salto(si.distinto, 'fin')
  }
  const cargaImpresoras = codigo.length
  op(0x4c00) // ldr r4, =sTextPrinters
  movs(5, 32)
  aqui('impresora')
  ldrb(0, 4, 0x1b)
  cmp(0, 0)
  salto(si.igual, 'siguiente')
  movs(6, 0)
  movs(7, 0xff)
  aqui('letra')
  op(R0_ES_R4)
  bl(pintar)
  cmp(0, 0) // 0: ha pintado
  salto(si.distinto, 'no pinta')
  movs(6, 1)
  ldr(0, 4, 0x10)
  cmp(0, 0)
  salto(si.distinto, 'copiar') // con función de aviso, de una en una
  ldrb(0, 4, 0x1d)
  cmp(0, 0)
  salto(si.distinto, 'copiar') // en «Lento» y «Normal», como siempre
  subs(7, 1)
  salto(si.distinto, 'letra')
  salto(SIEMPRE, 'copiar')
  aqui('no pinta')
  cmp(0, 1) // 1: ha terminado
  salto(si.distinto, 'espera')
  movs(0, 0)
  strb(0, 4, 0x1b)
  cmp(6, 0)
  salto(si.distinto, 'copiar') // lo pintado en este fotograma se tiene que ver
  salto(SIEMPRE, 'siguiente')
  aqui('espera') // 3: esperando
  cmp(6, 0)
  salto(si.distinto, 'copiar')
  movs(1, 3)
  salto(SIEMPRE, 'avisar')
  aqui('copiar')
  ldrb(0, 4, 4)
  movs(1, 2) // COPYWIN_GFX
  bl(copiar)
  movs(1, 0)
  aqui('avisar')
  ldr(2, 4, 0x10)
  cmp(2, 0)
  salto(si.igual, 'siguiente')
  op(R0_ES_R4)
  bl(aviso) // «bx r2»
  aqui('siguiente')
  adds(4, 0x24)
  subs(5, 1)
  salto(si.distinto, 'impresora')
  aqui('fin')
  op(0xbcf0) // pop {r4-r7}
  op(0xbc01) // pop {r0}
  op(0x4700) // bx r0
  if (codigo.length % 2) op(0x46c0)

  const literal = codigo.length
  op(impresoras & 0xffff)
  op(impresoras >>> 16)
  codigo[cargaImpresoras] |= (o + literal * 2 - ((o + cargaImpresoras * 2 + 4) & ~3)) / 4
  if (guardia !== null) {
    op(guardia & 0xffff)
    op(guardia >>> 16)
    codigo[cargaGuardia] |= (o + (literal + 2) * 2 - ((o + cargaGuardia * 2 + 4) & ~3)) / 4
  }

  for (const s of saltos) {
    const d = etiquetas[s.e] - (s.k + 2) // en medias palabras desde pc
    if (s.base === SIEMPRE) codigo[s.k] = s.base | (d & 0x7ff)
    else {
      if (d < -128 || d > 127) throw new Error('salto fuera de alcance')
      codigo[s.k] = s.base | (d & 0xff)
    }
  }
  if (codigo.length * 2 > n) throw new Error('la rutina no cabe')
  const out = new Uint8Array(n) // lo que sobra, a cero: no se ejecuta
  codigo.forEach((x, k) => out.set([x & 0xff, x >> 8], k * 2))
  return out
}
