// Especies que Diamante, Perla y Platino llevan escritas en el código del ARM9 (no en los datos ni en los guiones):
// los que vagan, los nombres que dicen el rival y el compañero sobre su inicial, y el Bidoof de la demostración de
// captura. Todo se busca por su forma exacta (instrucciones y constantes) y, si no sale una sola vez, se devuelve
// null y no se toca. Comprobado desensamblando Perla (US), Diamante (ES) y Platino (ES); los nombres de las
// funciones y lo que hacen, de pret/pokeplatinum (roaming_pokemon.c, system_vars.c, field_battle_data_transfer.c).
// El ARM9 de estas ROM va sin comprimir, así que cada cambio se hace en su sitio, sin espacio libre.
//
// Los que vagan (RoamingPokemon_ActivateSlot): un «switch» por hueco que pone especie y nivel. Se cambia por una
// tabla de [especie, nivel]. En Platino, además, SystemVars_SetRoamingSpeciesState apunta la captura o la derrota
// mirando la especie (Mesprit, Cresselia, Moltres, Zapdos, Articuno): se cambia a la vez, o el juego no se
// enteraría de que lo has capturado. En Diamante y Perla no existe esa función (el combate solo borra al vagante).
// Darkrai (hueco 2) es de evento y no se toca.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

/** Huecos de vagantes de cada familia: [especie original, nivel] */
export const HUECOS_VAGANTES = {
  dp: [[481, 50], [488, 50], [491, 40]],
  pt: [[481, 50], [488, 50], [491, 40], [146, 60], [145, 60], [144, 60]],
  hgss: [[243, 40], [244, 40], [380, 35], [381, 35]]
}
const DARKRAI = 491

// Una forma es una lista de medias palabras: número = tal cual; 'bl' = llamada (dos medias palabras, da igual a
// dónde); ['lit', valor] = «ldr rX, =valor»; 'x' = cualquiera
const casa = (b, o, forma) => {
  let p = o
  for (const f of forma) {
    if (p + 4 > b.length) return false
    const x = u16(b, p)
    if (f === 'bl') {
      if ((x & 0xf800) !== 0xf000 || (u16(b, p + 2) & 0xf800) !== 0xf800) return false
      p += 4
      continue
    }
    if (Array.isArray(f)) {
      if ((x & 0xf800) !== 0x4800) return false
      const a = ((p + 4) & ~3) + (x & 0xff) * 4
      if (a + 4 > b.length || u32(b, a) !== f[1]) return false
    } else if (f !== 'x' && x !== f) return false
    p += 2
  }
  return true
}
/** La única posición donde sale la forma, o null */
const unica = (b, forma, paso = 2) => {
  let hallada = null
  for (let o = 0; o + forma.length * 2 <= b.length; o += paso)
    if (casa(b, o, forma)) {
      if (hallada !== null) return null
      hallada = o
    }
  return hallada
}

const ACTIVAR = {
  dp: [0x2d00, 0xd004, 0x2d01, 0xd005, 0x2d02, 0xd007, 0xe009, ['lit', 481], 0x2632, 0xe00a, 0x277a, 0x00bf, 0x2632, 0xe006, ['lit', 491], 0x2628, 0xe003],
  pt: [0x9804, 0x2805, 0xd81e, 0x1800, 0x4478, 0x88c0, 0x0400, 0x1400, 0x4487, 0x000a, 0x0010, 0x0018, 0x001e, 0x0024, 0x002a, ['lit', 481], 0x2532, 0xe013, 0x247a, 0x00a4, 0x2532, 0xe00f, ['lit', 491], 0x2528, 0xe00c, 0x2492, 0x253c, 0xe009, 0x2491, 0x253c, 0xe006, 0x2490, 0x253c, 0xe003]
}
const CASO = [0x1c11, 'bl', 0xbd08]
const ESTADO_PT = [0xb508, ['lit', 481], 0x4299, 0xdc0a, 0xda0d, 0x2992, 0xdc1e, 0x2990, 0xdb1c, 0xd018, 0x2991, 0xd012, 0x2992, 0xd00c, 0xbd08, 0x1ddb, 0x4299, 0xd004, 0xbd08, ...CASO, ...CASO, ...CASO, ...CASO, ...CASO, 0x46c0, 481, 0]
// SystemVars_GetRivalStarter y GetPlayerCounterpartStarter, una detrás de otra (iguales en las dos familias)
const funcionInicial = (resto) => [0xb508, 0x4907, 'bl', 0x4a06, 0x4290, ...resto, 0x1c10, 0xbd08, 0x46c0, 'x', 0, 387, 0]
const NOMBRES_INICIAL = [...funcionInicial([0xd101, 0x1cd2, 0xe003, 0x1cd1, 0x4288, 0xd100, 0x1d92]), ...funcionInicial([0xd101, 0x1d92, 0xe003, 0x1cd1, 0x4288, 0xd000, 0x1cd2])]
// Demostración de captura: «Pokemon_InitWith(mon, SPECIES_BIDOOF, 2, …)»
const DEMO = [0x9001, 0x2202, 0x9202, 0x9003, ['lit', 399], 0x1c30, 0x2320]

/** { activar, estado } (posiciones en el ARM9) o null. En Platino hacen falta las dos */
export const buscarVagantesDS = (arm9, familia) => {
  if (familia === 'hgss') return buscarVagantesHGSS(arm9)
  const activar = unica(arm9, ACTIVAR[familia])
  if (activar === null) return null
  if (familia !== 'pt') return { activar, estado: null }
  const estado = unica(arm9, ESTADO_PT, 4)
  return estado === null ? null : { activar, estado }
}
// HeartGold y SoulSilver (pret/pokeheartgold, src/field_roamer.c, en el ARM9 descomprimido): Raikou y Entei (Nv. 40) y
// Latias y Latios (Nv. 35). Dos sitios: el «switch» de Save_CreateRoamerByID (especie en r6, nivel en r5) y
// SpeciesToRoamerIdx, que al acabar un combate busca al vagante POR ESPECIE. null = no se toca
const CREAR_HGSS = [0x2803, 'x', 0x1800, 0x4478, 0x88c0, 0x0400, 0x1400, 0x4487, 0x0006, 0x000c, 0x0012, 0x001a, 0x26f3, 0x2528, 'x', 0x26f4, 0x2528, 'x', 0x265f, 0x00b6, 0x2523, 'x', 'x', 0x2523]
const BUSCAR_HGSS = [0xb508, 0x215f, 0x0089, 0x4288, 'x', 'x', 0x28f4, 'x', 0x28f3, 'x', 'x', 0x28f4, 'x', 'x', 0x1c49, 0x4288, 'x', 'x', 0x2000, 0xbd08, 0x2001, 0xbd08, 0x2003, 0xbd08, 0x2002, 0xbd08, 'bl', 0x2004, 0xbd08]
const buscarVagantesHGSS = (arm9) => {
  const crear = unica(arm9, CREAR_HGSS)
  const buscar = unica(arm9, BUSCAR_HGSS, 4)
  return crear === null || crear % 4 || buscar === null ? null : { crear, buscar }
}
const aplicarVagantesHGSS = (arm9, { crear, buscar }, especies) => {
  const niveles = HUECOS_VAGANTES.hgss.map(([, n]) => n)
  // Desde el «cmp r0, #3» (48 bytes hasta el aviso de error, que se queda): tabla (especie, nivel) → r6, r5
  const c = trozo(arm9, crear, 0x30)
  const T = 0x10
  c.pon(0, 0x2803, si(MAYOR, crear + 2, crear + 0x32), 0x0081, adr(2, crear + 6, crear + T), 0x1852, 0x8816, 0x8855, salto(crear + 14, crear + 0x3a))
  c.pon(T, ...especies.flatMap((e, k) => [e, niveles[k]]))
  // SpeciesToRoamerIdx: recorre la tabla; el aviso de «no es ninguno» (bl) se queda
  const b = trozo(arm9, buscar, 0x3a)
  const TB = 0x24
  b.pon(0, 0xb508, adr(2, buscar + 2, buscar + TB), 0x2100, 0x004b, 0x5ad3, 0x4298, si(IGUAL, buscar + 12, buscar + 0x1e), 0x3101, 0x2904, 0xd3f8)
  const aviso = destinoBL(arm9, buscar + 0x34)
  b.pon(20, ...bl(buscar + 20, aviso), 0x2004, 0xbd08, 0x46c0, 0x1c08, 0xbd08)
  b.pon(TB, ...especies)
  return [[crear, c.bytes], [buscar, b.bytes]]
}
export const buscarNombresInicialDS = (arm9) => unica(arm9, NOMBRES_INICIAL, 4)
/** La posición de la constante 399 de la demostración de captura, o null */
export const buscarDemoDS = (arm9) => {
  const o = unica(arm9, DEMO)
  if (o === null) return null
  const i = o + 8
  return ((i + 4) & ~3) + (u16(arm9, i) & 0xff) * 4
}

// --- Ensamblado Thumb (ARM Architecture Reference Manual) ---
const salto = (desde, hasta) => 0xe000 | (((hasta - (desde + 4)) >> 1) & 0x7ff)
const si = (cond, desde, hasta) => 0xd000 | (cond << 8) | (((hasta - (desde + 4)) >> 1) & 0xff)
const IGUAL = 0
const MAYOR = 8 // «hi», sin signo
/** adr rd, etiqueta: la etiqueta va por delante y alineada a 4 */
const adr = (rd, desde, hasta) => 0xa000 | (rd << 8) | ((hasta - ((desde + 4) & ~3)) >> 2)
const bl = (desde, hasta) => {
  const d = hasta - (desde + 4)
  return [0xf000 | ((d >> 12) & 0x7ff), 0xf800 | ((d >> 1) & 0x7ff)]
}
const destinoBL = (b, o) => {
  let d = ((u16(b, o) & 0x7ff) << 12) | ((u16(b, o + 2) & 0x7ff) << 1)
  if (d & 0x400000) d -= 0x800000
  return o + 4 + d
}
/** Un trozo de «largo» bytes que empieza siendo el original: pon(desplazamiento, ...medias palabras) */
const trozo = (arm9, o, largo) => {
  const bytes = arm9.slice(o, o + largo)
  const pon = (d, ...hs) =>
    hs.forEach((h, k) => {
      bytes[d + k * 2] = h & 0xff
      bytes[d + k * 2 + 1] = (h >> 8) & 0xff
    })
  return { bytes, pon }
}

/**
 * Cambios del ARM9 para los vagantes: especies = una por hueco de HUECOS_VAGANTES[familia] (la de Darkrai se
 * respeta aunque se pida otra). Devuelve [[posición, bytes]].
 */
export const aplicarVagantesDS = (arm9, familia, hallazgo, especies) => {
  const huecos = HUECOS_VAGANTES[familia]
  const final = huecos.map(([original], k) => (original === DARKRAI ? DARKRAI : especies[k] || original))
  if (familia === 'hgss') return aplicarVagantesHGSS(arm9, hallazgo, final)
  const tabla = final.flatMap((e, k) => [e, huecos[k][1]])
  const a = hallazgo.activar
  const out = []
  if (familia === 'pt') {
    // desde «ldr r0, [sp, #0x10]» (el hueco): cmp r0, #5; bhi (se quedan) → tabla → r4 = especie, r5 = nivel
    const t = trozo(arm9, a, 0x2a + tabla.length * 2)
    const T = 0x12
    t.pon(6, 0x0080, adr(1, a + 8, a + T), 0x1809, 0x880c, 0x884d, salto(a + 0x10, a + 0x4c))
    t.pon(T, ...tabla)
    out.push([a, t.bytes])
  } else {
    // desde «cmp r5, #0»: r5 = hueco → r7 = especie, r6 = nivel
    const T = 0x12
    const t = trozo(arm9, a, T + tabla.length * 2)
    t.pon(0, 0x2d02, si(MAYOR, a + 2, a + 0x22), 0x00a8, adr(1, a + 6, a + T), 0x1809, 0x880f, 0x884e, salto(a + 14, a + 0x2a), 0x46c0)
    t.pon(T, ...tabla)
    out.push([a, t.bytes])
  }
  if (familia === 'pt') {
    // La función entera: r3 = especie, r1 = estado; una comparación por vagante y la llamada de siempre
    const e = hallazgo.estado
    const t = trozo(arm9, e, 0x52)
    const STUBS = 0x28
    const T = 0x48
    const de = [0, 1, 3, 4, 5]
    t.pon(0, 0xb538, 0x1c0b, 0x1c11, adr(2, e + 6, e + T))
    de.forEach((hueco, k) => {
      const d = 8 + k * 6
      t.pon(d, 0x8814 | (k << 6), 0x42a3, si(IGUAL, e + d + 4, e + STUBS + k * 6))
      // la llamada original de este caso (adds r1, r2, #0; bl; pop), movida de sitio
      const original = destinoBL(arm9, e + 0x26 + k * 8 + 2)
      t.pon(STUBS + k * 6, ...bl(e + STUBS + k * 6, original), 0xbd38)
    })
    t.pon(0x26, 0xbd38)
    t.pon(T, ...de.map((hueco) => final[hueco]))
    out.push([e, t.bytes])
  }
  return out
}

/**
 * El rival y el compañero nombran (y en la demostración usan) el inicial que toca según el tuyo: las dos funciones
 * pasan a mirar una tabla con los tres iniciales nuevos [a, b, c], en el orden de elegir. Como antes: el rival, al
 * de a le toca b, al de b le toca c, y a cualquier otro a; el compañero, a → c, b → a, y a cualquier otro b.
 */
export const aplicarNombresInicialDS = (arm9, o, [a, b, c]) => {
  const t = trozo(arm9, o, 0x48)
  const COMUN = 0x32
  // rival: ldr r1, =variable (la constante de la segunda función, en o + 0x48); bl se queda
  t.pon(2, 0x4911)
  t.pon(8, adr(2, o + 8, o + 0x10), salto(o + 0x0a, o + COMUN))
  t.pon(0x0c, adr(2, o + 0x0c, o + 0x18), salto(o + 0x0e, o + COMUN))
  t.pon(0x10, a, b, c)
  t.pon(0x18, b, a, c)
  // compañero (o + 0x28): su «push; ldr; bl» no cambia
  t.pon(0x30, salto(o + 0x30, o + 0x0c))
  // común: r2 → tabla. Si r0 = tabla[0] devuelve tabla[1]; si r0 = tabla[1], tabla[2]; si no, tabla[0]
  t.pon(COMUN, 0x8811, 0x4288, si(IGUAL, o + COMUN + 4, o + 0x42), 0x3202, 0x8811, 0x4288, si(IGUAL, o + COMUN + 12, o + 0x42), 0x3a04, 0x8850, 0xbd08)
  return [[o, t.bytes]]
}

/** El Bidoof de la demostración pasa a ser otro (la constante de 32 bits) */
export const aplicarDemoDS = (o, especie) => [[o, Uint8Array.from([especie & 0xff, especie >> 8, 0, 0])]]

// --- Platino: Mesprit, Uxie, Azelf y Giratina, «vistos» ---
// La Pokédex de Sinnoh (y con ella la Nacional) pide haber visto las 210 especies, y a estos cuatro solo se les ve
// combatiendo con ellos: si el randomizer los cambia, no se podrían ver. En la Cueva Veraz, donde echa a volar el
// que vaga, se les apunta como vistos (SetSpeciesSeen, 0x31A; no existe en Diamante ni Perla). La orden
// «ActivateRoamingPokemon 0; Message n» (6 bytes) pasa a ser un Goto a un trozo al final del mismo guion, que hace
// lo de siempre y vuelve (como la mochila inicial, mochilaDS.js).
const VISTOS = [480, 481, 482, 487]
const ORD_GOTO = 0x0016
const ORD_VAGAR = 0x021c
const ORD_VISTO = 0x031a

/** { guion, o } en los guiones de Platino (archivos del NARC), o null si no sale una sola vez */
export const buscarCuevaVerazDS = (archivos) => {
  const out = []
  archivos.forEach((b, guion) => {
    for (let o = 0; o + 6 <= b.length; o++) if (u16(b, o) === ORD_VAGAR && b[o + 2] === 0 && u16(b, o + 3) === 0x002c) out.push({ guion, o })
  })
  return out.length === 1 ? out[0] : null
}

// La orden de 6 bytes que hay en «o» pasa a ser un Goto a un trozo al final del guion, que hace «antes», luego esa
// misma orden, y vuelve. Devuelve el archivo nuevo, más largo
const desviar = (b, o, antes) => {
  const inicio = b.length
  const media = (x) => [x & 0xff, x >> 8]
  const ir = (desde, hasta) => {
    const d = (hasta - (desde + 6)) >>> 0
    return [ORD_GOTO & 0xff, ORD_GOTO >> 8, d & 0xff, (d >>> 8) & 0xff, (d >>> 16) & 0xff, d >>> 24]
  }
  const cuerpo = [...antes.flatMap(media), ...b.slice(o, o + 6)]
  cuerpo.push(...ir(inicio + cuerpo.length, o + 6))
  const out = new Uint8Array(inicio + cuerpo.length)
  out.set(b)
  out.set(cuerpo, inicio)
  out.set(ir(o, inicio), o)
  return out
}

/** El guion con los cuatro «vistos» metidos */
export const marcarVistosDS = (b, o) => desviar(b, o, VISTOS.flatMap((e) => [ORD_VISTO, e]))

// --- Diamante y Perla: Uxie y Azelf, «vistos» ---
// A Mesprit, Dialga y Palkia el juego los apunta al enseñar su imagen, pero a Uxie y Azelf solo al combatirlos: con
// otra especie en su combate no habría forma de verlos (y la Nacional pide las 150 de Sinnoh sin contar a Manaphy,
// pokediamond, pokedex.c). Antes del combate se hace lo que el propio juego hace con Mesprit en la Cueva Veraz:
// ShowPokemonPic (0x208, que además lo marca visto, scrcmd.c), WaitABXPadPress (0x30) y cerrar la imagen (0x209).
// La espera final (0x03, 15 fotogramas en 0x800C, que el combate vuelve a escribir) deja que se cierre
export const enseniarAntesDS = (b, o, especie) => desviar(b, o, [0x0208, especie, 0, 0x0030, 0x0209, 0x0003, 15, 0x800c])
