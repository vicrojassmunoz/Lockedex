// Texto instantáneo en Diamante, Perla y Platino (mejora de comodidad): con la velocidad del texto en «Rápido» el
// cuadro sale de golpe en vez de letra a letra. Con «Lento» y «Normal» no cambia nada.
//
// Cómo pinta el texto la 4.ª generación (pret/pokediamond y pret/pokeplatinum, src/text.c, «TextPrinter»):
//  · AddTextPrinter crea una «struct TextPrinter» (0x30 bytes en DP, 0x34 en Platino) y una tarea de sistema
//    (TextPrinterTask) que se ejecuta una vez por fotograma. Guarda la velocidad en 7 bits del campo de opciones
//    (+0x25 en DP, +0x29 en Platino) ya restada en 1, así que la espera entre letras de las opciones (8, 4 y 1
//    fotogramas para «Lento», «Normal» y «Rápido»; Options_TextFrameDelay) queda en 7, 3 y 0. Velocidad 0 o 0xFF
//    en la llamada = imprimir todo de golpe en la propia AddTextPrinter (no sirve: esa rama solo sale con «fin»
//    y gira 1024 veces ante una espera de botón, así que un diálogo de varias cajas se quedaría cortado).
//  · La tarea llama a RenderFont (envoltorio que repite mientras RenderText devuelve 2 = «código de control
//    consumido») y según lo devuelto: 0 = «he pintado una letra» (copia la ventana a VRAM y llama al aviso), 1 = fin
//    (quita la impresora), 3 = espera/pausa/botón (llama al aviso) y nada más. RenderText pinta como mucho UNA letra
//    por llamada y, con la espera guardada a 0 («Rápido»), no espera nunca: una letra por fotograma.
//
// El parche reescribe la tarea en su sitio (104 bytes; en DS no hay hueco libre) para que, con la espera guardada a
// 0, siga llamando a RenderFont mientras devuelva 0. Las pausas, las esperas de botón, los saltos de página, el
// desplazamiento y los códigos de aviso devuelven 3 y esperan como siempre; al final del texto devuelve 1. Lo pintado
// en ese fotograma se copia a VRAM UNA vez, antes de avisar o de quitar la impresora (la original copiaba tras cada
// letra, que aquí serían cientos de copias de toda la ventana). Con «Lento» o «Normal» hace exactamente lo mismo que
// la original. Los textos que el juego pinta por su cuenta con velocidad 1 también saldrán de golpe.
//
// Función de aviso: la original la llama además después de CADA letra, con el parámetro 0. Los avisos del juego
// (combate, mochila, menú de equipo y evolución; pret/pokeplatinum) solo hacen algo con los códigos 1 a 5, que son
// sonidos, y con 0 devuelven FALSE sin más: con la espera a 0 esas llamadas se saltan. La llamada de los códigos
// (parámetro distinto de 0) y la espera mientras devuelva TRUE quedan como estaban. Sin esto, todos los mensajes de
// combate seguirían letra a letra, porque todos llevan aviso.
//
// No se toca RenderText, ni el envoltorio, ni AddTextPrinter, ni overlays: solo bytes del ARM9, que en estas ROM va
// sin comprimir (se comprueba en el pie del ARM9: ModuleParams.compressed_static_end = 0). Tampoco hace falta
// recomprimir ningún overlay (nds.js no sabría). Se busca por su forma, no por dirección, y tiene que salir una sola
// vez y bien formada: si no, no se toca nada.
//
// Registros de la rutina nueva: r4 = impresora, r5 = impresora + 0x20 (para los campos de un byte), r6 = «he pintado
// algo en esta llamada», r7 = lo que devolvió RenderFont.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const hex = (t) => t.split(' ').map((x) => (x === '..' ? null : parseInt(x, 16)))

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
const coincide = (b, o, patron) => o >= 0 && o + patron.length <= b.length && patron.every((x, k) => x === null || b[o + k] === x)

// La tarea original (TextPrinterTask), 104 bytes; «..» = las llamadas (bl). Se lee así:
//   push {r4,lr}; ldr r0,=desactivado; adds r4,r1,#0; ldrb r0,[r0]; cmp r0,#0; bne fin
//   adds r0,r4,#0; adds r0,#CBRES; ldrb r0,[r0]; cmp r0,#0; bne llamar_aviso
//   movs r0,#0; strh r0,[r4,#PARAM]; ldrb r0..r2,[r4,#COLORES..]; bl colores
//   adds r0,r4,#0; bl RenderFont-envoltorio; cmp r0,#0; beq pintado; cmp r0,#1; beq fin_texto; cmp r0,#3; beq aviso; pop
//   pintado: ldr r0,[r4,#4]; bl copiar; aviso: ldr r2,[r4,#AVISO]; cmp r2,#0; beq fin; ldrh r1,[r4,#PARAM];
//   adds r0,r4,#0; blx r2; adds r4,#CBRES; strb r0,[r4]; pop
//   fin_texto: adds r4,#ID; ldrb r0,[r4]; bl quitar_impresora; pop
//   llamar_aviso: ldrh r1,[r4,#PARAM]; ldr r2,[r4,#AVISO]; adds r0,r4,#0; blx r2; adds r4,#CBRES; strb r0,[r4]; pop
// Diamante y Perla (struct de 0x30) y Platino (de 0x34): los campos desde los colores van 4 bytes más arriba.
const VARIANTES = [
  {
    nombre: 'dp',
    d: 0,
    firma: hex('10 b5 19 48 0c 1c 00 78 00 28 2c d1 20 1c 29 30 00 78 00 28 21 d1 00 20 60 85 60 7c a1 7c e2 7c .. .. .. .. 20 1c .. .. .. .. 00 28 04 d0 01 28 0e d0 03 28 03 d0 10 bd 60 68 .. .. .. .. a2 69 00 2a 10 d0 61 8d 20 1c 90 47 29 34 20 70 10 bd 28 34 20 78 .. .. .. .. 10 bd 61 8d a2 69 20 1c 90 47 29 34 20 70 10 bd')
  },
  {
    nombre: 'pt',
    d: 4,
    firma: hex('10 b5 19 48 0c 1c 00 78 00 28 2c d1 20 1c 2d 30 00 78 00 28 21 d1 00 20 e0 85 60 7d a1 7d e2 7d .. .. .. .. 20 1c .. .. .. .. 00 28 04 d0 01 28 0e d0 03 28 03 d0 10 bd 60 68 .. .. .. .. e2 69 00 2a 10 d0 e1 8d 20 1c 90 47 2d 34 20 70 10 bd 2c 34 20 78 .. .. .. .. 10 bd e1 8d e2 69 20 1c 90 47 2d 34 20 70 10 bd')
  }
]
const LARGO = 104
// dentro de la tarea: dónde están sus cuatro llamadas
const BL_COLORES = 32
const BL_ENVOLTORIO = 38
const BL_COPIAR = 58
const BL_QUITAR = 84
// el envoltorio de RenderFont: «push {r4,lr}; adds r4,r0,#0; ldrb r0,[r4,#9]; adds r1,r4,#0; bl RenderText; cmp r0,#2; beq; pop {r4,pc}»
const ENVOLTORIO = hex('10 b5 04 1c 60 7a 21 1c .. .. .. .. 02 28 f9 d0 10 bd')

/**
 * Busca la tarea de impresión de texto en el ARM9. Devuelve { o, d, nombre, colores, envoltorio, copiar, quitar }
 * (desplazamientos del ARM9; los cuatro últimos, los destinos de sus llamadas) o null si la firma no sale una sola
 * vez y bien formada (otra región, ROM ya parcheada, HGSS…) o si el ARM9 va comprimido. `an` se admite por simetría
 * con el resto de mejoras; hoy no hace falta.
 */
export const buscarTextoDS = (nds, an) => {
  const rom = nds.rom
  const base = u32(rom, 0x20)
  const tam = u32(rom, 0x2c)
  const ram = u32(rom, 0x28)
  const b = arm9De(nds)
  // sin comprimir: el pie (0xDEC00621 + ModuleParams) va detrás del ARM9 y compressed_static_end vale 0
  if (u32(rom, base + tam) !== 0xdec00621) return null
  const params = u32(rom, base + tam + 4)
  if (params + 0x18 > tam || u32(b, params + 0x14) !== 0) return null

  const hallados = []
  for (const v of VARIANTES) {
    for (let i = b.indexOf(v.firma[0]); i !== -1 && i + LARGO + 4 <= b.length; i = b.indexOf(v.firma[0], i + 1)) {
      if (i % 4 || !coincide(b, i, v.firma)) continue
      const colores = destinoBl(b, i + BL_COLORES)
      const envoltorio = destinoBl(b, i + BL_ENVOLTORIO)
      const copiar = destinoBl(b, i + BL_COPIAR)
      const quitar = destinoBl(b, i + BL_QUITAR)
      if ([colores, envoltorio, copiar, quitar].some((x) => x === null || x < 0 || x >= b.length)) continue
      if (!coincide(b, envoltorio, ENVOLTORIO)) continue
      // el literal que sigue a la tarea apunta a la RAM (el «desactivado»)
      if (u32(b, i + LARGO) >>> 24 !== ram >>> 24) continue
      hallados.push({ o: i, d: v.d, nombre: v.nombre, colores, envoltorio, copiar, quitar })
    }
  }
  if (hallados.length !== 1) return null
  const h = hallados[0]
  // la tarea se llama por puntero (AddTextPrinter la pasa a la creación de la tarea): su dirección con el bit de
  // Thumb tiene que salir una sola vez como literal, y ningún «bl» la llama directamente
  const puntero = (ram + h.o + 1) >>> 0
  let punteros = 0
  for (let p = 0; p + 4 <= b.length; p += 4) if (u32(b, p) === puntero) punteros++
  if (punteros !== 1) return null
  for (let p = 0; p + 4 <= b.length; p += 2) if ((b[p + 1] & 0xf8) === 0xf0 && destinoBl(b, p) === h.o) return null
  return h
}

// Ensamblador mínimo de Thumb para la rutina nueva: medias palabras con etiquetas
const ensamblar = (hallazgo, b) => {
  const { o, d, colores, envoltorio, copiar, quitar } = hallazgo
  const codigo = []
  const etiquetas = {}
  const saltos = []
  const op = (x) => codigo.push(x)
  const aqui = (e) => (etiquetas[e] = codigo.length)
  const si = { igual: 0xd000, distinto: 0xd100 }
  const salto = (base, e) => (saltos.push({ k: codigo.length, base, e }), op(base))
  const bl = (destino) => {
    const dd = destino - (o + codigo.length * 2 + 4)
    op(0xf000 | ((dd >> 12) & 0x7ff))
    op(0xf800 | ((dd >> 1) & 0x7ff))
  }
  // campos de la impresora (los de un byte se llegan por r5 = impresora + 0x20)
  const COLORES = 0x11 + d
  const AVISO = 0x18 + d
  const VELOCIDAD = 0x25 + d
  const ID = 0x28 + d
  const RESULTADO_AVISO = 0x29 + d
  const PARAM = 0x2a + d
  const ldrbR5 = (campo) => op(0x7800 | ((campo - 0x20) << 6) | (5 << 3))
  const ldrbR4 = (rt, campo) => op(0x7800 | (campo << 6) | (4 << 3) | rt)

  op(0xb5f0) // push {r4-r7, lr}
  op(0x4819) // ldr r0, =desactivado (el literal está justo detrás de la rutina, como en la original)
  op(0x1c0c) // adds r4, r1, #0
  op(0x7800) // ldrb r0, [r0]
  op(0x2800) // cmp r0, #0
  salto(si.distinto, 'fin')
  op(0x1c25) // adds r5, r4, #0
  op(0x3520) // adds r5, #0x20
  op(0x2600) // movs r6, #0 (también el cero del strh)
  ldrbR5(RESULTADO_AVISO)
  op(0x2800) // cmp r0, #0
  salto(si.distinto, 'aviso') // el aviso de la vez anterior sigue esperando: se le llama, como antes
  op(0x8000 | ((PARAM >> 1) << 6) | (4 << 3) | 6) // strh r6, [r4, #PARAM]
  ldrbR4(0, COLORES)
  ldrbR4(1, COLORES + 1)
  ldrbR4(2, COLORES + 2)
  bl(colores)
  aqui('letra')
  op(0x1c20) // adds r0, r4, #0
  bl(envoltorio)
  op(0x2800) // cmp r0, #0
  salto(si.distinto, 'no pinta')
  op(0x2601) // movs r6, #1 (se ha pintado)
  ldrbR5(VELOCIDAD)
  op(0x0640) // lsls r0, r0, #25 (los 7 bits de la espera; el bit 7 de aviso de «con velocidad» se va)
  salto(si.igual, 'letra') // sin espera: la letra siguiente ya, sin llamar al aviso (con 0 no hace nada)
  aqui('copiar')
  op(0x6860) // ldr r0, [r4, #4] (la ventana)
  bl(copiar)
  aqui('aviso')
  op(0x6800 | ((AVISO >> 2) << 6) | (4 << 3) | 2) // ldr r2, [r4, #AVISO]
  op(0x2a00) // cmp r2, #0
  salto(si.igual, 'fin')
  op(0x8800 | ((PARAM >> 1) << 6) | (4 << 3) | 1) // ldrh r1, [r4, #PARAM]
  op(0x1c20) // adds r0, r4, #0
  op(0x4790) // blx r2
  op(0x7000 | ((RESULTADO_AVISO - 0x20) << 6) | (5 << 3)) // strb r0, [r5, #RESULTADO_AVISO]
  aqui('fin')
  op(0xbdf0) // pop {r4-r7, pc}
  aqui('no pinta')
  op(0x1c07) // adds r7, r0, #0
  op(0x2e00) // cmp r6, #0
  salto(si.igual, 'tras copiar')
  op(0x6860) // ldr r0, [r4, #4]
  bl(copiar) // lo pintado en esta llamada se tiene que ver antes de avisar o de quitar la impresora
  aqui('tras copiar')
  op(0x2f01) // cmp r7, #1
  salto(si.distinto, 'aviso') // 3: espera; el aviso, como siempre
  ldrbR5(ID)
  bl(quitar) // 1: fin del texto
  op(0xbdf0) // pop {r4-r7, pc}
  while (codigo.length * 2 < LARGO) op(0x46c0) // relleno (nop): el literal tiene que seguir en su sitio

  for (const s of saltos) {
    const dd = etiquetas[s.e] - (s.k + 2)
    if (dd < -128 || dd > 127) throw new Error('salto fuera de alcance')
    codigo[s.k] = s.base | (dd & 0xff)
  }
  if (codigo.length * 2 !== LARGO) throw new Error(`la rutina mide ${codigo.length * 2} y tendría que medir ${LARGO}`)
  const out = new Uint8Array(LARGO)
  codigo.forEach((x, k) => out.set([x & 0xff, x >> 8], k * 2))
  void b
  return out
}

/**
 * El cambio del texto instantáneo como [[desplazamiento en el ARM9, bytes]], listo para sumarlo a los parches del
 * ARM9 del motor (`arm9.push(...)`; se escriben tras montar la ROM, en `u32(rom, 0x20) + o`). Comprueba que la tarea
 * sigue siendo la original; si no (ROM ya parcheada o `hallazgo` de otra ROM), lanza un error.
 */
export const aplicarTextoInstantaneoDS = (nds, an, hallazgo) => {
  if (!hallazgo) throw new Error('Texto instantáneo: no se encontró la tarea de impresión')
  const b = arm9De(nds)
  const v = VARIANTES.find((x) => x.nombre === hallazgo.nombre)
  if (!v || !coincide(b, hallazgo.o, v.firma)) throw new Error('Texto instantáneo: el código no es el esperado')
  return [[hallazgo.o, ensamblar(hallazgo, b)]]
}

/** Lo mismo escrito directamente en una ROM ya montada (`rom` = la salida de escribirNDS, con la misma cabecera) */
export const parchearTextoInstantaneoDS = (rom, nds, an, hallazgo) => {
  const base = u32(rom, 0x20)
  for (const [o, bytes] of aplicarTextoInstantaneoDS(nds, an, hallazgo)) rom.set(bytes, base + o)
  return rom
}
