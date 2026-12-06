// Texto instantáneo en RojoFuego, VerdeHoja, Esmeralda, Rubí y Zafiro (estos dos, al final de este archivo: su motor
// de texto es otro).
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

// RUBÍ Y ZAFIRO (pret/pokeruby, text.c). No tienen RunTextPrinters: cada caja es una «struct Window» y la rutina
// UpdateWindowText pinta UNA letra por llamada (una por fotograma). Al acabar la letra, su rama «por defecto» pone el
// estado CHAR_DELAY y el contador de espera con GetTextDelay(win), que devuelve 6, 3 o 1 según la velocidad (la tabla
// sTextSpeedDelays) y siempre 3 si PlayerCanInterruptDelay es falso (autoscroll, combate o concurso por cable).
// Un 1 solo sale con la velocidad en «Rápido» y sin cable, así que es la señal buena: no se mira el byte de opciones.
// El parche reescribe GetTextDelay, en su mismo sitio (44 bytes, literales incluidos): cuando iba a devolver 1, en
// vez de volver a la llamada (que guardaría el 1 y esperaría un fotograma) vuelve a otra dirección de la misma
// UpdateWindowText: la que pone el estado NORMAL y pinta la letra siguiente, justo lo que el juego haría al fotograma
// siguiente al agotarse la espera. Así, con «Rápido», se pinta seguido hasta que el texto pide otra cosa (pausa,
// pulsación, desplazamiento o fin), que salen de la rama del estado como siempre. Con «Lento», «Normal» o en
// cable vuelve como siempre. El contador de espera queda sin tocar, y no importa: el estado es NORMAL y quien lo
// necesita (pausas, esperas de botón) lo escribe antes de usarlo.
// Rubí (Rev 1) y Zafiro (Rev 0) españolas tienen las mismas direcciones. Para otras versiones se busca por forma.
const FIRMA_RS = hex('00 b5 .. .. .. .. 00 06 00 28 0b d0 03 49 04 48 00 7d 40 07 40 0f 40 18 00 78 04 e0 .. .. .. .. .. .. .. .. 03 20 02 bc 08 47')
// el principio de PlayerCanInterruptDelay: push {lr}; movs r1,#1; ldr r0,[pc,..]; ldrb r0,[r0]; cmp r0,#2
const PRINCIPIO_PUEDE_INTERRUMPIR = hex('00 b5 01 21 .. 48 00 78 02 28')
// lo que rodea a la llamada de UpdateWindowText: «movs r0,#3; strh r0,[r4,#22]; adds r0,r4,#0; bl GetTextDelay;
// strb r0,[r4,#13]; movs r0,#0; pop {r4}»
const ANTES_LLAMADA = hex('03 20 e0 82 20 1c')
const DESPUES_LLAMADA = hex('60 73 00 20 10 bc')
// el bloque de destino: «movs r0,#2; strh r0,[r4,#22]; b ...», y allí «adds r0,r4,#0; bl PrintNextChar; ldrh r0,[r4,#22]»
const BLOQUE_NORMAL = hex('02 20 e0 82')
const coincide = (b, o, f) => o >= 0 && o + f.length <= b.length && f.every((x, k) => x === null || b[o + k] === x)

export const buscarTextoGradualRS = (b) => {
  const hallados = []
  for (let i = b.indexOf(FIRMA_RS[0]); i !== -1 && i + FIRMA_RS.length <= b.length; i = b.indexOf(FIRMA_RS[0], i + 1)) {
    if (i % 4 || !coincide(b, i, FIRMA_RS)) continue
    const puede = destinoBl(b, i + 2)
    const tabla = u32(b, i + 0x1c)
    const ajustes = u32(b, i + 0x20)
    // la tabla de esperas es 6, 3, 1 (lento, normal, rápido) y el literal de las opciones apunta a la RAM
    if (puede === null || !coincide(b, puede, PRINCIPIO_PUEDE_INTERRUMPIR) || tabla >>> 24 !== 8 || ajustes >>> 24 !== 2) continue
    if (b[tabla - 0x08000000] !== 6 || b[tabla - 0x08000000 + 1] !== 3 || b[tabla - 0x08000000 + 2] !== 1) continue
    hallados.push({ o: i, n: 44, tipo: 'rs', tabla, ajustes })
  }
  if (hallados.length !== 1) return null
  const g = hallados[0]
  // un único llamador: ninguna otra llamada ni puntero a GetTextDelay, porque el parche cambia adónde vuelve
  let llamada = -1
  for (let p = 0; p + 4 <= b.length; p += 2) {
    if ((b[p + 1] & 0xf8) !== 0xf0 || destinoBl(b, p) !== g.o) continue
    if (llamada !== -1) return null
    llamada = p
  }
  const puntero = (0x08000000 + g.o + 1) >>> 0
  for (let p = 0; p + 4 <= b.length; p += 4) if (u32(b, p) === puntero) return null
  if (llamada === -1 || !coincide(b, llamada - 6, ANTES_LLAMADA) || !coincide(b, llamada + 4, DESPUES_LLAMADA)) return null
  // el bloque NORMAL de la misma rutina, el más cercano por detrás de la llamada, que salta a «adds r0,r4,#0; bl; ldrh r0,[r4,#22]»
  for (let d = llamada - 2; d >= llamada - 0xf0; d -= 2) {
    if (!coincide(b, d, BLOQUE_NORMAL) || (b[d + 5] & 0xf8) !== 0xe0) continue
    let salto = u16(b, d + 4) & 0x7ff
    if (salto & 0x400) salto -= 0x800
    const sigue = d + 4 + 4 + salto * 2
    if (b[sigue] !== 0x20 || b[sigue + 1] !== 0x1c || destinoBl(b, sigue + 2) === null || u16(b, sigue + 6) !== 0x8ae0) continue
    const retorno = llamada + 4 - d // cuánto hay que restar a la dirección de vuelta (la que sigue al «bl»)
    if (retorno > 255) return null
    return { ...g, retorno }
  }
  return null
}

// La rutina nueva de Rubí y Zafiro (Thumb), 44 bytes. r2 guarda la dirección de vuelta (PlayerCanInterruptDelay solo
// usa r0 y r1) y se devuelve con «bx r2», así no hace falta pila ni literal para el destino.
export const rutinaNuevaRS = ({ o, n, tabla, ajustes, retorno }, rom) => {
  const bl = [u16(rom, o + 2), u16(rom, o + 4)] // la llamada a PlayerCanInterruptDelay, en el mismo sitio
  const h = [
    0x4672, // mov r2, lr
    bl[0], bl[1], // bl PlayerCanInterruptDelay
    0x0600, // lsls r0, r0, #24 (y pone la bandera Z)
    0xd000 | 10, // beq sin_interrupcion
    0x4900 | 6, // ldr r1, =tabla de esperas
    0x4800 | 6, // ldr r0, =opciones guardadas
    0x7d00, // ldrb r0, [r0, #20]
    0x0740, // lsls r0, r0, #29
    0x0f40, // lsrs r0, r0, #29
    0x1840, // adds r0, r0, r1
    0x7800, // ldrb r0, [r0]  -> la espera
    0x2801, // cmp r0, #1
    0xd100, // bne +0 (se salta la resta)
    0x3a00 | retorno, // subs r2, #retorno: vuelve al bloque NORMAL de UpdateWindowText
    0x4710, // bx r2
    0x2003, // sin_interrupcion: movs r0, #3
    0x4710 // bx r2
  ]
  const out = new Uint8Array(n)
  h.forEach((x, k) => out.set([x & 0xff, x >> 8], k * 2))
  const lit = (v, k) => out.set([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, v >>> 24], k)
  lit(tabla, 36)
  lit(ajustes, 40)
  return out
}

// La rutina nueva (Thumb). struct TextPrinter, 0x24 bytes: +0x04 ventana, +0x10 función de aviso, +0x1B activa,
// +0x1D velocidad. r4 = impresora, r5 = las que quedan, r6 = ¿ha pintado algo?, r7 = tope de letras por fotograma
export const rutinaNueva = (datos, rom) => {
  if (datos.tipo === 'rs') return rutinaNuevaRS(datos, rom)
  const { o, n, pintar, copiar, aviso, impresoras, guardia = null } = datos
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
