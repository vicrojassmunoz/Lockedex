// División físico/especial por movimiento en la 3.ª gen (mejora de comodidad), como desde Diamante y Perla: Giga Drenado
// es especial y Triturar físico. Los cinco juegos de GBA; los de DS ya la traen.
//
// En el original la categoría la decide el tipo (pret/pokeemerald, include/battle.h: IS_TYPE_PHYSICAL es «tipo < ???»).
// Aquí se guarda en el byte 9 de cada movimiento de gBattleMoves (relleno de la estructura, a cero en los cinco juegos:
// 0 físico, 1 especial) y se desvían los sitios que miraban el tipo a una rutina escrita en el espacio libre:
//  · CalculateBaseDamage (pokemon.c): el objeto que sube un tipo, la rama física y la especial. La lluvia, el sol y
//    Absorbe Fuego solo estaban en la rama especial (fuego y agua siempre lo eran): al acabar la física se pasa por
//    ellos también. Sebo solo partía el At. Especial: ahora parte los dos.
//  · Cmd_datahpupdate (battle_script_commands.c): qué daño devuelven Contraataque y Manto Espejo.
//  · Cmd_accuracycheck: Entusiasmo solo quita precisión a los físicos.
// Los sitios se buscan por su forma, que es la misma en los cinco (cambian los registros). Si uno solo no sale justo una
// vez, no se toca nada. El código es propio; nada de parches de terceros.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const ROM = 0x08000000
const CODIGO = 0x200000 // el código del juego está en los primeros 2 MB

export const TAM_RUTINA = 0x300
export const BYTE_CATEGORIA = 9

// cuerpo: medias palabras; null vale cualquiera
const todos = (b, firma, desde = 0, hasta = CODIGO) => {
  const out = []
  for (let o = desde; o + firma.length * 2 <= hasta; o += 2) if (firma.every((x, k) => (typeof x === 'function' ? x(u16(b, o + k * 2)) : u16(b, o + k * 2) === x))) out.push(o)
  return out
}
const uno = (lista) => (lista.length === 1 ? lista[0] : null)
// destino de un salto condicional («b<c> etiqueta») y de uno sin condición («b etiqueta»)
const destinoCond = (b, o) => o + 4 + ((u16(b, o) << 24) >> 24) * 2
const destino = (b, o) => o + 4 + ((u16(b, o) << 21) >> 21) * 2
const salta = (cond) => (h) => (h & 0xff00) === cond
const BEQ = 0xd000
const BNE = 0xd100
const BHI = 0xd800
const BLS = 0xd900
const esB = (h) => (h & 0xf800) === 0xe000
const ldrPila = (h) => (h & 0xf800) === 0x9800
const literal = (b, o) => u32(b, ((o + 4) & ~3) + (u16(b, o) & 0xff) * 4)

// --- La marca en combate: al elegir ataque, se ve si es físico, especial o de estado ---
// pret, battle_controller_player.c, MoveSelectionDisplayMoveType. En Esmeralda, RojoFuego y VerdeHoja escribe «TIPO/» y el
// nombre del tipo de una vez: se cambia «TIPO» por «FÍS.», «ESP.» o «EST.». En Rubí y Zafiro «TIPO/» es un rótulo fijo y aquí
// solo se escribe el tipo: se le añade detrás una letra (F, E o S)
const buscarMarca = (b, tabla) => {
  const tieneTabla = (desde, hasta) => {
    for (let o = (desde + 3) & ~3; o < hasta; o += 4) if (u32(b, o) === tabla) return true
    return false
  }
  // justo antes se lee el movimiento elegido: «adds r4, r4, rX; ldrh rY, [r4]»
  const leeMovimiento = (o) => todos(b, [(h) => (h & 0xfe3f) === 0x1824, (h) => (h & 0xfff8) === 0x8820], o - 0x30, o).length === 1
  const rotulo = todos(b, [0x1c30, (h) => (h & 0xff00) === 0x2100, (h) => (h & 0xf800) === 0xf000, (h) => (h & 0xf800) === 0xf800, 0xbc70, 0xbc01, 0x4700]).filter((o) => leeMovimiento(o) && tieneTabla(o, o + 0x80))
  if (rotulo.length === 1) {
    const o = rotulo[0]
    const alto = ((u16(b, o + 4) & 0x7ff) << 21) >> 9
    return { modo: 'rotulo', o, funcion: o + 8 + alto + ((u16(b, o + 6) & 0x7ff) << 1) }
  }
  const sufijo = todos(b, [(h) => (h & 0xff00) === 0x4c00, (h) => (h & 0xff00) === 0x4900, (h) => (h & 0xff00) === 0x2000, 0x9000]).filter((o) => o % 4 === 0 && (u16(b, o - 4) & 0xf800) === 0xf000 && leeMovimiento(o) && tieneTabla(o, o + 0x80))
  return sufijo.length === 1 ? { modo: 'sufijo', o: sufijo[0] } : null
}

// --- El rótulo en los datos del Pokémon: «POTENC.» pasa a «POT.FÍS», «POT.ESP» o «POT.EST» según el movimiento ---
// pret, pokemon_summary_screen.c. En Esmeralda (PrintMovePowerAndAccuracy) y en Rubí y Zafiro el rótulo es texto y se
// vuelve a escribir cada vez que se pinta la potencia. En Rojo Fuego y Verde Hoja (PokeSum_PrintRightPaneText) el rótulo es
// parte del fondo: ahí se escribe «FÍS», «ESP» o «EST» a la derecha del número
const buscarRotulo = (b, tabla) => {
  const bl = (o) => o + 4 + ((((u16(b, o) & 0x7ff) << 21) >> 9) + ((u16(b, o + 2) & 0x7ff) << 1))
  const esBL = [(h) => (h & 0xf800) === 0xf000, (h) => (h & 0xf800) === 0xf800]
  const ldr = (h) => (h & 0xff00) === 0x4a00
  // «ldr r2, =movimientos; lsls r1, rX, #1; adds r0, r1, rX; lsls r0, #2; adds r2, r0, r2; ldrb r0, [r2, #1]»
  const sitios = (lsls, adds) => todos(b, [ldr, lsls, adds, 0x0080, 0x1882, 0x7850]).filter((o) => o % 4 === 0 && literal(b, o) === tabla)
  const esmeralda = uno(sitios(0x0069, 0x1948))
  if (esmeralda !== null) {
    const o = esmeralda
    const numero = todos(b, [0x2235, 0x2301, ...esBL], o, o + 0x60)[0]
    if ((u16(b, o - 12) & 0xff00) !== 0x2000 || !todos(b, esBL, o - 4, o).length || numero === undefined) return null
    return { modo: 'ventana', o, ventana: u16(b, o - 12) & 0xff, borrar: bl(o - 4), escribir: bl(numero + 4) }
  }
  const rubi = uno(sitios(0x0061, 0x1908))
  if (rubi === null) {
    // «movs r1, #2; movs r2, #57; movs r3, #1; bl» (la potencia) y lo que prepara la precisión, que es lo que se desvía
    const potencia = uno(todos(b, [0x2102, 0x2239, 0x2301, ...esBL, 0x683b, 0x1918, 0x7800, 0x9600, 0x9501]))
    if (potencia === null) return null
    const o = potencia + 10
    const ldrR4 = (h) => (h & 0xff00) === 0x4c00
    const ventana = todos(b, [ldrR4], o - 0x30, o).pop()
    // «ldr r4, =movimientos del resumen; adds r2, r2, r4; adds r2, r2, r1; ldrh r1, [r2]; subs r1, #1»
    const lista = todos(b, [ldrR4, 0x1912, 0x1852, 0x8811, 0x3901], o, o + 0x60)[0]
    if (ventana === undefined || lista === undefined) return null
    return { modo: 'lado', o, ventana: literal(b, ventana), movimientos: literal(b, lista), escribir: bl(potencia + 6) }
  }
  // donde se pinta por primera vez: «ldr r0, =rótulo; movs r1, #13; movs r2, #1; movs r3, #15; bl»
  const primero = uno(
    todos(b, [(h) => (h & 0xff00) === 0x4800, 0x210d, 0x2201, 0x230f, ...esBL]).filter((o) => {
      const t = literal(b, o) - ROM
      return t > 0 && b[t] === 0xca && b[t + 1] === 0xc9 // «PO»
    })
  )
  return primero === null ? null : { modo: 'casillas', o: rubi, escribir: bl(primero + 8) }
}

/** Los sitios del parche, o null si esta ROM no es como las esperadas. `tablaMovs`: el movimiento 1 (buscarTablaMovs) */
export const buscarDivision = (b, tablaMovs) => {
  if (tablaMovs === null || tablaMovs === undefined) return null
  const tabla = ROM + tablaMovs - 12
  // byte libre de verdad: si no, la ROM ya lo usa para otra cosa (o ya tiene la división puesta)
  for (let i = 0; i <= 354; i++) if (b[tabla - ROM + i * 12 + BYTE_CATEGORIA]) return null

  // --- Sebo: «if (habilidad == 0x2F && (tipo == fuego || tipo == hielo)) atEsp /= 2». Es lo más reconocible de la función
  const sebo = uno(todos(b, [ldrPila, (h) => (h & 0xffc7) === 0x7800, 0x282f, salta(BNE), (h) => (h & 0xffc0) === 0x4640, (h) => (h & 0xf8ff) === 0x280a, salta(BEQ), (h) => (h & 0xf8ff) === 0x280f, salta(BNE), 0x4643, 0x085b, 0x4698]))
  if (sebo === null) return null
  const finSebo = destinoCond(b, sebo + 6)
  // el registro alto donde va el tipo (sl en Esmeralda, sb en RojoFuego y Rubí)
  const altoTipo = (u16(b, sebo + 8) >> 3) & 15
  const movTipo = (h) => (h & 0xffc0) === 0x4640 && ((h >> 3) & 15) === altoTipo
  // en qué registro va el Ataque (r7 en Esmeralda y RojoFuego, r6 en Rubí): lo multiplica Entusiasmo justo después
  const entAtaque = todos(b, [(h) => (h & 0xf8ff) === 0x2837, salta(BNE), 0x2096, (h) => (h & 0xffc7) === 0x4340], sebo, sebo + 0x60)[0]
  if (entAtaque === undefined) return null
  const regAtaque = (u16(b, entAtaque + 6) >> 3) & 7

  // --- El objeto que sube un tipo, antes de Sebo
  const objeto = uno(todos(b, [movTipo, (h) => (h & 0xf8ff) === 0x2808, (h) => salta(BHI)(h) || salta(BLS)(h)], sebo - 0x200, sebo))
  if (objeto === null) return null
  let fisico
  let especial
  if (salta(BLS)(u16(b, objeto + 4))) {
    fisico = destinoCond(b, objeto + 4)
    especial = objeto + 6
  } else {
    if (!esB(u16(b, objeto + 6))) return null
    especial = destinoCond(b, objeto + 4)
    fisico = destino(b, objeto + 6)
  }

  // --- La rama física («if (IS_TYPE_PHYSICAL(type))») y, donde acaba, la especial
  const rama = uno(todos(b, [movTipo, (h) => (h & 0xf8ff) === 0x2808, BLS, esB], sebo, sebo + 0x400))
  if (rama === null || rama % 4) return null
  const finFisica = destino(b, rama + 6)
  const [a, c, d, e, f, g, h] = [0, 2, 4, 6, 8, 10, 12].map((k) => u16(b, finFisica + k))
  if (!movTipo(a) || (c & 0xf8ff) !== 0x2809 || !salta(BNE)(d) || (e & 0xf8ff) !== 0x2000 || !movTipo(f) || (g & 0xf8ff) !== 0x2809 || !salta(BHI)(h)) return null
  if (!esB(u16(b, finFisica + 14))) return null
  const ramaEspecial = destinoCond(b, finFisica + 12)
  const fin = destino(b, finFisica + 14)
  // el tiempo y Absorbe Fuego: empiezan preguntando si Aclimatación o Bucle Aire anulan el tiempo
  const tiempo = todos(b, [0x2000, 0x9000, 0x200e, 0x2100, 0x220d, 0x2300], ramaEspecial, ramaEspecial + 0x200)[0]
  if (tiempo === undefined) return null

  // --- Dónde guarda la función el número del movimiento (en la pila): el que usa para mirar el objetivo
  const pilas = todos(b, [ldrPila, (h) => (h & 0xffc0) === 0x0040], ramaEspecial, ramaEspecial + 0x200).filter((o) => (u16(b, o + 2) >> 3 & 7) === ((u16(b, o) >> 8) & 7))
  const pila = pilas.map((o) => u16(b, o) & 0xff)
  if (!pila.length || pila.some((x) => x !== pila[0])) return null

  // --- Entusiasmo en la tirada de precisión
  // (en esa función el tipo puede ir en otro registro alto que en la del daño)
  const precision = uno(todos(b, [0x2837, salta(BNE), (h) => (h & 0xffc0) === 0x4640, (h) => (h & 0xf8ff) === 0x2808, salta(BHI), 0x00a0, 0x1900]))
  if (precision === null || destinoCond(b, precision + 2) !== destinoCond(b, precision + 8)) return null
  // en qué registro lleva el movimiento: con él calculó antes el tipo («tipo = gBattleMoves[move].type»)
  const altoPrec = (u16(b, precision + 4) >> 3) & 15
  let regMov = null
  for (let o = precision - 2; o > precision - 0x300 && regMov === null; o -= 2) {
    const x = u16(b, o)
    if ((x & 0xffc7) !== 0x0040) continue
    const r = (x >> 3) & 7
    if (u16(b, o + 2) === (0x1800 | (r << 6)) && u16(b, o + 4) === 0x0080 && u16(b, o + 6) === 0x1840 && u16(b, o + 8) === 0x7880 && u16(b, o + 10) === (0x4680 | (altoPrec - 8))) regMov = r
  }
  if (regMov === null || regMov < 2) return null

  // --- Contraataque y Manto Espejo
  const dano = uno(todos(b, [0x2e08, salta(BHI), 0x4661, 0x6808, 0x2180, 0x0349]))
  if (dano === null || dano % 4) return null
  const danoEspecial = destinoCond(b, dano + 2)
  if (!todos(b, [0x2e08, salta(BLS)], dano + 8, dano + 0x100).length) return null
  const dolor = todos(b, [(h) => (h & 0xff00) === 0x4800, 0x8800, 0x28dc], dano, dano + 0x40)[0]
  if (dolor === undefined) return null
  const movimientoActual = literal(b, dolor)

  return { tabla, marca: buscarMarca(b, tabla), rotulo: buscarRotulo(b, tabla), regAtaque, sinDano: e, sebo, finSebo, objeto, fisico, especial, rama, finFisica, ramaEspecial, fin, tiempo, pila: pila[0], precision, regMov, dano, danoEspecial, movimientoActual }
}

// Un ensamblador mínimo de Thumb: lo justo para la rutina
const ensamblar = (base) => {
  const codigo = []
  const literales = []
  const etiquetas = {}
  const saltos = []
  const llamadas = []
  const op = (h) => codigo.push(h & 0xffff)
  const cargar = (r, valor) => (literales.push({ k: codigo.length, r, valor: valor >>> 0 }), op(0x4800 | (r << 8)))
  return {
    op,
    cargar,
    aqui: (e) => (etiquetas[e] = codigo.length),
    salto: (cond, e) => (saltos.push({ k: codigo.length, cond, e }), op(cond)),
    llamar: (e) => (llamadas.push({ k: codigo.length, e }), op(0xf000), op(0xf800)),
    // salto a cualquier sitio de la ROM («ldr r, =destino; bx r»): `r` tiene que ser un registro que allí no se use
    ir: (dir, r) => (cargar(r, ROM + dir + 1), op(0x4700 | (r << 3))),
    entrada: () => base + codigo.length * 2,
    bytes: () => {
      if ((base + codigo.length * 2) % 4) op(0x46c0)
      const pozo = codigo.length
      for (const [n, l] of literales.entries()) {
        const pc = (base + l.k * 2 + 4) & ~3
        const d = (base + (pozo + n * 2) * 2 - pc) / 4
        if (d < 0 || d > 255) throw new Error('literal fuera de alcance')
        codigo[l.k] |= d
      }
      for (const l of literales) codigo.push(l.valor & 0xffff, l.valor >>> 16)
      for (const s of saltos) {
        const d = etiquetas[s.e] - (s.k + 2)
        if (d < -128 || d > 127) throw new Error('salto fuera de alcance')
        codigo[s.k] = s.cond | (d & (s.cond === 0xe000 ? 0x7ff : 0xff))
      }
      for (const l of llamadas) {
        const d = etiquetas[l.e] - (l.k + 2)
        codigo[l.k] |= (d >> 11) & 0x7ff
        codigo[l.k + 1] |= d & 0x7ff
      }
      return Uint8Array.from(codigo.flatMap((x) => [x & 0xff, x >> 8]))
    }
  }
}

/** La rutina (para escribirla en `donde`) y lo que cambia en cada sitio: { rutina, parches: [[dirección, bytes]] } */
export const prepararDivision = (b, s, donde, idioma = 'español') => {
  const a = ensamblar(donde)
  const entradas = {}
  const ingles = idioma !== 'español' // (IDIOMAS de constantes.js)
  // letras en la tabla de caracteres de la 3.ª gen
  const LETRA = { A: 0xbb, C: 0xbd, E: 0xbf, F: 0xc0, H: 0xc2, O: 0xc9, P: 0xca, S: 0xcd, T: 0xce, Y: 0xd3, Í: 0x5a, '.': 0xad }
  // los rótulos de los datos van delante del código, como datos: 8 bytes cada uno, acabados en 0xFF
  const textosRotulo = (s.rotulo?.modo === 'lado' ? (ingles ? ['PHY', 'SPE', 'STA'] : ['FÍS', 'ESP', 'EST']) : ingles ? ['PHYS.', 'SPEC.', 'STAT.'] : ['POT.FÍS', 'POT.ESP', 'POT.EST']).map((texto) => {
    const dir = a.entrada()
    const c = [...texto].map((ch) => LETRA[ch])
    while (c.length < 8) c.push(0xff)
    for (let i = 0; i < 8; i += 2) a.op(c[i] | (c[i + 1] << 8))
    return ROM + dir
  })
  // copia tal cual las instrucciones que el desvío va a pisar (ni saltos ni cargas relativas al pc)
  const copiar = (desde, hasta) => {
    for (let o = desde; o < hasta; o += 2) {
      const h = u16(b, o)
      if ((h & 0xf000) === 0xd000 || (h & 0xf000) === 0xe000 || (h & 0xf800) === 0x4800 || (h & 0xf000) === 0xf000) throw new Error('no se puede mover esa instrucción')
      a.op(h)
    }
  }
  // con el movimiento en r0: deja «cmp categoría, #0» (igual = físico). Usa r0 y r1
  const categoria = () => {
    a.op(0x0041) // lsls r1, r0, #1
    a.op(0x1809) // adds r1, r1, r0
    a.op(0x0089) // lsls r1, r1, #2
    a.cargar(0, s.tabla)
    a.op(0x1809) // adds r1, r1, r0
    a.op(0x7a49) // ldrb r1, [r1, #9]
    a.op(0x2900) // cmp r1, #0
  }
  const movDeLaPila = () => a.op(0x9800 | s.pila) // ldr r0, [sp, #…]
  const finDesvio = (o) => (o % 4 ? 10 : 8)

  // objeto que sube un tipo
  entradas.objeto = a.entrada()
  movDeLaPila()
  categoria()
  a.salto(BNE, 'objetoEspecial')
  a.ir(s.fisico, 1)
  a.aqui('objetoEspecial')
  const trasObjeto = s.objeto + finDesvio(s.objeto)
  copiar(s.especial, trasObjeto)
  a.ir(Math.max(s.especial, trasObjeto), 1)

  // rama física o especial
  entradas.rama = a.entrada()
  a.op(u16(b, s.rama) & ~7) // mov r0, tipo
  a.op(0x2809) // cmp r0, #9
  a.salto(BEQ, 'sinDano')
  movDeLaPila()
  categoria()
  a.salto(BNE, 'ramaEspecial')
  a.ir(s.rama + 8, 1)
  a.aqui('ramaEspecial')
  a.ir(s.ramaEspecial, 1)
  a.aqui('sinDano')
  a.op(s.sinDano) // movs rDaño, #0
  a.ir(s.fin, 1)

  // Sebo
  entradas.sebo = a.entrada()
  copiar(s.sebo, s.sebo + 4)
  a.op(0x282f) // cmp r0, #0x2F
  a.salto(BNE, 'seboFin')
  a.op(u16(b, s.sebo + 8) & ~7) // mov r0, tipo
  a.op(0x280a)
  a.salto(BEQ, 'seboParte')
  a.op(0x280f)
  a.salto(BNE, 'seboFin')
  a.aqui('seboParte')
  a.op(0x0840 | (s.regAtaque << 3) | s.regAtaque) // lsrs rAtaque, rAtaque, #1
  a.op(0x4643) // mov r3, r8
  a.op(0x085b)
  a.op(0x4698)
  a.aqui('seboFin')
  a.ir(s.finSebo, 0)

  // Entusiasmo
  entradas.precision = a.entrada()
  a.op(s.regMov << 3) // movs r0, rMov
  categoria()
  const sinEntusiasmo = destinoCond(b, s.precision + 8)
  a.salto(BNE, 'precisionNo')
  a.op(0x00a0) // lsls r0, r4, #2
  a.op(0x1900) // adds r0, r0, r4
  a.ir(s.precision + 14, 1) // tras el «adds» que acaba de hacer la rutina
  a.aqui('precisionNo')
  a.ir(sinEntusiasmo, 1)

  // Contraataque y Manto Espejo: el «tipo» (r6) que mira dos veces pasa a ser 0 o 10 según la categoría
  entradas.dano = a.entrada()
  a.cargar(0, s.movimientoActual)
  a.op(0x8800) // ldrh r0, [r0]
  categoria()
  a.salto(BNE, 'danoEspecial')
  a.op(0x2600) // movs r6, #0
  a.op(0x4661) // mov r1, ip
  a.op(0x6808) // ldr r0, [r1]
  a.ir(s.dano + 8, 1)
  a.aqui('danoEspecial')
  a.op(0x260a) // movs r6, #10
  a.ir(s.danoEspecial, 1)

  // La marca en combate. Los nombres van en la tabla de caracteres de la 3.ª gen
  const m = s.marca
  if (m) {
    const rotulos = ingles ? ['PHY.', 'SPE.', 'STA.'] : ['FÍS.', 'ESP.', 'EST.']
    const sufijos = ingles ? ['P', 'S', 'T'] : ['F', 'E', 'S']
    entradas.marca = a.entrada()
    if (m.modo === 'sufijo') a.op(0x4602) // mov r2, r0: el final del nombre del tipo
    a.op(0x8820) // ldrh r0, [r4]: el movimiento elegido
    a.op(0x0041)
    a.op(0x1809)
    a.op(0x0089)
    a.cargar(0, s.tabla)
    a.op(0x1809) // r1 = sus datos
    a.op(0x7848) // ldrb r0, [r1, #1]: la potencia
    a.op(0x2800)
    a.salto(BEQ, 'estado')
    a.op(0x7a48) // ldrb r0, [r1, #9]
    a.op(0x2800)
    a.salto(BNE, 'especial')
    const escribir = (k) => {
      if (m.modo === 'rotulo') [...rotulos[k]].forEach((ch, i) => (a.op(0x2000 | LETRA[ch]), a.op(0x7030 | (i << 6)))) // strb r0, [r6, #i]
      else a.op(0x2100 | LETRA[sufijos[k]]) // movs r1, #letra
      a.salto(0xe000, 'escrito')
    }
    escribir(0)
    a.aqui('especial')
    escribir(1)
    a.aqui('estado')
    escribir(2)
    a.aqui('escrito')
    if (m.modo === 'rotulo') {
      copiar(m.o, m.o + 4) // r0 = el texto, r1 = su ventana
      a.cargar(3, ROM + m.funcion + 1)
      a.llamar('porR3') // deja en lr la vuelta, con el bit de Thumb
      a.op(0xbc70) // pop {r4-r6}
      a.op(0xbc01) // pop {r0}
      a.op(0x4700) // bx r0
      a.aqui('porR3')
      a.op(0x4718) // bx r3
    } else {
      a.op(0x2000) // espacio, letra y fin
      a.op(0x7010)
      a.op(0x7051)
      a.op(0x20ff)
      a.op(0x7090)
      // lo que pisa el desvío
      a.cargar(4, literal(b, m.o))
      a.cargar(1, literal(b, m.o + 2))
      copiar(m.o + 4, m.o + 8)
      a.ir(m.o + 8, 3)
    }
  }

  // El rótulo de los datos del Pokémon
  const r = s.rotulo
  if (r && r.modo !== 'lado') {
    const enVentana = r.modo === 'ventana'
    const mov = enVentana ? 5 : 4 // registro con el movimiento
    const salto = enVentana ? 4 : 5 // registro libre para llamar a las funciones del juego
    entradas.rotulo = a.entrada()
    if (enVentana) {
      // borrar «POTENC.» (ventana, sin color, x 0, y 0, 53 × 16): las letras van sobre fondo transparente
      a.op(0x2035)
      a.op(0x9000) // str r0, [sp]: ancho
      a.op(0x2010)
      a.op(0x9001) // str r0, [sp, #4]: alto
      a.op(0x2000 | r.ventana)
      a.op(0x2100)
      a.op(0x2200)
      a.op(0x2300)
      a.cargar(salto, ROM + r.borrar + 1)
      a.llamar('porReg')
    }
    a.op(mov << 3) // movs r0, rMov
    a.op(0x0041)
    a.op(0x1809)
    a.op(0x0089)
    a.cargar(0, s.tabla)
    a.op(0x1809)
    a.op(0x7848) // potencia
    a.op(0x2800)
    a.salto(BEQ, 'rotuloEstado')
    a.op(0x7a48) // categoría
    a.op(0x2800)
    a.salto(BNE, 'rotuloEspecial')
    const texto = (k) => {
      a.cargar(enVentana ? 1 : 0, textosRotulo[k])
      a.salto(0xe000, 'rotuloEscrito')
    }
    texto(0)
    a.aqui('rotuloEspecial')
    texto(1)
    a.aqui('rotuloEstado')
    texto(2)
    a.aqui('rotuloEscrito')
    if (enVentana) {
      // PrintTextOnWindow(ventana, texto, 0, 1, 0, color 1)
      a.op(0x2000)
      a.op(0x9000)
      a.op(0x2001)
      a.op(0x9001)
      a.op(0x2000 | r.ventana)
      a.op(0x2200)
      a.op(0x2301)
    } else {
      a.op(0x210d)
      a.op(0x2201)
      a.op(0x230f)
    }
    a.cargar(salto, ROM + r.escribir + 1)
    a.llamar('porReg')
    // lo que pisa el desvío
    a.cargar(2, s.tabla)
    copiar(r.o + 2, r.o + 8)
    a.ir(r.o + 8, 3)
    a.aqui('porReg')
    a.op(0x4700 | (salto << 3))
  }

  if (r && r.modo === 'lado') {
    entradas.rotulo = a.entrada()
    // el movimiento bajo el cursor: r7 = dónde está el puntero al resumen, r8 = dónde está el cursor
    a.op(0x6838) // ldr r0, [r7]
    a.op(0x4641) // mov r1, r8
    a.op(0x7809) // ldrb r1, [r1]
    a.op(0x0049) // lsls r1, r1, #1
    a.op(0x1840) // adds r0, r0, r1
    a.cargar(1, r.movimientos)
    a.op(0x1840)
    a.op(0x8800) // ldrh r0, [r0]
    a.op(0x0041)
    a.op(0x1809)
    a.op(0x0089)
    a.cargar(0, s.tabla)
    a.op(0x1809)
    a.op(0x7848) // potencia
    a.op(0x2800)
    a.salto(BEQ, 'ladoEstado')
    a.op(0x7a48) // categoría
    a.op(0x2800)
    a.salto(BNE, 'ladoEspecial')
    const texto = (k) => {
      a.cargar(1, textosRotulo[k])
      a.salto(0xe000, 'ladoEscrito')
    }
    texto(0)
    a.aqui('ladoEspecial')
    texto(1)
    a.aqui('ladoEstado')
    texto(2)
    a.aqui('ladoEscrito')
    // AddTextPrinterParameterized3(ventana, fuente 2, x 80, y 1, colores (r6), velocidad (r5), texto)
    a.op(0x9102) // str r1, [sp, #8]
    a.op(0x9600) // str r6, [sp]
    a.op(0x9501) // str r5, [sp, #4]
    a.cargar(0, ROM + r.escribir + 1)
    a.op(0x4684) // mov ip, r0
    a.op(0x6838)
    a.cargar(1, r.ventana)
    a.op(0x1840)
    a.op(0x7800) // ldrb r0, [r0]
    a.op(0x2102)
    a.op(0x2250)
    a.op(0x2301)
    a.llamar('porIP')
    // lo que pisa el desvío
    copiar(r.o, r.o + 10)
    a.ir(r.o + 10, 1)
    a.aqui('porIP')
    a.op(0x4760) // bx ip
  }

  const rutina = a.bytes()

  // El desvío que se escribe en cada sitio: «ldr r, =dir; bx r» (8 bytes; 10 si no está alineado a 4)
  const desvio = (o, dir, r = 0) => {
    const valor = (ROM + dir + 1) >>> 0
    const h = o % 4 ? [0x4801 | (r << 8), 0x4700 | (r << 3), 0x46c0] : [0x4800 | (r << 8), 0x4700 | (r << 3)]
    h.push(valor & 0xffff, valor >>> 16)
    return Uint8Array.from(h.flatMap((x) => [x & 0xff, x >> 8]))
  }
  const parches = [
    [s.objeto, desvio(s.objeto, entradas.objeto)],
    [s.rama, desvio(s.rama, entradas.rama)],
    // donde acababa la rama física se va derecho al tiempo; la especial ya no pasa por aquí
    [s.finFisica, desvio(s.finFisica, s.tiempo)],
    [s.sebo, desvio(s.sebo, entradas.sebo)],
    [s.precision + 4, desvio(s.precision + 4, entradas.precision, 1)],
    [s.dano, desvio(s.dano, entradas.dano)]
  ]
  if (m) parches.push([m.o, desvio(m.o, entradas.marca, m.modo === 'sufijo' ? 1 : 0)])
  if (r) parches.push([r.o, desvio(r.o, entradas.rotulo)])
  return { rutina, parches }
}

/** Escribe la categoría de cada movimiento, la rutina en `donde` (TAM_RUTINA bytes libres) y los desvíos. Devuelve si ha podido */
export const aplicarDivision = (b, sitios, movimientos, donde, idioma) => {
  if (!sitios || !movimientos || donde === null || b.subarray(donde, donde + TAM_RUTINA).some((x) => x !== 0xff)) return false
  const { rutina, parches } = prepararDivision(b, sitios, donde, idioma)
  if (rutina.length > TAM_RUTINA) return false
  const clases = new Map(Object.values(movimientos).map((m) => [+m.id, m.clase]))
  for (let id = 1; id <= 354; id++) {
    const o = sitios.tabla - ROM + id * 12
    // los de estado no hacen daño: se quedan con la de su tipo, como el resto de lo que no se sepa
    const clase = clases.get(id)
    b[o + BYTE_CATEGORIA] = clase === 'special' ? 1 : clase === 'physical' ? 0 : b[o + 2] > 9 ? 1 : 0
  }
  b.set(rutina, donde)
  for (const [o, bytes] of parches) b.set(bytes, o)
  return true
}
