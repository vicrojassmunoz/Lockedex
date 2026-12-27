<script>
  // Randomizer de Lockedex para las ROM de la 3.ª gen y de Diamante, Perla y Platino (aleatorizarDS.js): eliges tu ROM, ves qué ha encontrado, eliges qué
  // cambiar y crea una ROM nueva al lado de la tuya (la original no se toca), con su registro. Los ajustes
  // y el registro se quedan en la run: las rutas, los iniciales y los jefes los usan.
  import { onMount, getContext } from 'svelte'
  import { analizarRom, leerEntrenadores } from './rom.js'
  import { aleatorizar, haySorteo, crearRomMejoras, mejorasDisponibles, soloMejoras, hayDificultad, sinAleatorizar, mejorasPosibles, registroEnTexto, completarAjustes, arreglarRom, necesitaArreglo as faltaArreglo } from './aleatorizar.js'
  import { nivelSpoilers } from '../spoilers.js'
  let verIniciales = !nivelSpoilers()
  import { semillaNueva } from './azar.js'
  import { leerRandom, guardarRandom, borrarRandom, emparejarJefes, leerMejoras, guardarMejoras, borrarMejoras } from './registro.js'
  import { esRomDS, analizarDS, aleatorizarDS, crearRomMejorasDS, mejorasDisponiblesDS, mejorasPosiblesDS, entrenadoresOriginalesDS, usarZonasDeLaApp, registroEnTextoDS } from './aleatorizarDS.js'
  import { soloHGSS } from './hgssDS.js'
  import { zonaDeLaLista } from '../lugares.js'
  import { leerPartida, cargarLiga, cargarRutas } from '../partida.js'
  import { leerSavGuardado, vincularSav } from '../equipo.js'
  import Games from '$lib/data/games.json'
  import { leerReglas, guardarReglas } from '../reglas.js'
  import { cargar } from '../datos.js'
  import { t, idioma, traducirNombre } from '../idioma.js'

  export let id = ''

  const { close } = getContext('simple-modal')
  const es = idioma() === 'es'
  const lx = typeof window !== 'undefined' ? window.lockedex : null

  let partida = null
  let previo = null // registro de una ROM ya aleatorizada para esta run
  let rom = null // { ruta, nombre, datos }
  let analisis = null
  let estado = 'inicio' // inicio | analizando | listo | creando | hecho
  let error = ''
  let resultado = null
  let nombres = {}

  const copia = (o) => JSON.parse(JSON.stringify(o))
  let ajustes = { ...completarAjustes(), semilla: semillaNueva() }
  let nombreArchivo = '' // vacío: «<tu ROM> (Lockedex SEMILLA)»
  // Dos bloques que acaban en la misma ROM. Sin aleatorizar, los ajustes de «Aleatorizar» se guardan pero no cuentan
  // abierta para aleatorizar (run recién creada); fuera se llama «aleatorizar», que aquí ya es el motor
  let paraAzar = false
  export { paraAzar as aleatorizar }
  let bloque = 'mejoras'
  let conAzar = false

  const ajustesDe = (registro) => {
    const prev = copia(registro.ajustes)
    // una ROM de antes de la 1.33.3 eligió los movimientos sin estas dos opciones: así «Usar su semilla» la repite
    if (prev.movimientos && prev.movimientos.danino === undefined) prev.movimientos = { ...prev.movimientos, danino: 0, sinMalos: false }
    return completarAjustes(prev)
  }
  // Tras «Solo mejoras» los ajustes de la ventana ya no son los de la ROM aleatoria: se reponen los suyos y se les
  // suman las mejoras (y las capturas) que haya puestas, que no mueven nada de lo sorteado
  const usarSemilla = () => {
    if ((!conAzar || soloMejoras(ajustes)) && previo.ajustes) {
      const suyos = ajustesDe(previo)
      // como abajo: una ROM sin ese dato se hizo antes de la 1.46.8
      suyos.iniciales = { ...suyos.iniciales, rivalFuerte: previo.ajustes?.iniciales?.rivalFuerte === true, trianguloRepartido: previo.ajustes?.iniciales?.trianguloRepartido === true }
      const mejoras = Object.fromEntries(Object.entries(suyos.mejoras).map(([k, v]) => [k, typeof v === 'number' ? Math.max(v, ajustes.mejoras[k] || 0) : v || ajustes.mejoras[k]]))
      const capturas = ajustes.capturas.modo !== 'mantener' ? { ...ajustes.capturas } : suyos.capturas
      // la dificultad puesta ahora se suma también (no mueve nada de lo sorteado)
      const d = ajustes.entrenadores
      const dificultad = { subirNivel: d.subirNivel, evolucionados: d.evolucionados, evoNivel: d.evoNivel, mejorMoveset: d.mejorMoveset, mejorMovsTodos: d.mejorMovsTodos, mejorMovsSoloNivel: d.mejorMovsSoloNivel, extraJefes: d.extraJefes, extraResto: d.extraResto, objetos: d.objetos, objetosClase: d.objetosClase }
      const hay = hayDificultad(ajustes)
      ajustes = { ...suyos, semilla: previo.semilla, mejoras, capturas, ...(hay ? { entrenadores: { ...suyos.entrenadores, ...dificultad }, salvajes: { ...suyos.salvajes, subirNivel: ajustes.salvajes.subirNivel } } : {}) }
    } else ajustes = { ...ajustes, semilla: previo.semilla, iniciales: { ...ajustes.iniciales, rivalFuerte: previo.ajustes?.iniciales?.rivalFuerte === true, trianguloRepartido: previo.ajustes?.iniciales?.trianguloRepartido === true } }
    conAzar = true
  }

  const otraSemilla = () => (ajustes = { ...ajustes, semilla: semillaNueva(), iniciales: { ...ajustes.iniciales, trianguloRepartido: true } })

  onMount(async () => {
    partida = leerPartida(id)
    previo = leerRandom(id)
    if (previo?.ajustes) ajustes = { ...ajustesDe(previo), semilla: semillaNueva() }
    // una run que es Randomlocke viene a aleatorizar; las demás, de entrada, solo a mejorar su ROM
    if (paraAzar || previo || leerReglas(id).randomlocke) (conAzar = true), (bloque = 'aleatorizar')
    try {
      const esp = await cargar('especies.json')
      nombres = Object.fromEntries(Object.entries(esp || {}).map(([k, v]) => [k, es ? v.es : v.en]))
    } catch {}
  })
  const nombre = (alias) => nombres[alias] || traducirNombre(String(alias || '').replace(/^./, (c) => c.toUpperCase()))

  const elegirRom = async () => {
    error = ''
    if (!lx?.elegirRom) return (error = t('Esto solo funciona en la aplicación de escritorio.', 'This only works in the desktop app.'))
    const r = await lx.elegirRom()
    if (!r) return
    if (r.error === 'grande') return (error = t('Ese archivo es demasiado grande para ser una ROM de GBA o de DS.', 'That file is too big to be a GBA or DS ROM.'))
    rom = r
    estado = 'analizando'
    await new Promise((ok) => setTimeout(ok, 30))
    try {
      if (esRomDS(r.datos)) {
        const [g4, pt] = await Promise.all([cargar('gen4.json'), cargar('random-pt.json')])
        const an = analizarDS(r.datos, { mapasDP: g4?.mapasDP, lugares: g4?.lugares, mapasHG: g4?.mapasHG, lugaresHG: g4?.lugaresHG, pt })
        // con la forma del análisis de GBA que usa la pantalla (lo que no hay en DS, sin poner: esas secciones no salen)
        analisis = { ...an, juego: { ...an.juego, compatible: true }, base: true, evoluciones: true, aprendizaje: true, compatMT: an.mt ? true : null, libre: { inicio: 0, fin: 0 }, objetosOcultos: an.ocultos ? { length: an.ocultos.n } : null, regalos: an.regalos }
      } else analisis = analizarRom(r.datos)
    } catch (e) {
      analisis = { juego: null, problemas: [String(e?.message || e)] }
    }
    estado = 'listo'
  }

  // DS: lo que aún no aleatoriza (tutores y objetos del PC) va al motor como «mantener»; las mejoras que la ROM no admita las apaga
  // `mejorasPosiblesDS`. Los ajustes de la ventana no se tocan (al elegir después otra ROM siguen como estaban), pero
  // lo guardado en la run dice lo que de verdad cambió (y «Usar su semilla» dará la misma ROM cuando se puedan
  // cambiar)
  const soloDS = (aj, hgss = esHGSS) =>
    hgss
      ? soloHGSS(aj)
      : {
          ...aj,
          tutores: { ...aj.tutores, modo: 'mantener' },
          objetosSuelo: { ...aj.objetosSuelo, pc: false }
        }
  $: esDS = analisis?.formato === 'nds'
  $: esPt = analisis?.juego?.familia === 'pt'
  $: esHGSS = analisis?.juego?.familia === 'hgss'
  // El juego del que habla la ventana: el de la ROM elegida o, sin ROM, el de la run
  // (con una ROM o una run de otro juego, sin inventar: «DS» o nada)
  $: titulo = analisis
    ? esPt ? t('Platino', 'Platinum') : esHGSS ? t('HeartGold y SoulSilver', 'HeartGold and SoulSilver') : esDS ? (analisis.juego?.familia === 'dp' ? t('Diamante y Perla', 'Diamond and Pearl') : 'DS') : t('3.ª gen', 'Gen 3')
    : juegoRun === 'pt' ? t('Platino', 'Platinum') : ['hg', 'ss'].includes(juegoRun) ? t('HeartGold y SoulSilver', 'HeartGold and SoulSilver') : ['d', 'p'].includes(juegoRun) ? t('Diamante y Perla', 'Diamond and Pearl') : ['ruby', 'saph', 'em', 'fr', 'lg'].includes(juegoRun) ? t('3.ª gen', 'Gen 3') : ''

  $: juegoRun = partida?.juego
  $: coincide = !!(analisis?.juego?.clave && juegoRun && analisis.juego.clave === juegoRun)
  $: criticos = analisis && analisis.base !== null && analisis.evoluciones !== null && analisis.aprendizaje !== null
  $: sePuede = esDS ? !!analisis?.juego?.compatible : analisis?.juego?.compatible && criticos && (analisis.salvajes || analisis.entrenadores || analisis.iniciales)
  // Solo mejoras de comodidad: la ROM no está aleatorizada y la run no se marca
  // lo que de verdad se va a crear
  $: efectivos = conAzar ? ajustes : sinAleatorizar(ajustes)
  // lo que de verdad llega al motor (en DS, sin lo que aún no cambia)
  $: motor = esDS ? soloDS(efectivos, esHGSS) : efectivos
  $: sinAzar = soloMejoras(motor)
  // sin nada que sortear y sin ninguna mejora que esta ROM admita, no habría nada que cambiar
  $: nada = !!analisis && sinSorteo(motor) && !soloMejoras(esDS ? mejorasPosiblesDS(motor, analisis) : mejorasPosibles(efectivos, analisis))
  // (con una mejora puesta a propósito, «solo mejoras» quiere decir que lo demás está quieto)
  const sinSorteo = (aj) => soloMejoras({ ...aj, mejoras: { mtInfinitas: true } })
  $: hayMejoras = analisis ? (esDS ? mejorasDisponiblesDS(analisis) : mejorasDisponibles(analisis)) : {}
  // (reactivo: en DS los objetos de inicio van a la mochila)
  $: NOMBRE_MEJORA = {
    mtInfinitas: ['MT infinitas', 'infinite TMs'],
    olvidarMO: ['olvidar MO', 'forgettable HMs'],
    pcObjetos: esDS ? ['Repelentes y Veloz Balls en la mochila', 'Repels and Quick Balls in the bag'] : ['Repelentes y Ultra Balls en el PC', 'Repels and Ultra Balls in the PC'],
    pcCaramelos: esDS ? ['Caramelos Raros en la mochila', 'Rare Candies in the bag'] : ['Caramelos Raros en el PC', 'Rare Candies in the PC'],
    recordador: ['recordador de movimientos gratis', 'free move reminder'],
    textoInstantaneo: ['texto instantáneo', 'instant text'],
    mochila999: ['999 por hueco en la mochila', '999 per bag slot'],
    variocolores: ['más variocolores', 'more shinies'],
    movimientos: ['movimientos actualizados', 'updated moves'],
    fisicoEspecial: ['físico/especial por movimiento', 'physical/special per move'],
    dificultad: ['dificultad', 'difficulty'],
    capturas: ['capturas más fáciles', 'easier catching']
  }
  const nombresMejoras = (claves) => claves.map((k) => t(...NOMBRE_MEJORA[k])).join(', ')
  $: cambiaDatos = ['tipos', 'habilidades', 'movimientos'].some((k) => motor[k].modo !== 'mantener')

  const ENCONTRADO = [
    ['salvajes', 'Pokémon salvajes', 'Wild Pokémon', (a) => (a.salvajes ? `${a.salvajes.cabeceras.length} ${t('zonas', 'areas')}` : null)],
    ['estaticos', 'Regalos y Pokémon fijos', 'Gift and static Pokémon', (a) => (a.estaticos ? `${a.estaticos.length}` : null)],
    ['iniciales', 'Iniciales', 'Starters', (a) => (a.iniciales ? '✓' : null)],
    ['entrenadores', 'Entrenadores', 'Trainers', (a) => (a.entrenadores ? `${a.entrenadores.n}` : null)],
    ['base', 'Tipos y habilidades', 'Types and abilities', (a) => (a.base !== null ? '✓' : null)],
    ['aprendizaje', 'Movimientos por nivel', 'Level-up moves', (a) => (a.aprendizaje !== null ? '✓' : null)],
    ['evoluciones', 'Evoluciones', 'Evolutions', (a) => (a.evoluciones !== null ? '✓' : null)],
    ['mt', 'MT y MO', 'TMs and HMs', (a) => (a.mt ? '✓' : null)],
    ['compatMT', 'Quién aprende cada MT', 'TM compatibility', (a) => (a.compatMT !== null ? '✓' : null)],
    ['tutores', 'Tutores', 'Move tutors', (a) => (a.tutores ? `${a.tutores.n}` : a.juego?.familia === 'rs' ? 'na' : null)],
    ['objetosSuelo', 'Objetos del suelo', 'Field items', (a) => (a.objetosSuelo ? `${a.objetosSuelo.length}` : null)],
    ['objetosOcultos', 'Objetos ocultos', 'Hidden items', (a) => (a.objetosOcultos ? `${a.objetosOcultos.length}` : null)],
    ['regalos', 'Regalos de personajes', 'NPC gifts', (a) => (a.regalos ? `${a.regalos.length}` : null)],
    ['objetoPC', 'Poción del PC', 'PC Potion', (a) => (a.objetoPC ? '✓' : null)],
    ['tiendas', 'Tiendas', 'Shops', (a) => (a.tiendas ? `${a.tiendas.length}` : null)],
    ['libre', 'Espacio libre', 'Free space', (a) => (a.libre ? `${Math.round((a.libre.fin - a.libre.inicio) / 1024)} KB` : null)]
  ]
  const ENCONTRADO_DS = [
    ['salvajes', 'Pokémon salvajes', 'Wild Pokémon', (a) => (a.salvajes ? `${a.salvajes.conZona} ${t('zonas', 'areas')}` : null)],
    ['iniciales', 'Iniciales', 'Starters', (a) => (a.iniciales ? '✓' : null)],
    ['estaticos', 'Regalos y Pokémon fijos', 'Gift and static Pokémon', (a) => (a.estaticos ? `${a.estaticos.length}` : null)],
    ['entrenadores', 'Entrenadores', 'Trainers', (a) => (a.entrenadores ? `${a.entrenadores.n}` : null)],
    ['evoluciones', 'Evoluciones', 'Evolutions', () => '✓'],
    ['tipos', 'Tipos y habilidades', 'Types and abilities', () => '✓'],
    ['aprendizaje', 'Movimientos por nivel', 'Level-up moves', () => '✓'],
    ['mt', 'MT y MO', 'TMs and HMs', (a) => (a.mt ? '✓' : null)],
    ['objetosSuelo', 'Objetos del suelo', 'Field items', (a) => (a.objetosSuelo ? `${a.objetosSuelo.length}` : null)],
    ['objetosOcultos', 'Objetos ocultos', 'Hidden items', (a) => (a.objetosOcultos ? `${a.objetosOcultos.length}` : null)],
    ['regalos', 'Objetos que dan los personajes', 'NPC item gifts', (a) => (a.regalos ? `${a.regalos.length}` : null)],
    ['capturas', 'Ratio de captura', 'Catch rate', () => '✓']
  ]
  $: listaEncontrado = esPt || esHGSS ? [...ENCONTRADO_DS, ['tiendas', 'Tiendas', 'Shops', (a) => (a.tiendas ? '✓' : null)]] : esDS ? ENCONTRADO_DS : ENCONTRADO
  const marca = (v) => (v === 'na' ? '–' : v ? '✓' : '✗')
  const detalle = (v) => (v === 'na' ? t('no tiene', 'none') : v && v !== '✓' ? v : '')

  const datosMotor = async () => {
    const [g3, esp, movs] = await Promise.all([fetch('/lx/gen3.json').then((r) => r.json()), cargar('especies.json'), cargar('movimientos.json')])
    return {
      especies: g3.especies,
      caracteres: g3.caracteres,
      legendarios: new Set(Object.entries(esp || {}).filter(([, e]) => e.l).map(([k]) => k)),
      movimientos: Object.fromEntries(Object.values(movs || {}).map((m) => [m.id, m]))
    }
  }

  const crear = async () => {
    error = ''
    if (!sePuede || nada) return
    estado = 'creando'
    await new Promise((ok) => setTimeout(ok, 30))
    try {
      if (esDS) return await crearDS()
      if (soloMejoras(efectivos)) return await crearMejoras()
      const datos = await datosMotor()
      const { rom: nueva, registro } = aleatorizar(rom.datos, analisis, mejorasPosibles(efectivos, analisis), datos)
      // Qué entrenador de la ROM es cada jefe de Lockedex, para cada inicial (el rival cambia con él)
      if (analisis.entrenadores && coincide) registro.jefes = await mapaJefes(rom.datos, analisis, datos, registro)
      // En el registro de texto, cada mapa con el nombre de su zona
      const zonas = await fetch('/lx/zonas-sav.json').then((r) => r.json()).catch(() => ({}))
      const mapas = zonas[{ ruby: 'rz', saph: 'rz', em: 'esmeralda', fr: 'rfvh', lg: 'rfvh' }[analisis.juego.clave]] || {}
      const nombreMapa = (m) => (mapas[m] ? `${traducirNombre(mapas[m])} (${m})` : m)
      const nombreMov = (id) => (es ? datos.movimientos[id]?.es : datos.movimientos[id]?.en) || `#${id}`
      const w = await lx.guardarRomAleatoria({ rutaOriginal: rom.ruta, datos: nueva, sufijo: efectivos.semilla, nombre: nombreArchivo.trim(), registroTexto: registroEnTexto(registro, nombre, nombreMapa, nombreMov) })
      if (!w?.ok) throw new Error(t('No se pudo guardar la ROM nueva: ', 'Could not save the new ROM: ') + (w?.detalle || w?.motivo || ''))
      registro.rom = { original: rom.nombre, nombre: w.nombre, ruta: w.ruta, registro: w.registro }
      if (coincide) {
        guardarRandom(id, registro)
        // La run pasa a ser Randomlocke con lo que se ha aleatorizado (con datos cambiados, el riesgo usa los del registro)
        const reglas = leerReglas(id)
        guardarReglas(id, {
          ...reglas,
          randomlocke: true,
          entrenadoresAleatorios: efectivos.entrenadores.modo !== 'mantener' || efectivos.iniciales.modo !== 'mantener',
          datosAleatorios: cambiaDatos,
          // el nivel máximo, la barra de EXP y el riesgo usan el nivel subido
          nivelesJefes: +efectivos.entrenadores.subirNivel ? String(efectivos.entrenadores.subirNivel) : ''
        })
      }
      if (coincide) relevarMejoras(w.nombre)
      if (coincide) reglaVariocolor(registro.mejoras)
      resultado = { ...w, registro, guardadoEnRun: coincide }
      recordarUltimos()
      previo = coincide ? registro : previo
      estado = 'hecho'
    } catch (e) {
      console.error('[randomizer]', e)
      error = String(e?.message || e)
      estado = 'listo'
    }
  }

  // La run pasa a una ROM aleatoria: la partida que se suelta es la de la ROM anterior, aleatoria o solo con
  // mejoras, y el apunte de las mejoras sueltas ya no vale
  const relevarMejoras = (romNueva) => {
    soltarSavViejo(previo?.rom?.nombre || leerMejoras(id)?.rom?.nombre, romNueva)
    borrarMejoras(id)
  }

  // Con «Más variocolores», la cláusula variocolor (siempre capturable) se cambia por «Variocolor intercambiable»
  const reglaVariocolor = (hechas) => {
    if (hechas?.variocolores > 0) guardarReglas(id, { ...leerReglas(id), variocolor: false, variocolorCambio: true })
  }

  // Solo mejoras de comodidad: la ROM original con esos cambios y nada más. No se guarda registro de ROM
  // aleatoria ni se tocan las reglas; la run solo apunta qué ROM es. Si la run ya tiene una ROM aleatoria, no se
  // toca nada de ella
  const crearMejoras = async () => {
    const datos = await datosMotor()
    const { rom: nueva, hechas, avisos, registro } = crearRomMejoras(rom.datos, analisis, efectivos, datos)
    if (!Object.keys(hechas).length) throw new Error(avisos.join(' ') || t('Esta ROM no admite las mejoras elegidas.', 'This ROM does not support the chosen improvements.'))
    const w = await lx.guardarRomAleatoria({ rutaOriginal: rom.ruta, datos: nueva, sufijo: hechas.dificultad && !Object.keys(hechas).some((k) => k !== 'dificultad') ? t('dificultad', 'difficulty') : t('mejoras', 'improved'), nombre: nombreArchivo.trim() })
    if (!w?.ok) throw new Error(t('No se pudo guardar la ROM nueva: ', 'Could not save the new ROM: ') + (w?.detalle || w?.motivo || ''))
    const apuntar = coincide && !previo
    const teniaDificultad = !!leerMejoras(id)?.dificultad
    savDesvinculado = ''
    savAnterior = null
    if (apuntar) {
      soltarSavViejo(leerMejoras(id)?.rom?.nombre || rom.nombre, w.nombre)
      // con dificultad, los equipos de los jefes de la ROM (con sus niveles, evoluciones y Pokémon de más): el riesgo los
      // lee de aquí. Es solo esto, no un registro de ROM aleatoria: la run no se marca como aleatorizada
      let dificultad = null
      if (hechas.dificultad && registro && analisis.entrenadores) {
        const jefes = await mapaJefes(rom.datos, analisis, datos, registro)
        const usados = new Set(Object.values(jefes).flatMap((j) => Object.values(j)).flat())
        dificultad = { jefes, entrenadores: Object.fromEntries([...usados].map((k) => [k, { equipo: registro.entrenadores?.[k]?.equipo || [] }])) }
      }
      // la semilla y los ajustes, para rehacer la ROM igual (los Pokémon de más y los objetos salen de la semilla)
      if (dificultad) dificultad.ajustes = { semilla: efectivos.semilla, entrenadores: efectivos.entrenadores, salvajes: { subirNivel: efectivos.salvajes.subirNivel } }
      guardarMejoras(id, { fecha: Date.now(), mejoras: hechas, ...(dificultad ? { dificultad } : {}), rom: { original: rom.nombre, nombre: w.nombre, ruta: w.ruta } })
      reglaVariocolor(hechas)
      // el nivel máximo, la barra de EXP y el riesgo usan el nivel subido
      // (sin dificultad en esta ROM, el nivel de una anterior ya no vale)
      if (hechas.dificultad || teniaDificultad) guardarReglas(id, { ...leerReglas(id), nivelesJefes: hechas.dificultad && +efectivos.entrenadores.subirNivel ? String(efectivos.entrenadores.subirNivel) : '' })
    }
    resultado = { ...w, registro: { avisos }, guardadoEnRun: apuntar, soloMejoras: true, hechas: Object.keys(hechas) }
    recordarUltimos()
    estado = 'hecho'
  }

  // DS: el motor de aleatorizarDS.js; lo demás (guardar la ROM, el registro en la run, las reglas), como en GBA
  const crearDS = async () => {
    const [g4, esp, movs, objs4, habs, rutas] = await Promise.all([
      cargar('gen4.json'),
      cargar('especies.json'),
      cargar('movimientos.json'),
      cargar('objetos-gen4.json'),
      cargar('habilidades.json'),
      cargarRutas(Games[juegoRun]?.lid).catch(() => [])
    ])
    const zonasApp = (Array.isArray(rutas) ? rutas : []).filter((r) => r.type === 'route').map((r) => r.name)
    usarZonasDeLaApp(zonaDeLaLista)
    const datos = {
      especies: g4.especies,
      caracteres: g4.caracteres, // para el mensaje de la mochila inicial (mochilaDS.js)
      legendarios: new Set(Object.entries(esp || {}).filter(([, e]) => e.l).map(([k]) => k)),
      objetosGen4: objs4,
      // por número, con el nombre como los del GBA («speed-boost»), que es como los lee el riesgo
      habilidades: Object.values(habs || {}).reduce((l, h) => ((h.id <= 123 ? (l[h.id] = String(h.en).toLowerCase().replace(/[^a-z0-9]+/g, '-')) : 0), l), []),
      movimientos: Object.fromEntries(Object.values(movs || {}).map((m) => [m.id, m])),
      zonasApp: coincide ? zonasApp : []
    }
    // Qué entrenador de la ROM es cada jefe de Lockedex, para cada inicial (el rival cambia con él)
    const jefesDS = async () => {
      const originales = entrenadoresOriginalesDS(rom.datos, analisis, datos)
      const grupos = Object.fromEntries((Array.isArray(rutas) ? rutas : []).filter((r) => r.type === 'gym').map((r) => [String(r.value), r.group]))
      const opciones = { familia: analisis.juego.familia, grupos, generoJugador: leerSavGuardado(id)?.entrenador?.genero || null }
      const out = {}
      for (const ini of ['grass', 'fire', 'water']) out[ini] = emparejarJefes(await cargarLiga(juegoRun, ini).catch(() => ({})), originales, opciones)
      return out
    }
    const motorDS = soloDS(efectivos)
    // Sin aleatorizar (mejoras, capturas y dificultad): la ROM no es aleatoria y la run no se marca (como `crearMejoras` de GBA)
    if (soloMejoras(motorDS)) {
      const { rom: nueva, hechas, avisos, registro } = crearRomMejorasDS(rom.datos, analisis, motorDS, datos)
      if (!Object.keys(hechas).length) throw new Error(avisos.join(' ') || t('Esta ROM no admite las mejoras elegidas.', 'This ROM does not support the chosen improvements.'))
      const w = await lx.guardarRomAleatoria({ rutaOriginal: rom.ruta, datos: nueva, sufijo: hechas.dificultad && !Object.keys(hechas).some((k) => k !== 'dificultad') ? t('dificultad', 'difficulty') : t('mejoras', 'improved'), nombre: nombreArchivo.trim() })
      if (!w?.ok) throw new Error(t('No se pudo guardar la ROM nueva: ', 'Could not save the new ROM: ') + (w?.detalle || w?.motivo || ''))
      const apuntar = coincide && !previo
      const teniaDificultad = !!leerMejoras(id)?.dificultad
      savDesvinculado = ''
      savAnterior = null
      if (apuntar) {
        soltarSavViejo(leerMejoras(id)?.rom?.nombre || rom.nombre, w.nombre)
        // con dificultad, los equipos de los jefes de la ROM (niveles, evoluciones, Pokémon de más, movimientos): el riesgo los
        // lee de aquí. No es un registro de ROM aleatoria
        let dificultad = null
        if (hechas.dificultad && registro) {
          const jefes = await jefesDS()
          const usados = new Set(Object.values(jefes).flatMap((j) => Object.values(j)).flat())
          dificultad = { jefes, entrenadores: Object.fromEntries([...usados].map((k) => [k, { equipo: registro.entrenadores?.[k]?.equipo || [] }])) }
          // la semilla y los ajustes, para rehacer la ROM igual
          dificultad.ajustes = { semilla: efectivos.semilla, entrenadores: efectivos.entrenadores, salvajes: { subirNivel: efectivos.salvajes.subirNivel } }
        }
        guardarMejoras(id, { fecha: Date.now(), mejoras: hechas, ...(dificultad ? { dificultad } : {}), rom: { original: rom.nombre, nombre: w.nombre, ruta: w.ruta } })
        reglaVariocolor(hechas)
        // el nivel máximo, la barra de EXP y el riesgo usan el nivel subido (sin dificultad en esta ROM, el de una anterior ya no vale)
        if (hechas.dificultad || teniaDificultad) guardarReglas(id, { ...leerReglas(id), nivelesJefes: hechas.dificultad && +efectivos.entrenadores.subirNivel ? String(efectivos.entrenadores.subirNivel) : '' })
      }
      resultado = { ...w, registro: { avisos }, guardadoEnRun: apuntar, soloMejoras: true, hechas: Object.keys(hechas) }
      recordarUltimos()
      estado = 'hecho'
      return
    }
    const { rom: nueva, registro } = aleatorizarDS(rom.datos, analisis, mejorasPosiblesDS(motorDS, analisis), datos)
    if (coincide) registro.jefes = await jefesDS()
    const porId = Object.fromEntries(Object.values(movs || {}).map((m) => [m.id, m]))
    const nombreMov = (i) => (es ? porId[i]?.es : porId[i]?.en) || `#${i}`
    const objs = (await cargar('objetos.json')) || {}
    const texto = registroEnTextoDS(registro, nombre, (z) => traducirNombre(z), nombreMov, (c) => (es ? objs[c]?.es : objs[c]?.en) || c)
    const w = await lx.guardarRomAleatoria({ rutaOriginal: rom.ruta, datos: nueva, sufijo: efectivos.semilla, nombre: nombreArchivo.trim(), registroTexto: texto })
    if (!w?.ok) throw new Error(t('No se pudo guardar la ROM nueva: ', 'Could not save the new ROM: ') + (w?.detalle || w?.motivo || ''))
    registro.rom = { original: rom.nombre, nombre: w.nombre, ruta: w.ruta, registro: w.registro }
    if (coincide) {
      guardarRandom(id, registro)
      const reglas = leerReglas(id)
      guardarReglas(id, {
        ...reglas,
        randomlocke: true,
        entrenadoresAleatorios: efectivos.entrenadores.modo !== 'mantener' || efectivos.iniciales.modo !== 'mantener',
        datosAleatorios: cambiaDatos,
        nivelesJefes: +efectivos.entrenadores.subirNivel ? String(efectivos.entrenadores.subirNivel) : ''
      })
    }
    if (coincide) relevarMejoras(w.nombre)
    if (coincide) reglaVariocolor(registro.mejoras)
    resultado = { ...w, registro, guardadoEnRun: coincide }
    recordarUltimos()
    previo = coincide ? registro : previo
    estado = 'hecho'
  }

  // Qué entrenador de la ROM es cada jefe, para cada inicial (el rival cambia con él). Con la ROM original:
  // los equipos antes de aleatorizar son los que se comparan con los de Lockedex
  const mapaJefes = async (datosRom, an, datos, registro) => {
    const alias = (i) => datos.especies[i]?.p
    const originales = leerEntrenadores(datosRom, an.entrenadores.tabla, an.entrenadores.n).map((e) => ({
      equipo: (e.miembros || []).map((m) => ({ especie: alias(m.esp), nivel: m.nivel })),
      clase: e.clase,
      mujer: e.o !== undefined ? (datosRom[e.o + 2] & 0x80) !== 0 : undefined
    }))
    const rutas = await cargarRutas(Games[juegoRun]?.lid).catch(() => [])
    const grupos = Object.fromEntries((Array.isArray(rutas) ? rutas : []).filter((r) => r.type === 'gym').map((r) => [String(r.value), r.group]))
    const opciones = {
      nombresRom: (registro.entrenadores || []).map((e) => e?.nombre || ''),
      familia: an.juego.familia,
      grupos,
      generoJugador: leerSavGuardado(id)?.entrenador?.genero || null
    }
    const out = {}
    for (const ini of ['grass', 'fire', 'water']) out[ini] = emparejarJefes(await cargarLiga(juegoRun, ini).catch(() => ({})), originales, opciones)
    return out
  }
  // Para una ROM ya hecha: volver a emparejar los jefes con la ROM original (si el equipo de algún jefe no era
  // el que te tocó)
  let reemparejando = ''
  const reemparejar = async () => {
    reemparejando = t('Elige tu ROM original (la de antes de aleatorizar)…', 'Pick your original ROM (before randomizing)…')
    try {
      const r = await lx.elegirRom()
      if (!r || r.error) return (reemparejando = '')
      const datosRom = r.datos instanceof Uint8Array ? r.datos : new Uint8Array(r.datos)
      const an = analizarRom(datosRom)
      const noEs = t('Esa ROM no es la original de esta run (tiene que ser la de antes de aleatorizar).', 'That ROM is not the original one for this run (it must be the one before randomizing).')
      if (!an.entrenadores || !an.base || an.juego?.clave !== previo.juego?.clave) return (reemparejando = noEs)
      const datos = await datosMotor()
      const jefes = await mapaJefes(datosRom, an, datos, previo)
      if (Object.keys(jefes.grass || {}).length < Object.keys(previo.jefes?.grass || {}).length / 2) return (reemparejando = noEs)
      previo = { ...previo, jefes }
      guardarRandom(id, previo)
      reemparejando = t(`Hecho: ${Object.keys(jefes.grass || {}).length} jefes emparejados.`, `Done: ${Object.keys(jefes.grass || {}).length} bosses matched.`)
    } catch (e) {
      reemparejando = String(e?.message || e)
    }
  }

  // ROM hecha con una versión anterior: se arregla la propia ROM aleatoria, en su sitio (el .sav sigue valiendo),
  // con una copia de seguridad. Antes de la 1.33.1, con habilidades aleatorias, algunos Pokémon se quedaban sin
  // habilidad al evolucionar («(?)»); antes de la 1.35.2, en RojoFuego y VerdeHoja, sin la Pokédex Nacional no
  // evolucionaban a nada de después de Mew
  $: falta = faltaArreglo(previo)
  $: necesitaArreglo = !!previo && (falta.habilidades || falta.evoNacional || falta.menus || falta.tiendas)
  let arreglando = ''
  const arreglar = async () => {
    if (!lx?.arreglarRom) return (arreglando = t('Esto solo funciona en la aplicación de escritorio.', 'This only works in the desktop app.'))
    arreglando = t('Elige tu ROM aleatoria (la que juegas)…', 'Pick your random ROM (the one you play)…')
    try {
      const r = await lx.elegirRom()
      if (!r || r.error) return (arreglando = '')
      const datosRom = r.datos instanceof Uint8Array ? r.datos : new Uint8Array(r.datos)
      const an = analizarRom(datosRom)
      const noEs = t('Esa ROM no es la aleatoria de esta run (tiene que ser la que hizo Lockedex y con la que juegas).', 'That ROM is not this run’s random ROM (it must be the one Lockedex made and you play).')
      const x = arreglarRom(datosRom, an, previo, await datosMotor())
      if (x.indistinguible) return (arreglando = t('No puedo asegurar que no sea tu ROM original, así que no la he tocado.', 'I cannot tell it apart from your original ROM, so it was left untouched.'))
      if (!x.coincide) return (arreglando = noEs)
      const hechos = []
      if (x.habilidades) hechos.push(t(`${x.habilidades} especies sin habilidad`, `${x.habilidades} species without an ability`))
      if (x.menus) hechos.push(t('el Saco de Bayas y la tienda ya no se cuelgan', 'the Berry Pouch and the shop no longer freeze'))
      if (x.tiendas) hechos.push(t(`${x.tiendas} tiendas sin MT mezcladas`, `${x.tiendas} shops no longer mix TMs with items`))
      if (x.evoNacional) hechos.push(t('ya evolucionan sin la Pokédex Nacional', 'they now evolve without the National Dex'))
      if (hechos.length) {
        const w = await lx.arreglarRom({ ruta: r.ruta, datos: x.rom })
        if (!w?.ok)
          return (arreglando =
            w?.motivo === 'abierta'
              ? t('No se puede escribir la ROM: ciérrala en el emulador y vuelve a probar.', 'The ROM cannot be written: close it in the emulator and try again.')
              : t('No se ha podido guardar la ROM.', 'The ROM could not be saved.') + (w?.detalle ? ` (${w.detalle})` : ''))
        arreglando = t(
          `Hecho: ${hechos.join(' y ')}. Vuelve a abrir la ROM en el emulador; tu partida sigue valiendo. Copia de la de antes: ${w.copia}`,
          `Done: ${hechos.join(' and ')}. Reopen the ROM in the emulator; your save still works. Backup: ${w.copia}`
        )
      } else if (x.sinEvoNacional)
        return (arreglando = t('No encuentro en tu ROM dónde el juego impide evolucionar sin la Pokédex Nacional, así que no la he tocado.', 'I cannot find where the game blocks evolving without the National Dex in your ROM, so it was left untouched.'))
      else arreglando = t('Tu ROM ya estaba bien.', 'Your ROM was already fine.')
      previo = { ...previo, ...(x.tiendas ? { tiendas: x.listas } : {}), ...(x.menus ? { estaticos: previo.estaticos.filter((y) => !(y.antes === 'seadra' && y.nivel === 8 && y.tipo === 'regalo')) } : {}), ...(falta.habilidades ? { habilidadesDobladas: true } : {}), ...(falta.evoNacional && !x.sinEvoNacional ? { evoNacional: true } : {}) }
      guardarRandom(id, previo)
    } catch (e) {
      arreglando = String(e?.message || e)
    }
  }

  // «Comprobar mi ROM»: compara la aleatoria con la original y guarda un informe de texto (sin la ROM) en
  // Documentos\Lockedex, para mandarlo cuando algo del juego falla
  let comprobando = ''
  let informeRuta = ''
  const comprobar = async () => {
    informeRuta = ''
    if (!lx?.guardarDiagnostico) return (comprobando = t('Esto solo funciona en la aplicación de escritorio.', 'This only works in the desktop app.'))
    try {
      comprobando = t('1 de 2: elige tu ROM original, la que no está aleatorizada…', '1 of 2: pick your original ROM, the one that is not randomized…')
      const o = await lx.elegirRom()
      if (!o || o.error) return (comprobando = '')
      comprobando = t('2 de 2: ahora tu ROM aleatoria, la que juegas…', '2 of 2: now your random ROM, the one you play…')
      const r = await lx.elegirRom()
      if (!r || r.error) return (comprobando = '')
      comprobando = t('Comparando…', 'Comparing…')
      await new Promise((ok) => setTimeout(ok, 30))
      const { diagnosticarRom } = await import('./diagnostico.js')
      const original = o.datos instanceof Uint8Array ? o.datos : new Uint8Array(o.datos)
      const aleatoria = r.datos instanceof Uint8Array ? r.datos : new Uint8Array(r.datos)
      const texto = `Lockedex ${lx.version || ''}\nOriginal: ${o.nombre}\nAleatoria: ${r.nombre}\n\n` + diagnosticarRom({ original, aleatoria, registro: previo, datos: await datosMotor() })
      const w = await lx.guardarDiagnostico(texto)
      if (!w?.ok) return (comprobando = t('No se ha podido guardar el informe.', 'The report could not be saved.') + (w?.detalle ? ` (${w.detalle})` : ''))
      informeRuta = w.ruta
      const sin = texto.match(/== SIN EXPLICAR \((\d+)\)/)?.[1]
      comprobando = t(`Informe guardado en Documentos\\Lockedex (${sin ?? '?'} cambios sin explicar).`, `Report saved in Documents\\Lockedex (${sin ?? '?'} unexplained changes).`)
    } catch (e) {
      comprobando = String(e?.message || e)
    }
  }

  const quitar = () => {
    if (!confirm(t('¿Quitar de esta run los datos de la ROM aleatoria? (La ROM sigue en tu carpeta.)', 'Remove the random ROM data from this run? (The ROM stays in your folder.)'))) return
    borrarRandom(id)
    previo = null
  }
  const PCT = [0, 10, 20, 30, 50]

  // --- Presentación: menú de secciones a la izquierda (como el menú de opciones del juego) y sus filas ---
  import Opcion from './Opcion.svelte'
  let seccion = 'salvajes'
  const SI_NO = [
    [true, t('Sí', 'Yes')],
    [false, t('No', 'No')]
  ]
  const PCTS = PCT.map((p) => [p, p ? `+${p} %` : t('No', 'No')])
  const PORC = (lista) => lista.map((p) => [p, `${p} %`])
  const IGUAL = t('Igual', 'Same')
  const juntar = (...xs) => {
    const s = xs.filter(Boolean).join(', ')
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
  }
  // en DS, el menú resume lo que de verdad va a cambiar
  $: a = esDS ? soloDS(ajustes, esHGSS) : ajustes
  $: secciones = analisis
    ? [
        {
          id: 'salvajes',
          nombre: t('Salvajes', 'Wild'),
          hay: !!analisis.salvajes,
          cambia: a.salvajes.modo !== 'mantener' || a.salvajes.objeto || (!!analisis.estaticos && a.estaticos.modo !== 'mantener'),
          resumen:
            ({ mantener: IGUAL, unoAuno: t('1 a 1', '1-to-1'), zona: t('Por zona', 'Per area'), fuerza: t('Por fuerza', 'By strength') })[a.salvajes.modo] +
                        (a.salvajes.objeto ? t(' · con objeto', ' · holding items') : '') +
            (analisis.estaticos && a.estaticos.modo !== 'mantener' ? t(' · regalos', ' · gifts') : '')
        },
        { id: 'iniciales', nombre: t('Iniciales', 'Starters'), hay: !!analisis.iniciales, cambia: a.iniciales.modo !== 'mantener' || a.iniciales.objeto || a.iniciales.objetoRegalos, resumen: ({ mantener: IGUAL, azar: t('Al azar', 'Random'), tresEtapas: t('Al azar, 3 etapas', 'Random, 3 stages') })[a.iniciales.modo] + (a.iniciales.objeto ? t(' · con objeto', ' · with item') : '') },
        {
          id: 'entrenadores',
          nombre: t('Entrenadores', 'Trainers'),
          hay: !!analisis.entrenadores,
          cambia: a.entrenadores.modo !== 'mantener' || a.entrenadores.nombres,
          resumen: ({ mantener: IGUAL, azar: t('Al azar', 'Random'), fuerza: t('Por fuerza', 'By strength') })[a.entrenadores.modo] + (a.entrenadores.modo !== 'mantener' && a.entrenadores.jefes === 'azar' ? t(' · jefes de otro tipo', ' · bosses of another type') : '')
        },
        {
          id: 'especies',
          nombre: t('Especies', 'Species'),
          hay: analisis.base !== null,
          cambia: a.tipos.modo !== 'mantener' || a.habilidades.modo !== 'mantener' || a.evoluciones.imposibles,
          resumen: juntar(a.tipos.modo !== 'mantener' && t('tipos', 'types'), a.habilidades.modo !== 'mantener' && t('habilidades', 'abilities'), a.evoluciones.imposibles && t('evoluciones', 'evolutions')) || IGUAL
        },
        { id: 'movimientos', nombre: t('Movimientos', 'Moves'), hay: analisis.aprendizaje !== null, cambia: a.movimientos.modo !== 'mantener', resumen: a.movimientos.modo === 'azar' ? t('Al azar', 'Random') + (+a.movimientos.danino ? t(` · ${a.movimientos.danino} % ataques`, ` · ${a.movimientos.danino} % attacks`) : '') : IGUAL },
        {
          id: 'mt',
          nombre: t('MT y tutores', 'TMs and tutors'),
          hay: !!(analisis.mt || analisis.compatMT),
          cambia: a.mt.modo !== 'mantener' || a.tutores.modo !== 'mantener' || a.compat.modo !== 'mantener' || a.compat.mo !== 'original',
          resumen: juntar(a.mt.modo !== 'mantener' && 'MT', a.tutores.modo !== 'mantener' && t('tutores', 'tutors'), (a.compat.modo !== 'mantener' || a.compat.mo !== 'original') && t('quién aprende', 'who learns')) || IGUAL
        },
        {
          id: 'objetos',
          nombre: t('Objetos', 'Items'),
          hay: !!(analisis.objetosSuelo || analisis.objetosOcultos || analisis.regalos || analisis.tiendas),
          cambia: a.objetosSuelo.modo !== 'mantener' || a.tiendas.modo !== 'mantener',
          resumen: juntar(a.objetosSuelo.modo === 'azar' ? t('al azar', 'random') : a.objetosSuelo.modo === 'mezclar' ? t('mezclados', 'shuffled') : '', a.tiendas.modo !== 'mantener' && t('tiendas', 'shops')) || IGUAL
        }
      ]
    : []
  $: actual = secciones.find((x) => x.id === seccion)
  // por qué una mejora está apagada: otro juego o, en RojoFuego y VerdeHoja, una ROM que no es la de siempre
  $: noDisponible = analisis?.juego?.familia === 'frlg' || esDS ? t('No la puedo poner en esta ROM: puede que ya la lleve. Elige tu ROM original.', 'I cannot add it to this ROM: it may already have it. Choose your original ROM.') : t('De momento, solo en RojoFuego y VerdeHoja.', 'FireRed and LeafGreen only for now.')
  $: puestas = [...Object.keys(ajustes.mejoras).filter((k) => ajustes.mejoras[k] && hayMejoras[k]), ...(ajustes.capturas.modo !== 'mantener' ? ['capturas'] : [])]

  // Ajustes rápidos: puntos de partida que luego se pueden retocar
  const RAPIDOS = [
    {
      id: 'suave',
      nombre: t('Suave', 'Gentle'),
      ayuda: t('Cambian los Pokémon (salvajes, iniciales y entrenadores) y se capturan más fácil; lo demás, como siempre.', 'Pokémon change (wild, starters and trainers) and are easier to catch; the rest stays.'),
      aplicar: {
        salvajes: { modo: 'unoAuno', mismaEtapa: true, objeto: false },
        iniciales: { modo: 'tresEtapas', triangulo: 'clasico', objeto: false, objetoRegalos: false },
        entrenadores: { modo: 'azar', jefes: 'original', tema: 'clase', mismaEtapa: true, rivalInicial: true, subirNivel: 0, evolucionados: 0, evoNivel: false, mejorMoveset: 'no', mejorMovsTodos: false, mejorMovsSoloNivel: false, objetos: 'mantener', extraJefes: 0, extraResto: 0 },
        tipos: { modo: 'mantener' },
        habilidades: { modo: 'mantener' },
        movimientos: { modo: 'mantener' },
        mt: { modo: 'mantener' },
        tutores: { modo: 'mantener' },
        compat: { modo: 'mantener', mo: 'original' },
        objetosSuelo: { modo: 'mantener' },
        tiendas: { modo: 'mantener' },
        evoluciones: { imposibles: true },
        capturas: { modo: 'facil', legendarios: false },
        estaticos: { modo: 'azar', legendarios: true }
      }
    },
    {
      id: 'randomlocke',
      nombre: 'Randomlocke',
      ayuda: t('Pokémon, habilidades, movimientos, MT, objetos y tiendas al azar, y los Pokémon con objeto; los líderes con su tipo y un poco más fuertes.', 'Random Pokémon, abilities, moves, TMs, items and shops, and Pokémon holding items; leaders keep their type and are a bit stronger.'),
      aplicar: {
        salvajes: { modo: 'unoAuno', mismaEtapa: true, objeto: true },
        iniciales: { modo: 'tresEtapas', triangulo: 'clasico', objeto: true, objetoRegalos: true },
        entrenadores: { modo: 'azar', jefes: 'original', tema: 'clase', mismaEtapa: true, rivalInicial: true, subirNivel: 10, evolucionados: 0, evoNivel: false, mejorMoveset: 'no', mejorMovsTodos: false, mejorMovsSoloNivel: false, objetos: 'jefes', extraJefes: 0, extraResto: 0 },
        tipos: { modo: 'mantener' },
        habilidades: { modo: 'azar', sinMalas: true, sinSuperguarda: true },
        movimientos: { modo: 'azar', danino: 60, sinMalos: true },
        mt: { modo: 'azar' },
        tutores: { modo: 'azar' },
        compat: { modo: 'tipo', mo: 'original' },
        objetosSuelo: { modo: 'azar', ocultos: true, regalos: true, pc: true },
        tiendas: { modo: 'azar', basicos: true },
        evoluciones: { imposibles: true },
        estaticos: { modo: 'azar', legendarios: true }
      }
    },
    {
      id: 'caos',
      nombre: t('Caos', 'Chaos'),
      ayuda: t('Todo al azar: tipos, habilidades, movimientos, MT, objetos y tiendas; jefes de otro tipo y con un Pokémon de más.', 'Everything random: types, abilities, moves, TMs, items and shops; bosses of another type with an extra Pokémon.'),
      aplicar: {
        salvajes: { modo: 'zona', mismaEtapa: false, objeto: true },
        iniciales: { modo: 'azar', triangulo: 'no', objeto: true, objetoRegalos: true },
        entrenadores: { modo: 'azar', jefes: 'azar', tema: 'azar', mismaEtapa: false, rivalInicial: true, subirNivel: 10, evolucionados: 0, evoNivel: false, mejorMoveset: 'no', mejorMovsTodos: false, mejorMovsSoloNivel: false, objetos: 'importantes', extraJefes: 1, extraResto: 0 },
        tipos: { modo: 'azar' },
        habilidades: { modo: 'azar', sinMalas: true, sinSuperguarda: true },
        movimientos: { modo: 'azar', danino: 50, sinMalos: true },
        mt: { modo: 'azar' },
        tutores: { modo: 'azar' },
        compat: { modo: 'azar', mo: 'original' },
        objetosSuelo: { modo: 'azar', ocultos: true, regalos: true, pc: true },
        tiendas: { modo: 'azar' },
        evoluciones: { imposibles: true },
        estaticos: { modo: 'azar', legendarios: false }
      }
    }
  ]
  let rapido = ''
  let rapidoTexto = ''
  let temporizadorRapido
  const avisar = (id, texto) => {
    rapido = id
    rapidoTexto = texto
    clearTimeout(temporizadorRapido)
    temporizadorRapido = setTimeout(() => (rapido = rapidoTexto = ''), 2500)
  }

  // Ajustes guardados: los que guarda el usuario con un nombre y los de su última ROM (en este ordenador)
  const CLAVE_MIOS = 'lockedex.randomizer.ajustes'
  const CLAVE_ULTIMOS = 'lockedex.randomizer.ultimos'
  const leerLS = (k, def) => {
    try {
      const v = JSON.parse(localStorage.getItem(k) || 'null')
      return v ?? def
    } catch {
      return def
    }
  }
  const escribirLS = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v))
    } catch {}
  }
  let mios = (() => {
    const l = leerLS(CLAVE_MIOS, [])
    return Array.isArray(l) ? l.filter((m) => m?.nombre && m.ajustes) : []
  })()
  let ultimos = leerLS(CLAVE_ULTIMOS, null)
  const sinSemilla = (aj) => {
    const { semilla, ...resto } = copia(aj)
    return resto
  }
  const ponerAjustes = (guardados) => {
    ajustes = completarAjustes({ ...copia(guardados), semilla: ajustes.semilla })
    conAzar = !soloMejoras(ajustes)
  }
  let guardando = false
  let nombreMio = ''
  const guardarMio = () => {
    const nombre = nombreMio.trim().slice(0, 30)
    if (!nombre) return
    mios = [...mios.filter((m) => m.nombre !== nombre), { id: `m${Date.now()}`, nombre, ajustes: sinSemilla(efectivos) }]
    escribirLS(CLAVE_MIOS, mios)
    guardando = false
    nombreMio = ''
    avisar(mios[mios.length - 1].id, t(`Guardados como «${nombre}». La semilla no se guarda: cada ROM sale distinta.`, `Saved as «${nombre}». The seed is not saved: each ROM comes out different.`))
  }
  const aplicarMio = (m) => {
    ponerAjustes(m.ajustes)
    avisar(m.id, t(`Puestos tus ajustes «${m.nombre}».`, `Your «${m.nombre}» settings applied.`))
  }
  const borrarMio = (m) => {
    mios = mios.filter((x) => x.id !== m.id)
    escribirLS(CLAVE_MIOS, mios)
  }
  const aplicarUltimos = () => {
    ponerAjustes(ultimos)
    avisar('ultimos', t('Puestos los ajustes de tu última ROM.', 'Your last ROM settings applied.'))
  }
  const recordarUltimos = () => {
    ultimos = sinSemilla(efectivos)
    escribirLS(CLAVE_ULTIMOS, ultimos)
  }
  // Con una ROM nueva, el emulador guarda en otro archivo (DeSmuME y mGBA lo llaman como la ROM): si la run
  // tenía vinculada la partida de la ROM anterior, se desvincula para que «Vincular .sav» elija la nueva
  let savDesvinculado = ''
  // La partida desvinculada, para ofrecer copiarla con el nombre de la ROM nueva
  let savAnterior = null // { ruta, archivo, carpeta, copia (nombre que ha de llevar), hecha, error }
  let copiando = false
  const base = (ruta) => String(ruta || '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '').toLowerCase()
  const soltarSavViejo = (romAnterior, romNueva) => {
    savDesvinculado = ''
    savAnterior = null
    try {
      const clave = `lockedex.savruta.${id}`
      const ruta = localStorage.getItem(clave)
      if (!ruta || !romAnterior || base(romAnterior) === base(romNueva) || base(ruta) !== base(romAnterior)) return
      vincularSav(id, null)
      savDesvinculado = ruta.split(/[\\/]/).pop()
      const ext = savDesvinculado.match(/\.(sav|dsv)$/i)?.[0]
      if (!ext) return
      const nombreBase = romNueva.replace(/\.(gba|nds)$/i, '')
      savAnterior = { ruta, archivo: savDesvinculado, carpeta: ruta.slice(0, ruta.length - savDesvinculado.length - 1), nombreBase, copia: nombreBase + ext, hecha: false, error: '' }
    } catch {}
  }
  // Solo al pulsar el botón: copia (no mueve ni sobrescribe) la partida anterior con el nombre de la ROM nueva y
  // la vincula a la run
  const copiarSav = async () => {
    if (!savAnterior || savAnterior.hecha || copiando) return
    copiando = true
    let r = null
    try {
      r = await lx.copiarSav({ origen: savAnterior.ruta, nombreBase: savAnterior.nombreBase })
      if (r?.ok) await vincularSav(id, r.ruta)
    } catch (e) {
      r = { ok: false, detalle: String(e?.message || e) }
    }
    copiando = false
    savAnterior = {
      ...savAnterior,
      hecha: !!r?.ok,
      error: r?.ok
        ? ''
        : r?.motivo === 'existe'
        ? t(`Ya hay un archivo «${savAnterior.copia}» en esa carpeta y no lo piso. Si lo creó el emulador al abrir la ROM nueva (partida vacía), ciérralo, cámbiale el nombre o bórralo tú y vuelve a pulsar.`, `There is already a file «${savAnterior.copia}» in that folder and I will not overwrite it. If the emulator created it when you opened the new ROM (empty save), close the emulator, rename or delete it yourself and press again.`)
        : r?.motivo === 'no-existe'
        ? t(`Ya no encuentro «${savAnterior.archivo}».`, `I can no longer find «${savAnterior.archivo}».`)
        : t('No se pudo copiar: ', 'Could not copy: ') + (r?.detalle || r?.motivo || '')
    }
  }

  // la dificultad toda a su valor de siempre
  const quitarDificultad = () => {
    ajustes = { ...ajustes, salvajes: { ...ajustes.salvajes, subirNivel: 0 }, entrenadores: { ...ajustes.entrenadores, subirNivel: 0, evolucionados: 0, evoNivel: false, mejorMoveset: 'no', mejorMovsTodos: false, mejorMovsSoloNivel: false, objetos: 'mantener', extraJefes: 0, extraResto: 0 } }
  }

  // todas las mejoras de golpe (las que la ROM no admite no cuentan) o ninguna
  const todasLasMejoras = (si) => {
    ajustes = { ...ajustes, mejoras: Object.fromEntries(Object.keys(ajustes.mejoras).map((k) => [k, k === 'movimientos' ? (si ? ajustes.mejoras[k] : 0) : typeof ajustes.mejoras[k] === 'number' ? ajustes.mejoras[k] : si])), capturas: { modo: si ? 'maximo' : 'mantener', legendarios: si } }
  }

  const aplicarRapido = (r) => {
    const nuevo = copia(ajustes)
    for (const [k, v] of Object.entries(r.aplicar)) nuevo[k] = { ...nuevo[k], ...v }
    ajustes = nuevo
    conAzar = true
    avisar(r.id, t(`Puesto «${r.nombre}»: retócalo a tu gusto.`, `«${r.nombre}» applied: tweak it as you like.`))
  }
  $: encontrados = analisis ? listaEncontrado.filter(([, , , f]) => f(analisis)).length : 0
</script>

<section class="lx-rnd" data-lx-original>
  <header>
    <h2>{t('PERSONALIZAR PARTIDA', 'CUSTOMIZE RUN')} <small>{titulo}</small></h2>
    <button class="lx-rnd-x" on:click={close} aria-label={t('Cerrar', 'Close')}>✕</button>
  </header>

  {#if previo && estado !== 'hecho'}
    <div class="lx-rnd-previo">
      <b>{t('Esta run ya tiene una ROM aleatoria', 'This run already has a random ROM')}</b>
      <span>{previo.rom?.nombre || '—'} · {t('semilla', 'seed')} {previo.semilla} · {new Date(previo.fecha).toLocaleDateString(es ? 'es-ES' : 'en-GB')}</span>
      <span class="lx-rnd-fila">
        {#if previo.rom?.ruta && lx?.mostrarArchivo}<button on:click={() => lx.mostrarArchivo(previo.rom.ruta)}>{t('Ver en la carpeta', 'Show in folder')}</button>{/if}
        <button
          on:click={usarSemilla}
          title={t('Para rehacer la misma ROM con lo que haya mejorado Lockedex: con la misma ROM original y los mismos ajustes, sale igual hasta donde no ha cambiado nada. Tu partida sigue valiendo: al terminar te ofrezco copiarla con el nombre de la ROM nueva.', 'To redo the same ROM with Lockedex’s improvements: with the same original ROM and settings, it comes out the same wherever nothing changed. Your save still works: when done, I offer to copy it under the new ROM’s name.')}>{t('Usar su semilla', 'Use its seed')}</button>
        {#if previo.formato !== 'nds'}<button on:click={reemparejar} title={t('Si el equipo de algún jefe no era el que te tocó, vuelve a mirarlo con tu ROM original', 'If a boss team was not the one you faced, check again with your original ROM')}>{t('Volver a emparejar los jefes', 'Match bosses again')}</button>
        <button on:click={comprobar} title={t('Compara tu ROM aleatoria con la original y guarda un informe para mandar si algo del juego falla', 'Compares your random ROM with the original and saves a report to send if something in the game breaks')}>{t('Comprobar mi ROM', 'Check my ROM')}</button>{/if}
        <button on:click={quitar}>{t('Quitar de la run', 'Remove from run')}</button>
      </span>
      {#if reemparejando}<small>{reemparejando}</small>{/if}
      {#if necesitaArreglo}
        <p class="lx-rnd-aviso">
          {#if falta.menus}
            ⚠ {t('En tu ROM, el Saco de Bayas se queda en negro y la tienda se cuelga al ver los objetos. Arréglala aquí: tu partida sigue valiendo.', 'In your ROM, the Berry Pouch stays black and the shop freezes when listing items. Fix it here: your save still works.')}
          {/if}
          {#if falta.tiendas}
            ⚠ {t('En tu ROM hay tiendas que venden MT junto a otros objetos, y el juego se corrompe al abrirlas (no guardes después). Arréglala aquí.', 'Some shops in your ROM sell TMs alongside other items, and the game gets corrupted when you open them (do not save after that). Fix it here.')}
          {/if}
          {#if falta.evoNacional}
            ⚠ {t('Tu ROM no deja evolucionar sin la Pokédex Nacional a ningún Pokémon de después de Mew (en una ROM aleatoria, casi todos). Las ROM nuevas ya vienen sin ese límite.', 'Your ROM blocks evolving into anything after Mew without the National Dex (in a random ROM, almost everything). New ROMs no longer have this limit.')}
          {/if}
          {#if falta.habilidades}
            ⚠ {t('En las ROM hechas antes de la 1.33.1, algunos Pokémon se quedan sin habilidad («(?)», «Ninguna en particular») al evolucionar.', 'In ROMs made before 1.33.1, some Pokémon lose their ability («(?)») when they evolve.')}
          {/if}
          <button class="lx-rnd-mini" on:click={arreglar}>{t('Arreglar mi ROM', 'Fix my ROM')}</button>
        </p>
      {/if}
      {#if arreglando}<small>{arreglando}</small>{/if}
      {#if comprobando}
        <small>
          {comprobando}
          {#if informeRuta}<button class="lx-rnd-mini" on:click={() => lx.mostrarArchivo(informeRuta)}>{t('Ver en la carpeta', 'Show in folder')}</button>{/if}
        </small>
      {/if}
    </div>
  {/if}

  {#if estado === 'hecho' && resultado}
    <div class="lx-rnd-hecho">
      <b>✓ {t('¡ROM creada!', 'ROM created!')}</b>
      <p>{resultado.nombre}{resultado.registro?.rom?.registro ? ` + ${resultado.registro.rom.registro}` : ''}</p>
      <p>{t('Está en la misma carpeta que tu ROM. La original no se ha tocado.', 'It is in the same folder as your ROM. The original is untouched.')}</p>
      {#if resultado.soloMejoras}
        <p>{t('Puesto:', 'Added:')} {nombresMejoras(resultado.hechas)}. {t('No se ha aleatorizado nada.', 'Nothing was randomized.')}</p>
      {:else if verIniciales}
        <p>{t('Iniciales:', 'Starters:')} <b>{resultado.registro.iniciales.map(nombre).join(', ')}</b></p>
      {:else}
        <p>{t('Iniciales: ocultos por el modo sin spoilers (los verás en el juego).', 'Starters: hidden by spoiler-free mode (you will see them in the game).')} <button class="lx-rnd-mini" on:click={() => (verIniciales = true)}>{t('Ver', 'Show')}</button></p>
      {/if}
      {#if resultado.registro.mejoras?.pcObjetos || resultado.registro.mejoras?.pcCaramelos || resultado.registro.mejoras?.recordador || resultado.hechas?.includes('recordador') || resultado.hechas?.some((k) => k.startsWith('pc'))}<p>{esDS ? t('Los objetos de inicio solo aparecen en la mochila al empezar una partida nueva.', 'The starting items only appear in your bag when you start a new game.') : t('Lo del PC solo aparece al empezar una partida nueva.', 'The PC items only appear when you start a new game.')}</p>{/if}
      {#if resultado.registro.mejoras?.textoInstantaneo || resultado.hechas?.includes('textoInstantaneo')}<p>{t('Para el texto instantáneo, pon la velocidad del texto en «Rápido» en las opciones del juego.', 'For instant text, set the text speed to “Fast” in the game options.')}</p>{/if}
      {#each resultado.registro.avisos || [] as aviso}<p class="lx-rnd-aviso">⚠ {aviso}</p>{/each}
      {#if savAnterior}
        <div class="lx-rnd-aviso lx-rnd-copiar">
          {#if savAnterior.hecha}
            <p>✓ {t(`He copiado tu partida como «${savAnterior.copia}» y la he vinculado a la run. «${savAnterior.archivo}» sigue como estaba.`, `I copied your save as «${savAnterior.copia}» and linked it to the run. «${savAnterior.archivo}» is untouched.`)}</p>
          {:else}
            <p>⚠ {t(`La run tenía vinculada «${savAnterior.archivo}», la partida de la ROM anterior: la he desvinculado. El emulador busca la partida con el nombre de la ROM, así que la nueva no la verá.`, `The run had «${savAnterior.archivo}» linked, the previous ROM’s save: I unlinked it. The emulator looks for a save named after the ROM, so the new one will not see it.`)}</p>
            <p>{t('Para seguir con tu partida, copia', 'To keep playing your save, copy')} <b>{savAnterior.archivo}</b> {t('con el nombre', 'with the name')} <b>{savAnterior.copia}</b> {t('en la misma carpeta', 'in the same folder')} (<code>{savAnterior.carpeta}</code>). {t('Hazlo antes de abrir la ROM nueva en el emulador. Si vas a empezar de cero, no hace falta.', 'Do it before opening the new ROM in the emulator. If you are starting over, there is no need.')}</p>
            {#if lx?.copiarSav}<button class="lx-rnd-mini" on:click={copiarSav} disabled={copiando}>{t('Copiar mi partida para esta ROM', 'Copy my save for this ROM')}</button>{/if}
            {#if savAnterior.error}<p>{savAnterior.error}</p>{/if}
          {/if}
        </div>
      {:else if savDesvinculado}
        <p class="lx-rnd-aviso">⚠ {t(`La run tenía vinculada ${savDesvinculado}, la partida de la ROM anterior: la he desvinculado. Cuando guardes en el emulador con la ROM nueva, pulsa «Vincular .sav» en la partida y elige su archivo nuevo.`, `The run had ${savDesvinculado} linked, the previous ROM’s save: I unlinked it. Once you save in the emulator with the new ROM, press «Link .sav» in the run and choose its new file.`)}</p>
      {/if}
      {#if resultado.soloMejoras}
        {#if !coincide}
          <p class="lx-rnd-aviso">⚠ {t('La ROM no es del juego de esta run: no se ha guardado nada en la run.', 'The ROM is not this run’s game: nothing was saved in the run.')}</p>
        {:else if previo}
          <p class="lx-rnd-aviso">⚠ {t('Tu run sigue con su ROM aleatoria: no la he tocado. Para tener las mejoras en ella, pulsa «Hacer otra», «Usar su semilla» y vuelve a crearla: repone sus ajustes y les suma estas mejoras.', 'Your run keeps its random ROM: I did not touch it. To add the improvements to it, press «Make another», «Use its seed» and create it again: it restores its settings and adds these improvements.')}</p>
        {:else}
          <p>{t('La run sigue como una partida normal.', 'The run stays a normal one.')}</p>
        {/if}
      {:else if resultado.guardadoEnRun}
        <p>{t('La run ya sabe qué sale en cada zona, cuáles son los iniciales y qué llevan los jefes.', 'The run now knows what appears in each area, the starters and the boss teams.')}{cambiaDatos ? t(' El riesgo, el asistente de combate y la Caja usan los tipos, habilidades y movimientos de la ROM nueva.', ' Risk, the battle assistant and the Box use the types, abilities and moves of the new ROM.') : ''}</p>
      {:else}
        <p class="lx-rnd-aviso">⚠ {t('La ROM no es del juego de esta run: no se ha guardado nada en la run.', 'The ROM is not this run’s game: nothing was saved in the run.')}</p>
      {/if}
      <span class="lx-rnd-fila">
        {#if lx?.mostrarArchivo}<button on:click={() => lx.mostrarArchivo(resultado.ruta)}>{t('Ver en la carpeta', 'Show in folder')}</button>{/if}
        <button on:click={() => { estado = 'listo'; otraSemilla() }}>{t('Hacer otra', 'Make another')}</button>
        <button class="lx-rnd-principal" on:click={close}>{t('Listo', 'Done')}</button>
      </span>
    </div>
  {:else if !sePuede}
    <!-- Paso 1: elegir la ROM original -->
    <div class="lx-rnd-inicio">
      <svg class="lx-rnd-cartucho" viewBox="0 0 40 44" aria-hidden="true" shape-rendering="crispEdges">
        <path d="M4 4h25l7 7v29a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#a0a8b8" stroke="#283850" stroke-width="2" />
        <rect x="9" y="10" width="22" height="17" fill="#c04870" stroke="#283850" stroke-width="2" />
        <path d="M14 15h12M14 19h8" stroke="#fff" stroke-width="2" />
        <path d="M9 36h22" stroke="#283850" stroke-width="2" stroke-dasharray="2 2" />
      </svg>
      <div class="lx-rnd-inicio-texto">
        <b>{t('Elige tu ROM original', 'Choose your original ROM')}</b>
        <p>{t('RojoFuego, VerdeHoja, Rubí, Zafiro o Esmeralda, en cualquier idioma; o, de DS, Diamante y Perla (todo menos la Poción del PC y Dialga y Palkia), Platino (todo menos la Poción del PC y los Pokémon que vagan) y HeartGold y SoulSilver (todo menos la Poción del PC y el objeto de tu inicial). Lockedex crea una ROM nueva al lado; la tuya no se toca.', 'FireRed, LeafGreen, Ruby, Sapphire or Emerald, in any language; or, on DS, Diamond and Pearl (everything except the PC Potion and Dialga and Palkia), Platinum (everything except the PC Potion and roaming Pokémon) and HeartGold and SoulSilver (everything except the PC Potion and your starter’s held item). Lockedex creates a new ROM next to yours; yours is untouched.')}</p>
        <span class="lx-rnd-fila">
          <button class="lx-rnd-principal" on:click={elegirRom} disabled={estado === 'analizando' || estado === 'creando'}>{rom ? t('Elegir otra ROM…', 'Choose another ROM…') : t('Elegir ROM (.gba o .nds)…', 'Choose ROM (.gba or .nds)…')}</button>
          {#if rom}<small>{rom.nombre}</small>{/if}
        </span>
        {#if estado === 'analizando'}<p>{t('Leyendo la ROM…', 'Reading the ROM…')}</p>{/if}
        {#if analisis && !sePuede}
          <p class="lx-rnd-aviso">⚠ {analisis.problemas?.join(' ') || t('No encuentro en esta ROM lo que hace falta para aleatorizarla.', 'This ROM is missing what is needed to randomize it.')} {t('Si es una ROM ya aleatorizada o un hack, usa la original.', 'If it is an already randomized ROM or a hack, use the original.')}</p>
        {/if}
        {#if !previo}
          <p class="lx-rnd-nota">
            {t('¿Algo falla en una ROM aleatoria que ya juegas?', 'Something broken in a random ROM you already play?')}
            <button class="lx-rnd-mini" on:click={comprobar}>{t('Comprobar mi ROM', 'Check my ROM')}</button>
          </p>
          {#if comprobando}
            <small>
              {comprobando}
              {#if informeRuta}<button class="lx-rnd-mini" on:click={() => lx.mostrarArchivo(informeRuta)}>{t('Ver en la carpeta', 'Show in folder')}</button>{/if}
            </small>
          {/if}
        {/if}
      </div>
    </div>
  {:else}
    <!-- La ROM elegida -->
    <div class="lx-rnd-rom">
      <svg class="lx-rnd-cartucho lx-rnd-cartucho-mini" viewBox="0 0 40 44" aria-hidden="true" shape-rendering="crispEdges">
        <path d="M4 4h25l7 7v29a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#a0a8b8" stroke="#283850" stroke-width="3" />
        <rect x="9" y="10" width="22" height="17" fill="#c04870" stroke="#283850" stroke-width="3" />
      </svg>
      <div class="lx-rnd-rom-nombre">
        <b>{analisis.juego.nombre}</b>
        <small>{analisis.juego.codigo} · {analisis.juego.idioma}{analisis.juego.revision ? ` · rev. ${analisis.juego.revision}` : ''} · {rom.nombre}</small>
      </div>
      <details class="lx-rnd-encontrado">
        <summary>{t(`Encontrado: ${encontrados} de ${listaEncontrado.length}`, `Found: ${encontrados} of ${listaEncontrado.length}`)}</summary>
        <ul>
          {#each listaEncontrado as [k, e, n, f]}
            <li class:lx-rnd-falta={!f(analisis)}>{marca(f(analisis))} {t(e, n)}{detalle(f(analisis)) ? ` (${detalle(f(analisis))})` : ''}</li>
          {/each}
        </ul>
      </details>
      <button on:click={elegirRom} disabled={estado === 'creando'}>{t('Cambiar', 'Change')}</button>
    </div>
    {#if analisis.problemas?.length}
      <p class="lx-rnd-aviso lx-rnd-margen">⚠ {analisis.problemas.join(' ')} {t('Si es una ROM ya aleatorizada o un hack, usa la original.', 'If it is an already randomized ROM or a hack, use the original.')}</p>
    {/if}
    {#if !coincide && juegoRun}
      <p class="lx-rnd-aviso lx-rnd-margen">⚠ {t('Esta run es de otro juego: puedes crear la ROM, pero la run no podrá usar su registro.', 'This run is for another game: you can create the ROM, but the run will not use its log.')}</p>
    {/if}

    <div class="lx-rnd-bloques" role="tablist" aria-label={t('Qué personalizar', 'What to customize')}>
      <button role="tab" aria-selected={bloque === 'mejoras'} class:lx-on={bloque === 'mejoras'} on:click={() => (bloque = 'mejoras')}>
        {t('Mejoras', 'Improvements')} <small>{puestas.length || t('ninguna', 'none')}</small>
      </button>
      <button role="tab" aria-selected={bloque === 'dificultad'} class:lx-on={bloque === 'dificultad'} on:click={() => (bloque = 'dificultad')}>
        {t('Dificultad', 'Difficulty')} <small>{hayDificultad(motor) ? t('sí', 'yes') : t('no', 'no')}</small>
      </button>
      <button role="tab" aria-selected={bloque === 'aleatorizar'} class:lx-on={bloque === 'aleatorizar'} on:click={() => (bloque = 'aleatorizar')}>
        {t('Aleatorizar', 'Randomize')} <small>{conAzar ? t('sí', 'yes') : t('no', 'no')}</small>
      </button>
    </div>

    <div class="lx-rnd-rapidos">
      <span>{t('Empezar desde', 'Start from')}</span>
      {#if bloque === 'aleatorizar'}
        {#each RAPIDOS as r}
          <button class:lx-on={rapido === r.id} title={r.ayuda} on:click={() => aplicarRapido(r)}>{r.nombre}</button>
        {/each}
      {:else if bloque === 'mejoras'}
        <button on:click={() => todasLasMejoras(true)}>{t('Todas', 'All')}</button>
        <button on:click={() => todasLasMejoras(false)}>{t('Ninguna', 'None')}</button>
      {:else}
        <button on:click={quitarDificultad}>{t('Ninguna', 'None')}</button>
      {/if}
      {#if ultimos}<button class="lx-rnd-mio" class:lx-on={rapido === 'ultimos'} title={t('Los que usaste para tu última ROM', 'The ones you used for your last ROM')} on:click={aplicarUltimos}>{t('Mi última ROM', 'My last ROM')}</button>{/if}
      {#each mios as m (m.id)}
        <span class="lx-rnd-mio-par">
          <button class="lx-rnd-mio" class:lx-on={rapido === m.id} title={t('Tus ajustes guardados', 'Your saved settings')} on:click={() => aplicarMio(m)}>{m.nombre}</button>
          <button class="lx-rnd-mio-x" title={t(`Borrar «${m.nombre}»`, `Delete «${m.nombre}»`)} aria-label={t(`Borrar «${m.nombre}»`, `Delete «${m.nombre}»`)} on:click={() => borrarMio(m)}>×</button>
        </span>
      {/each}
      {#if guardando}
        <form class="lx-rnd-guardar" on:submit|preventDefault={guardarMio}>
          <!-- svelte-ignore a11y-autofocus -->
          <input bind:value={nombreMio} maxlength="30" autofocus placeholder={t('Nombre (p. ej. Mi Randomlocke)', 'Name (e.g. My Randomlocke)')} aria-label={t('Nombre de los ajustes', 'Settings name')} />
          <button type="submit" disabled={!nombreMio.trim()}>{t('Guardar', 'Save')}</button>
          <button type="button" on:click={() => ((guardando = false), (nombreMio = ''))}>{t('Cancelar', 'Cancel')}</button>
        </form>
      {:else}
        <button class="lx-rnd-guardar-btn" title={t('Guarda los ajustes de ahora con un nombre para usarlos otra vez', 'Save the current settings with a name to use them again')} on:click={() => (guardando = true)}>+ {t('Guardar estos ajustes', 'Save these settings')}</button>
      {/if}
      {#if rapidoTexto}<small role="status">{rapidoTexto}</small>{/if}

    </div>

    {#if bloque === 'mejoras'}
      <div class="lx-rnd-editor lx-rnd-solo">
        <div class="lx-rnd-panel">
          <h3>{t('Mejoras de comodidad', 'Comfort improvements')}</h3>
          <Opcion
            etiqueta={t('MT infinitas', 'Infinite TMs')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.mtInfinitas}
            disabled={!hayMejoras.mtInfinitas}
            ayuda={hayMejoras.mtInfinitas ? t('Enseñar una MT no la gasta, como desde Blanco y Negro. Venderla o tirarla sí la quita.', 'Teaching a TM does not use it up, as since Black and White. Selling or tossing it still removes it.') : noDisponible} />
          <Opcion
            etiqueta={t('Olvidar MO', 'Forget HMs')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.olvidarMO}
            disabled={!hayMejoras.olvidarMO}
            ayuda={hayMejoras.olvidarMO ? t('Las MO se olvidan como cualquier movimiento. Siguen haciendo falta para avanzar: se pueden volver a enseñar desde la mochila.', 'HMs can be forgotten like any move. You still need them to progress: teach them again from your bag.') : noDisponible} />
          <Opcion
            etiqueta={esDS ? t('Repelentes y bolas en la mochila', 'Repels and balls in the bag') : t('Repelentes y bolas en el PC', 'Repels and balls in the PC')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.pcObjetos}
            disabled={!hayMejoras.pcObjetos}
            ayuda={!hayMejoras.pcObjetos ? noDisponible : esDS ? t('999 Repelentes Máximos y 999 Veloz Balls en la mochila al empezar una partida nueva.', '999 Max Repels and 999 Quick Balls in your bag when you start a new game.') : t('999 Repelentes Máximos y 999 Ultra Balls en tu PC al empezar una partida nueva.', '999 Max Repels and 999 Ultra Balls in your PC when you start a new game.')} />
          <Opcion
            etiqueta={esDS ? t('Caramelos Raros en la mochila', 'Rare Candies in the bag') : t('Caramelos Raros en el PC', 'Rare Candies in the PC')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.pcCaramelos}
            disabled={!hayMejoras.pcCaramelos}
            ayuda={!hayMejoras.pcCaramelos ? noDisponible : esDS ? t('999 en la mochila al empezar una partida nueva.', '999 in your bag when you start a new game.') : t('999 en tu PC al empezar una partida nueva.', '999 in your PC when you start a new game.')} />
          <Opcion
            etiqueta={t('Recordar movimientos', 'Move reminder')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.recordador}
            disabled={!hayMejoras.recordador}
            ayuda={!hayMejoras.recordador ? noDisponible : esDS ? t('999 Escamas Corazón en la mochila al empezar, para el recordador de movimientos.', '999 Heart Scales in your bag at the start, for the move reminder.') : t('999 en tu PC de lo que cobra el recordador: Escama Corazón, o Seta Grande en Rojo Fuego y Verde Hoja.', '999 in your PC of what the move reminder charges: Heart Scale, or Big Mushroom in FireRed and LeafGreen.')} />
          <Opcion
            etiqueta={t('Texto instantáneo', 'Instant text')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.textoInstantaneo}
            disabled={!hayMejoras.textoInstantaneo}
            ayuda={hayMejoras.textoInstantaneo ? t('Con la velocidad del texto en «Rápido», cada caja sale de golpe. «Lento» y «Normal» siguen igual.', 'With text speed on “Fast”, each box appears at once. “Slow” and “Mid” are unchanged.') : noDisponible} />
          <Opcion
            etiqueta={t('999 por hueco', '999 per slot')}
            opciones={SI_NO}
            bind:value={ajustes.mejoras.mochila999}
            disabled={!hayMejoras.mochila999}
            ayuda={hayMejoras.mochila999 ? t('La mochila admite 999 de cada objeto en un hueco, en vez de 99. Vale para tu partida de siempre: los montones que ya tengas se juntan metiéndolos en el PC y sacándolos. La tienda vende de 99 en 99.', 'The bag holds 999 of each item per slot instead of 99. Works with your current save: deposit your existing stacks in the PC and withdraw them to merge. The shop still sells up to 99 at a time.') : esDS || analisis?.juego?.familia === 'frlg' ? t('Este juego ya admite 999 por hueco.', 'This game already holds 999 per slot.') : noDisponible} />
          <Opcion
            etiqueta={t('Más variocolores', 'More shinies')}
            opciones={[
              [0, t('Como siempre', 'As usual'), t('1 de cada 8192.', '1 in 8192.')],
              [1, '×2', '1/4096'],
              [2, '×4', '1/2048'],
              [3, '×8', '1/1024'],
              [4, '×16', '1/512'],
              [5, '×32', '1/256'],
              [6, '×64', '1/128'],
              [7, '×128', '1/64']
            ]}
            bind:value={ajustes.mejoras.variocolores}
            disabled={!hayMejoras.variocolores}
            ayuda={hayMejoras.variocolores
              ? t('Sube la proporción de variocolores al buscar: ×2 es la mitad de difícil que siempre y ×64 sale 1 de cada 128. Con esto, en las reglas el variocolor pasa a «Variocolor intercambiable».', 'Raises how often shinies show up: ×2 is half as hard as usual and ×64 is 1 in 128. With this on, the shiny rule becomes “Swappable shiny”.')
              : noDisponible} />
          {#if !esDS}
            <Opcion
              etiqueta={t('Físico y especial', 'Physical and special')}
              opciones={SI_NO}
              bind:value={ajustes.mejoras.fisicoEspecial}
              disabled={!hayMejoras.fisicoEspecial}
              ayuda={hayMejoras.fisicoEspecial ? t('Cada ataque es físico o especial por sí mismo, como desde Diamante y Perla, y no por su tipo: Puño Fuego pasa a físico y Bola Sombra a especial. Vale para tu partida de siempre. El riesgo de Lockedex ya lo tiene en cuenta; En combate, al elegir ataque, se ve cuál es cuál; y en los datos del Pokémon.', 'Each move is physical or special on its own, as since Diamond and Pearl, not because of its type: Fire Punch becomes physical and Shadow Ball special. Works with your current save. Lockedex risk already accounts for it; In battle, the move menu shows which is which; and so does the summary screen.') : noDisponible} />
          {/if}
          <Opcion
            etiqueta={t('Actualizar movimientos', 'Update moves')}
            opciones={[
              [0, t('No', 'No')],
              [1, t('Potencia', 'Power'), t('La potencia de los ataques de daño pasa a la actual: Rayo 90, Terremoto 100, Lanzallamas 90, Danza Pétalo 120…', 'Damaging move power becomes the current one: Thunderbolt 90, Earthquake 100, Flamethrower 90, Petal Dance 120…')],
              [2, t('Potencia, precisión y PP', 'Power, accuracy and PP'), t('Además, la precisión y los PP actuales. Los movimientos de daño fijo, de un golpe o de potencia variable no se tocan.', 'Also current accuracy and PP. Fixed-damage, one-hit KO and variable-power moves are left alone.')]
            ]}
            bind:value={ajustes.mejoras.movimientos}
            disabled={!hayMejoras.movimientos}
            ayuda={hayMejoras.movimientos ? t('Los ataques tienen la potencia de generaciones posteriores, también los tuyos. El tipo no cambia' + (esDS || ajustes.mejoras.fisicoEspecial ? ' y la clase (físico o especial) ya es la de cada movimiento' : ', y la clase (físico o especial) sigue yendo por el tipo salvo que actives «Físico y especial»') + '. El riesgo de Lockedex ya usa estos valores.', 'Moves get later-generation values, yours included. Type does not change' + (esDS || ajustes.mejoras.fisicoEspecial ? ' and the class (physical or special) is already per move' : ', and the class (physical or special) still follows the type unless you turn “Physical and special” on') + '. Lockedex risk already uses these values.') : noDisponible} />
          <Opcion
            etiqueta={t('Lo difícil que es capturar', 'How hard it is to catch')}
            opciones={[
              ['mantener', t('Como siempre', 'As usual')],
              ['facil', t('Más fácil', 'Easier'), t('Ninguno por debajo de 120 de ratio de captura (un inicial tiene 45; un Zigzagoon, 255).', 'None below a 120 catch rate (a starter has 45; a Zigzagoon, 255).')],
              ['muyFacil', t('Mucho más fácil', 'Much easier'), t('Ninguno por debajo de 200.', 'None below 200.')],
              ['maximo', t('Al máximo', 'Maximum'), t('Todos a 255, como un Zigzagoon.', 'All at 255, like a Zigzagoon.')]
            ]}
            bind:value={ajustes.capturas.modo}
            disabled={analisis.base === null} />
          <Opcion etiqueta={t('También los legendarios', 'Legendaries too')} opciones={SI_NO} bind:value={ajustes.capturas.legendarios} disabled={ajustes.capturas.modo === 'mantener'} />
          <p class="lx-rnd-nota">{t('Solo sube los que están por debajo; con los PS bajos y un estado sigue siendo más fácil, como siempre.', 'It only raises those below; low HP and a status still help, as usual.')}</p>
          <p class="lx-rnd-nota">
            {conAzar
              ? t('Se suman a lo que cambies en «Aleatorizar».', 'They add to whatever you change under “Randomize”.')
              : t('Sin aleatorizar, la run no se marca como aleatorizada.', 'Without randomizing, the run is not marked as randomized.')}
          </p>
        </div>
      </div>
    {:else if bloque === 'dificultad'}
      <div class="lx-rnd-editor lx-rnd-solo">
        <div class="lx-rnd-panel">
          <h3>{t('Dificultad de los combates', 'Battle difficulty')}</h3>
          <Opcion etiqueta={t('Subir niveles: entrenadores', 'Raise levels: trainers')} opciones={PCTS} bind:value={ajustes.entrenadores.subirNivel} disabled={!analisis?.entrenadores} ayuda={t('El nivel máximo y el riesgo de Lockedex lo tienen en cuenta.', 'Lockedex level caps and risk take it into account.')} />
          <Opcion etiqueta={t('Subir niveles: Pokémon salvajes', 'Raise levels: wild Pokémon')} opciones={PCTS} bind:value={ajustes.salvajes.subirNivel} disabled={!analisis?.salvajes} />
          <Opcion
            etiqueta={t('Evolucionar con el nivel', 'Evolve with level')}
            opciones={SI_NO}
            bind:value={ajustes.entrenadores.evoNivel}
            disabled={!analisis?.entrenadores || !analisis?.evoluciones}
            ayuda={t('Con el nivel nuevo, cada Pokémon ya va evolucionado: un Mudkip que llega al 20 es un Marshtomp. Las evoluciones por piedra, intercambio o amistad no cuentan (para eso, «Totalmente evolucionados»).', 'At the new level, each Pokémon is already evolved: a Mudkip at level 20 is a Marshtomp. Stone, trade and friendship evolutions do not count (use “Fully evolved” for those).')} />
          <Opcion etiqueta={t('Totalmente evolucionados desde', 'Fully evolved from')} opciones={[[0, t('No', 'No')], ...[25, 30, 35, 40, 45, 50].map((n) => [n, t(`Nv. ${n}`, `Lv. ${n}`)])]} bind:value={ajustes.entrenadores.evolucionados} disabled={!analisis?.entrenadores} />
          <Opcion
            etiqueta={t('Mejor moveset en los jefes', 'Best moveset for bosses')}
            opciones={[
              ['no', t('No', 'No')],
              ['tope', t('Con tope', 'Capped'), t('Los cuatro ataques que más pegan de los que puede aprender hasta su nivel (por nivel, MT, tutor y huevo), pero con un tope de potencia que sube con las medallas: 60 al principio, 70, 75, 80, 90, 100, 110, 120 y sin tope con las ocho. La Liga y el Campeón, sin tope.', 'The four hardest-hitting moves it can learn up to its level (level-up, TM, tutor and egg), with a power cap that grows with badges: 60 at first, then 70, 75, 80, 90, 100, 110, 120 and uncapped with all eight. Elite Four and Champion, uncapped.')],
              ['mejor', t('Lo mejor', 'The best'), t('Lo mismo, sin tope de potencia en ningún jefe.', 'The same, with no power cap for any boss.')]
            ]}
            bind:value={ajustes.entrenadores.mejorMoveset}
            disabled={!analisis?.entrenadores || !analisis?.libre}
            ayuda={esDS ? t('Jefes = líderes, Alto Mando, Campeón, rival y jefe del equipo malo. Solo ataques de daño; el resto de huecos, los de siempre. En DS se eligen entre los de nivel, las MT, los de tutor (Platino) y los de huevo.', 'Bosses = leaders, Elite Four, Champion, rival and the villain boss. Damaging moves only; other slots keep the usual ones. On DS they are picked among level-up, TM, tutor (Platinum) and egg moves.') : t('Jefes = líderes, Alto Mando, Campeón, rival y jefe del equipo malo. Solo ataques de daño; el resto de huecos, los de siempre. Los equipos se copian al espacio libre de la ROM.', 'Bosses = leaders, Elite Four, Champion, rival and the villain boss. Damaging moves only; other slots keep the usual ones. Teams are copied to the ROM free space.')} />
          <Opcion
            etiqueta={t('Mejor moveset: a quién', 'Best moveset: who')}
            opciones={[[false, t('Solo los jefes', 'Bosses only')], [true, t('Todos los entrenadores', 'All trainers')]]}
            bind:value={ajustes.entrenadores.mejorMovsTodos}
            disabled={!analisis?.entrenadores || !analisis?.libre || ajustes.entrenadores.mejorMoveset === 'no'}
            ayuda={t('Con «Todos», cada entrenador de la ROM lleva sus mejores ataques (con el tope de las medallas, si lo elegiste).' + (esDS ? '' : ' Ocupa más espacio libre de la ROM.'), 'With “All”, every trainer in the ROM gets their best moves (with the badge cap, if chosen).' + (esDS ? '' : ' Uses more free ROM space.'))} />
          <Opcion
            etiqueta={t('Mejor moveset: de dónde', 'Best moveset: from')}
            opciones={[[false, t('Todo lo que aprende', 'Everything it learns')], [true, t('Solo por nivel', 'Level-up only')]]}
            bind:value={ajustes.entrenadores.mejorMovsSoloNivel}
            disabled={!analisis?.entrenadores || !analisis?.libre || ajustes.entrenadores.mejorMoveset === 'no'}
            ayuda={t('«Solo por nivel» elige entre los movimientos que aprende subiendo de nivel, como en el juego original, sin MT, tutor ni huevo.', '“Level-up only” picks among the moves it learns by levelling up, as in the original game, without TMs, tutors or egg moves.')} />
          <Opcion
            etiqueta={t('Objetos equipados', 'Held items')}
            opciones={[
              ['mantener', t('Los de siempre', 'Unchanged')],
              ['jefes', t('Jefes', 'Bosses')],
              ['importantes', t('Jefes, rivales y villanos', 'Bosses, rivals, villains')],
              ['todos', t('Todos', 'Everyone')]
            ]}
            bind:value={ajustes.entrenadores.objetos}
            disabled={!analisis?.entrenadores} />
          <Opcion
            etiqueta={t('Qué objetos', 'Which items')}
            opciones={[
              ['sensatos', t('Con sentido', 'Sensible'), t('Restos, el que potencia su tipo, una baya…', 'Leftovers, a type booster, a berry…')],
              ['bayas', t('Solo bayas', 'Berries only')]
            ]}
            bind:value={ajustes.entrenadores.objetosClase}
            disabled={ajustes.entrenadores.objetos === 'mantener'} />
          <Opcion etiqueta={t('Pokémon de más: jefes y rivales', 'Extra Pokémon: bosses and rivals')} opciones={[0, 1, 2, 3].map((n) => [n, n ? `+${n}` : t('No', 'No')])} bind:value={ajustes.entrenadores.extraJefes} disabled={!analisis?.libre} ayuda={analisis?.libre ? t('Un pelín más fuertes que lo que ya llevan. Legendarios, solo si su más fuerte llega a 500 de estadísticas base.', 'A bit stronger than what they already have. Legendaries only if their strongest has 500 base stats or more.') : ''} />
          <Opcion
            etiqueta={t('Pokémon de más: el resto', 'Extra Pokémon: everyone else')}
            opciones={[0, 1, 2].map((n) => [n, n ? `+${n}` : t('No', 'No')])}
            bind:value={ajustes.entrenadores.extraResto}
            disabled={!analisis?.libre}
            ayuda={analisis?.libre ? t('Hasta 6 por equipo, al nivel del más fuerte.', 'Up to 6 per team, at the level of the strongest.') : t('No hay espacio libre en esta ROM para Pokémon de más.', 'No free space in this ROM for extra Pokémon.')} />
          <p class="lx-rnd-nota">
            {conAzar
              ? t('Se suma a lo que cambies en «Aleatorizar».', 'It adds to whatever you change under “Randomize”.')
              : t('Sin aleatorizar, la run no se marca como aleatorizada.', 'Without randomizing, the run is not marked as randomized.')}
          </p>
        </div>
      </div>
    {:else}
      <div class="lx-rnd-azar">
        <Opcion etiqueta={t('Aleatorizar la ROM', 'Randomize the ROM')} opciones={SI_NO} bind:value={conAzar} ayuda={conAzar ? '' : t('La ROM será la de siempre, con lo que elijas en «Mejoras».', 'The ROM will be the usual one, with what you choose under “Improvements”.')} />
      </div>
    {/if}

    {#if bloque === 'aleatorizar' && conAzar}
    <div class="lx-rnd-editor">
      <nav class="lx-rnd-menu" aria-label={t('Qué cambiar', 'What to change')}>
        {#each secciones as sec}
          <button class:lx-sel={seccion === sec.id} class:lx-cambia={sec.hay && sec.cambia} disabled={!sec.hay} aria-current={seccion === sec.id ? 'true' : undefined} on:click={() => (seccion = sec.id)}>
            <span>{sec.nombre}</span>
            <small>{sec.hay ? sec.resumen : sec.falta ? sec.falta : esHGSS ? t('Aún no en HGSS', 'Not on HGSS yet') : esPt ? t('Todavía no en Platino', 'Not on Platinum yet') : esDS ? t('Aún no en DS', 'Not on DS yet') : t('No está en la ROM', 'Not in this ROM')}</small>
          </button>
        {/each}
      </nav>

      <div class="lx-rnd-panel">
        {#if actual && !actual.hay}
          <p class="lx-rnd-nota">{esHGSS ? t('En HeartGold y SoulSilver esto todavía no se puede cambiar.', 'This cannot be changed in HeartGold and SoulSilver yet.') : esPt ? t('En Platino esto todavía no se puede cambiar.', 'This cannot be changed in Platinum yet.') : esDS ? t('En Diamante y Perla esto todavía no se puede cambiar.', 'This cannot be changed in Diamond and Pearl yet.') : t('Esto no lo he encontrado en tu ROM.', 'I could not find this in your ROM.')}</p>
        {:else if seccion === 'salvajes'}
          <h3>{t('Pokémon salvajes', 'Wild Pokémon')}</h3>
          <Opcion
            etiqueta={t('Cómo cambian', 'How they change')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['unoAuno', t('1 a 1', '1-to-1'), t('Cada especie pasa a ser siempre la misma: todos los Zigzagoon, por ejemplo, pasan a ser Ralts.', 'Each species always becomes the same one: every Zigzagoon becomes, say, Ralts.')],
              ['zona', t('Por zona', 'Per area'), t('Cada zona, sus especies al azar, con las mismas proporciones.', 'Each area gets its own random species, same proportions.')],
              ['fuerza', t('Por fuerza', 'By strength'), t('Como el 1 a 1, pero por una especie de fuerza parecida (total de estadísticas).', 'Like 1-to-1, but with a species of similar stat total.')]
            ]}
            bind:value={ajustes.salvajes.modo} />
          <Opcion etiqueta={t('Respetar la etapa', 'Keep the stage')} opciones={SI_NO} bind:value={ajustes.salvajes.mismaEtapa} disabled={ajustes.salvajes.modo === 'mantener' && (ajustes.estaticos.modo === 'mantener' || !analisis.estaticos)} ayuda={t('Básicos por básicos y finales por finales (también en los regalos).', 'Basic for basic, final for final (gifts too).')} />
          <Opcion etiqueta={t('Sin legendarios', 'No legendaries')} opciones={SI_NO} bind:value={ajustes.salvajes.sinLegendarios} disabled={ajustes.salvajes.modo === 'mantener'} />
          <Opcion etiqueta={t('Con objeto equipado', 'Holding an item')} opciones={SI_NO} bind:value={ajustes.salvajes.objeto} disabled={analisis.base === null} ayuda={t('Todos los salvajes llevan un objeto de combate (Restos, un Elegido, la Vidasfera… y también los que estorban): cada especie, siempre el mismo.', 'Every wild Pokémon holds a battle item (Leftovers, a Choice item, Life Orb… harmful ones too): always the same one for each species.')} />
          {#if analisis.estaticos}
            <Opcion
              etiqueta={t('Regalos y fijos', 'Gifts and statics')}
              ayuda={esHGSS
                ? t(
                    `Los que te dan o te esperan quietos (${analisis.estaticos.length} en tu ROM) y los fósiles: los iniciales de Kanto y Hoenn, Eevee, los huevos de Violeta, el Casino, Snorlax, Sudowoodo, el Gyarados rojo, los legendarios… Cada especie pasa a ser siempre la misma.`,
                    `The ones you are given or that wait for you (${analisis.estaticos.length} in your ROM) and fossils: the Kanto and Hoenn starters, Eevee, the Violet eggs, the Game Corner, Snorlax, Sudowoodo, the red Gyarados, legendaries… Each species always becomes the same one.`
                  )
                : esPt
                ? t(
                    `Los que te dan o te esperan quietos (${analisis.estaticos.length} en tu ROM) y los fósiles: Eevee, Porygon, los huevos de Togepi y Riolu, Drifloon, Rotom, Spiritomb, Giratina, los legendarios… Cada especie pasa a ser siempre la misma.`,
                    `The ones you are given or that wait for you (${analisis.estaticos.length} in your ROM) and fossils: Eevee, Porygon, the Togepi and Riolu eggs, Drifloon, Rotom, Spiritomb, Giratina, legendaries… Each species always becomes the same one.`
                  )
                : analisis.juego?.familia === 'dp'
                ? t(
                    `Los que te dan o te esperan quietos (${analisis.estaticos.length} en tu ROM): el Starly del primer combate, Eevee, los huevos de Happiny y Riolu, Drifloon, Rotom, Spiritomb, los fósiles, los legendarios… Cada especie pasa a ser siempre la misma.`,
                    `The ones you are given or that wait for you (${analisis.estaticos.length} in your ROM): the first-battle Starly, Eevee, the Happiny and Riolu eggs, Drifloon, Rotom, Spiritomb, fossils, legendaries… Each species always becomes the same one.`
                  )
                : analisis.juego?.familia === 'frlg'
                ? t(
                    `Los que te dan o te esperan quietos (${analisis.estaticos.length} en tu ROM): el Magikarp de la Ruta 4, Eevee, Lapras, los fósiles, Hitmonlee y Hitmonchan, Snorlax, los legendarios… Cada especie pasa a ser siempre la misma.`,
                    `The ones you are given or that wait for you (${analisis.estaticos.length} in your ROM): the Route 4 Magikarp, Eevee, Lapras, fossils, Hitmonlee and Hitmonchan, Snorlax, legendaries… Each species always becomes the same one.`
                  )
                : t(
                    `Los que te dan o te esperan quietos (${analisis.estaticos.length} en tu ROM): Castform, Beldum, los fósiles, el huevo de Wynaut, Kecleon, Electrode, los legendarios… Cada especie pasa a ser siempre la misma.`,
                    `The ones you are given or that wait for you (${analisis.estaticos.length} in your ROM): Castform, Beldum, fossils, the Wynaut egg, Kecleon, Electrode, legendaries… Each species always becomes the same one.`
                  )}
              opciones={[
                ['mantener', t('No cambian', 'Unchanged')],
                ['azar', t('Al azar', 'Random')],
                ['fuerza', t('Por fuerza', 'By strength')]
              ]}
              bind:value={ajustes.estaticos.modo} />
            <Opcion
              etiqueta={t('Legendarios por legendarios', 'Legendary for legendary')}
              opciones={SI_NO}
              bind:value={ajustes.estaticos.legendarios}
              disabled={ajustes.estaticos.modo === 'mantener'}
              ayuda={t('Mewtwo, Zapdos o Rayquaza pasan a ser otro legendario; si no, un Pokémon normal.', 'Mewtwo, Zapdos or Rayquaza become another legendary; otherwise, a regular Pokémon.')} />
            {#if esDS}
              <Opcion
                etiqueta={esPt || esHGSS ? t('Los que vagan también', 'Roamers too') : t('Dialga, Palkia y los que vagan', 'Dialga, Palkia and roamers')}
                opciones={SI_NO}
                bind:value={ajustes.estaticos.vagantes}
                disabled={ajustes.estaticos.modo === 'mantener' || !analisis.vagantes}
                ayuda={esHGSS
                  ? t('Raikou, Entei, Latias y Latios pasan a ser otros (que no salgan como salvajes en ningún sitio). No lo cambies a mitad de partida si ya los has soltado.', 'Raikou, Entei, Latias and Latios become others (ones that do not appear in the wild anywhere). Do not change this mid-game once they are roaming.')
                  : esPt
                  ? t('Mesprit, Cresselia, Moltres, Zapdos y Articuno pasan a ser otros (que no salgan en la hierba), y el Bidoof de la demostración de captura también cambia. En los lagos y en las escenas seguirás viendo a los de siempre. Mesprit, Uxie, Azelf y Giratina se apuntan como vistos al echar a volar el primero, para la Pokédex. No lo cambies a mitad de partida si ya los has soltado.', 'Mesprit, Cresselia, Moltres, Zapdos and Articuno become others (ones that do not appear in the grass), and the catching demo Bidoof changes too. Lakes and cutscenes still show the original ones. Mesprit, Uxie, Azelf and Giratina are marked as seen when the first one flies off, for the Pokédex. Do not change this mid-game once they are roaming.')
                  : t('El de la Columna Lanza, Mesprit, Cresselia y el Bidoof de la demostración de captura pasan a ser otros. No lo cambies a mitad de partida si ya vagan.', 'The Spear Pillar one, Mesprit, Cresselia and the catching demo Bidoof become others. Do not change this mid-game once they are roaming.')} />
            {/if}
          {/if}
          {#if esHGSS}
            <p class="lx-rnd-nota">{t('En HeartGold y SoulSilver cambian también Golpe Roca, Golpe Cabeza, el Concurso de Bichos y el Safari (menos Geodude y Sandshrew, que los pide Baoba). No cambian los intercambios, los préstamos ni el huevo de Togepi.', 'In HeartGold and SoulSilver Rock Smash, Headbutt, the Bug Contest and the Safari Zone change too (except Geodude and Sandshrew, which Baoba asks for). Trades, loans and the Togepi egg do not change.')}</p>
          {/if}
          {#if esPt}
            <p class="lx-rnd-nota">{t('En Platino no cambian todavía los árboles de miel, los diarios del Gran Pantano y del Jardín Trofeo ni los Feebas.', 'On Platinum, Honey Trees, the Great Marsh and Trophy Garden dailies and Feebas are not changed yet.')}</p>
          {/if}
        {:else if seccion === 'iniciales'}
          <h3>{t('Iniciales', 'Starters')}</h3>
          <Opcion
            etiqueta={t('Cómo cambian', 'How they change')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['azar', t('Al azar', 'Random')],
              ['tresEtapas', t('Al azar, 3 etapas', 'Random, 3 stages'), t('Tres Pokémon que evolucionan dos veces, como los de siempre.', 'Three Pokémon that evolve twice, like the usual ones.')]
            ]}
            bind:value={ajustes.iniciales.modo} />
          <Opcion
            etiqueta={t('Tipos', 'Types')}
            opciones={[
              ['no', t('Cualquiera', 'Any')],
              ['clasico', t('Planta, Fuego y Agua', 'Grass, Fire, Water')],
              ['cualquiera', t('Triángulo', 'Triangle'), t('Tres tipos que se ganan en círculo.', 'Three types that beat each other in a circle.')]
            ]}
            bind:value={ajustes.iniciales.triangulo}
            disabled={ajustes.iniciales.modo === 'mantener'} />
          {#if ajustes.iniciales.triangulo === 'cualquiera'}
            <Opcion
              etiqueta={t('El inicial de tu rival', 'Your rival’s starter')}
              opciones={[
                [true, t('Gana al tuyo', 'Beats yours'), t('Como en los juegos originales.', 'Like in the original games.')],
                [false, t('Pierde contra el tuyo', 'Loses to yours'), t('Como salía antes de la 1.46.8. Es lo que hay que dejar para repetir igual una ROM de entonces.', 'How it came out before 1.46.8. Keep it to redo a ROM from back then exactly.')]
              ]}
              bind:value={ajustes.iniciales.rivalFuerte}
              disabled={ajustes.iniciales.modo === 'mantener'} />
          {/if}
          <Opcion etiqueta={t('Sin legendarios', 'No legendaries')} opciones={SI_NO} bind:value={ajustes.iniciales.sinLegendarios} disabled={ajustes.iniciales.modo === 'mantener'} />
          <Opcion etiqueta={t('Tu inicial, con objeto', 'Your starter holds an item')} opciones={SI_NO} bind:value={ajustes.iniciales.objeto} disabled={esDS ? !analisis.dados?.some((x) => x.inicial) : !analisis.objetoInicial} ayuda={t('Un objeto de combate al azar: Restos, Baya Zidra, un Elegido, la Vidasfera… También pueden tocar los que estorban, como la Llamasfera o la Toxisfera (en GBA, el Vestidura).', 'A random battle item: Leftovers, Sitrus Berry, a Choice item, Life Orb… Harmful ones can show up too, like Flame Orb or Toxic Orb (on GBA, Macho Brace).')} />
          <Opcion etiqueta={t('Y los Pokémon de regalo', 'And gift Pokémon')} opciones={SI_NO} bind:value={ajustes.iniciales.objetoRegalos} disabled={esDS ? !analisis.dados?.some((x) => !x.inicial) : !analisis.estaticos?.some((x) => x.objetoEn !== undefined)} ayuda={t('Eevee, los fósiles y los demás que te dan ya crecidos (los huevos no pueden llevar nada).', 'Eevee, fossils and the others you are given hatched (eggs cannot hold anything).')} />
        {:else if seccion === 'entrenadores'}
          <h3>{t('Entrenadores y jefes', 'Trainers and bosses')}</h3>
          <Opcion
            etiqueta={t('Sus Pokémon', 'Their Pokémon')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['azar', t('Al azar', 'Random')],
              ['fuerza', t('Por fuerza', 'By strength'), t('Cada Pokémon, por uno de fuerza parecida.', 'Each Pokémon, by one of similar strength.')]
            ]}
            bind:value={ajustes.entrenadores.modo} />
          <Opcion
            etiqueta={t('Líderes y Alto Mando', 'Leaders and Elite Four')}
            opciones={[
              ['original', t('Su tipo de siempre', 'Their usual type')],
              ['azar', t('Otro tipo al azar', 'Another random type')],
              ['no', t('Sin tipo', 'No type')]
            ]}
            bind:value={ajustes.entrenadores.jefes}
            disabled={ajustes.entrenadores.modo === 'mantener'} />
          <Opcion
            etiqueta={t('Los demás', 'Everyone else')}
            opciones={[
              ['no', t('Sin tipo', 'No type')],
              ['clase', t('Por su clase', 'By class'), t('Nadador con Pokémon de Agua, Cazabichos con Bicho…', 'Swimmers with Water, Bug Catchers with Bug…')],
              ['azar', t('Un tipo al azar', 'A random type')]
            ]}
            bind:value={ajustes.entrenadores.tema}
            disabled={ajustes.entrenadores.modo === 'mantener'} />
          <Opcion etiqueta={t('Respetar la etapa', 'Keep the stage')} opciones={SI_NO} bind:value={ajustes.entrenadores.mismaEtapa} disabled={ajustes.entrenadores.modo === 'mantener'} ayuda={t('Básicos por básicos y finales por finales.', 'Basic for basic, final for final.')} />
          <Opcion etiqueta={t('El rival lleva su inicial', 'Rival carries their starter')} opciones={SI_NO} bind:value={ajustes.entrenadores.rivalInicial} disabled={ajustes.entrenadores.modo === 'mantener'} />
          <Opcion etiqueta={t('Sin legendarios', 'No legendaries')} opciones={SI_NO} bind:value={ajustes.entrenadores.sinLegendarios} disabled={ajustes.entrenadores.modo === 'mantener'} />
          <Opcion etiqueta={t('Mezclar sus nombres', 'Shuffle their names')} opciones={SI_NO} bind:value={ajustes.entrenadores.nombres} ayuda={t('Los de los entrenadores normales; los jefes se quedan con el suyo.', 'Regular trainers only; bosses keep theirs.')} />
        {:else if seccion === 'especies'}
          <h3>{t('Tipos, habilidades y evoluciones', 'Types, abilities and evolutions')}</h3>
          <Opcion
            etiqueta={t('Tipos', 'Types')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['linea', t('En línea', 'Per line'), t('Al azar, iguales en toda la línea evolutiva.', 'Random, the same for the whole evolution line.')],
              ['azar', t('Al azar', 'Random'), t('Cada especie, los suyos.', 'Each species, its own.')]
            ]}
            bind:value={ajustes.tipos.modo} />
          <Opcion
            etiqueta={t('Habilidades', 'Abilities')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['linea', t('En línea', 'Per line'), t('Al azar, iguales en toda la línea evolutiva.', 'Random, the same for the whole evolution line.')],
              ['azar', t('Al azar', 'Random'), t('Cada especie, las suyas.', 'Each species, its own.')]
            ]}
            bind:value={ajustes.habilidades.modo} />
          <Opcion etiqueta={t('Sin Superguarda', 'No Wonder Guard')} opciones={SI_NO} bind:value={ajustes.habilidades.sinSuperguarda} disabled={ajustes.habilidades.modo === 'mantener'} />
          <Opcion etiqueta={t('Sin habilidades malas', 'No bad abilities')} opciones={SI_NO} bind:value={ajustes.habilidades.sinMalas} disabled={ajustes.habilidades.modo === 'mantener'} ayuda={t('Las que no hacen nada en combate: Hedor, Más, Menos, Fuga, Ausente…', 'Those that do nothing in battle: Stench, Plus, Minus, Run Away, Truant…')} />
          <Opcion etiqueta={t('Sin habilidades trampa', 'No trapping abilities')} opciones={SI_NO} bind:value={ajustes.habilidades.sinTrampa} disabled={ajustes.habilidades.modo === 'mantener'} ayuda={t('Las que no te dejan cambiar: Trampa Arena, Sombra Trampa e Imán.', 'Those that stop you switching out: Arena Trap, Shadow Tag and Magnet Pull.')} />
          <Opcion etiqueta={t('Evoluciones fáciles', 'Easy evolutions')} opciones={SI_NO} bind:value={ajustes.evoluciones.imposibles} disabled={!analisis.evoluciones} ayuda={esDS ? t('Kadabra, Machoke, Graveler y Haunter al Nv. 37; los de objeto (Onix, Scyther, Rhydon…), subiendo de nivel de noche con él equipado. Porygon pasa a Porygon2 al Nv. 18 y Feebas evoluciona al 20. Lickitung, Tangela, Yanma, Piloswine, Aipom, Bonsly, Mime Jr. y Mantyke evolucionan solo por nivel.', 'Kadabra, Machoke, Graveler and Haunter at Lv. 37; item ones (Onix, Scyther, Rhydon…) by levelling up at night while holding it. Porygon becomes Porygon2 at Lv. 18 and Feebas evolves at Lv. 20. Lickitung, Tangela, Yanma, Piloswine, Aipom, Bonsly, Mime Jr. and Mantyke evolve by level alone.') : t('Kadabra, Machoke, Graveler y Haunter al Nv. 37; los de objeto, por nivel o con Piedra Agua; Feebas al Nv. 20; Porygon al Nv. 18.', 'Kadabra, Machoke, Graveler and Haunter at Lv. 37; item ones by level or Water Stone; Feebas at Lv. 20; Porygon at Lv. 18.')} />
          {#if cambiaDatos}<p class="lx-rnd-nota">{t('El riesgo y el asistente de combate usarán los tipos, habilidades y movimientos de la ROM nueva.', 'Risk and the battle assistant will use the types, abilities and moves of the new ROM.')}</p>{/if}
        {:else if seccion === 'movimientos'}
          <h3>{t('Movimientos por nivel', 'Level-up moves')}</h3>
          <Opcion
            etiqueta={t('Qué aprenden', 'What they learn')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['azar', t('Al azar', 'Random'), t('Siempre con un ataque desde el principio.', 'Always with an attack from the start.')]
            ]}
            bind:value={ajustes.movimientos.modo} />
          <Opcion etiqueta={t('De su tipo', 'Of its type')} opciones={PORC([0, 25, 40, 60, 80])} bind:value={ajustes.movimientos.mismoTipo} disabled={ajustes.movimientos.modo === 'mantener'} />
          <Opcion etiqueta={t('Ataques buenos', 'Good attacks')} opciones={PORC([0, 30, 50, 70, 90])} bind:value={ajustes.movimientos.danino} disabled={ajustes.movimientos.modo === 'mantener'} ayuda={t('Ataques que van con el nivel en que se aprenden: ni flojos como Chupavidas ni, al principio, demasiado fuertes.', 'Attacks that fit the level they are learnt at: not weak like Leech Life, nor too strong early on.')} />
          <Opcion etiqueta={t('Sin movimientos malos', 'No bad moves')} opciones={SI_NO} bind:value={ajustes.movimientos.sinMalos} disabled={ajustes.movimientos.modo === 'mantener'} ayuda={t('Salpicadura, Canto Mortal, Autodestrucción, Explosión, Ronquido…', 'Splash, Perish Song, Self-Destruct, Explosion, Snore…')} />
          {#if cambiaDatos}<p class="lx-rnd-nota">{t('El riesgo y el asistente de combate usarán los tipos, habilidades y movimientos de la ROM nueva.', 'Risk and the battle assistant will use the types, abilities and moves of the new ROM.')}</p>{/if}
        {:else if seccion === 'mt'}
          <h3>{t('MT, MO y tutores', 'TMs, HMs and tutors')}</h3>
          <Opcion
            etiqueta={t('Movimientos de las MT', 'TM moves')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['azar', t('Al azar', 'Random'), t('Las MO no cambian. Quien te regala una MT dice el movimiento nuevo.', 'HMs stay. Whoever gives you a TM names the new move.')]
            ]}
            bind:value={ajustes.mt.modo}
            disabled={!analisis.mt} />
          <Opcion etiqueta={esDS ? t('Dejar Excavar, Daño Secreto y Destello', 'Keep Dig, Secret Power and Flash') : t('Dejar Excavar y Daño Secreto', 'Keep Dig and Secret Power')} opciones={SI_NO} bind:value={ajustes.mt.campo} disabled={ajustes.mt.modo === 'mantener'} ayuda={t('Se usan fuera de combate.', 'They are used outside battle.')} />
          {#if !esDS}
          <Opcion
            etiqueta={t('Movimientos de los tutores', 'Tutor moves')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['azar', t('Al azar', 'Random')]
            ]}
            bind:value={ajustes.tutores.modo}
            disabled={!analisis.tutores}
            ayuda={!analisis.tutores && analisis.juego?.familia === 'rs' ? t('Rubí y Zafiro no tienen tutores.', 'Ruby and Sapphire have no tutors.') : ''} />
          {/if}
          <Opcion etiqueta={t('Que hagan daño', 'Damaging')} opciones={PORC([30, 45, 60, 75, 90])} bind:value={ajustes.mt.danino} disabled={ajustes.mt.modo === 'mantener' && (esDS || ajustes.tutores.modo === 'mantener')} />
          <Opcion
            etiqueta={t('Quién aprende cada MT', 'Who learns each TM')}
            opciones={[
              ['mantener', t('Igual', 'Same')],
              ['tipo', t('Mejor de su tipo', 'Favour its type'), t('Al azar, con más probabilidad si el movimiento es de su tipo.', 'Random, more likely if the move matches its type.')],
              ['azar', t('Al azar', 'Random')],
              ['total', t('Todos todo', 'Everyone everything'), t('Todos pueden aprender todas las MT y tutores.', 'Everyone can learn every TM and tutor.')]
            ]}
            bind:value={ajustes.compat.modo}
            disabled={!analisis.compatMT} />
          <Opcion
            etiqueta={t('Las MO', 'HMs')}
            opciones={[
              ['original', t('Quien siempre', 'Usual Pokémon')],
              ['igual', t('Como las MT', 'Same as TMs')],
              ['todos', t('Todos', 'Everyone')]
            ]}
            bind:value={ajustes.compat.mo}
            disabled={!analisis.compatMT}
            ayuda={t('Una evolución siempre puede aprender lo que aprendía su preevolución.', 'An evolution can always learn what its pre-evolution could.')} />
        {:else if seccion === 'objetos'}
          <h3>{t('Objetos y tiendas', 'Items and shops')}</h3>
          <Opcion
            etiqueta={t('Objetos del suelo', 'Field items')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['mezclar', t('Mezclados', 'Shuffled'), t('Los mismos objetos, en otros sitios.', 'The same items, in other places.')],
              ['azar', t('Al azar', 'Random'), t('Una MT sigue siendo una MT.', 'A TM stays a TM.')]
            ]}
            bind:value={ajustes.objetosSuelo.modo}
            disabled={!analisis.objetosSuelo && !analisis.objetosOcultos && !analisis.regalos} />
          <Opcion etiqueta={t('También los ocultos', 'Hidden ones too')} opciones={SI_NO} bind:value={ajustes.objetosSuelo.ocultos} disabled={ajustes.objetosSuelo.modo === 'mantener' || !analisis.objetosOcultos} ayuda={t('Los del Buscaobjetos.', 'The Itemfinder ones.')} />
          <Opcion etiqueta={t('Y los regalos', 'And gifts')} opciones={SI_NO} bind:value={ajustes.objetosSuelo.regalos} disabled={ajustes.objetosSuelo.modo === 'mantener' || !analisis.regalos} ayuda={esHGSS ? t('Lo que te dan los personajes: la Poción, las bayas, las MT de los líderes… Una MT sigue siendo una MT y las Poké Balls siguen siendo las mismas (Destello tampoco cambia).', 'What NPCs give you: the Potion, berries, leaders’ TMs… A TM stays a TM and Poké Balls stay the same (Flash does not change either).') : t('Lo que te dan los personajes: la Poción del dependiente, las MT de los líderes… Una MT sigue siendo una MT y las balls pasan a ser otro objeto útil (la Master Ball se queda).', 'What NPCs give you: the clerk’s Potion, leaders’ TMs… A TM stays a TM and balls become another useful item (the Master Ball stays).')} />
          {#if !esDS}
            <Opcion etiqueta={t('Y la Poción del PC', 'And the PC Potion')} opciones={SI_NO} bind:value={ajustes.objetosSuelo.pc} disabled={ajustes.objetosSuelo.modo === 'mantener' || !analisis.objetoPC} />
          {/if}
          <Opcion
            etiqueta={t('Tiendas', 'Shops')}
            opciones={[
              ['mantener', t('No cambian', 'Unchanged')],
              ['azar', t('Al azar', 'Random')]
            ]}
            bind:value={ajustes.tiendas.modo}
            disabled={!analisis.tiendas} />
          <Opcion etiqueta={t('Siguen vendiendo lo básico', 'Keep the basics')} opciones={SI_NO} bind:value={ajustes.tiendas.basicos} disabled={ajustes.tiendas.modo === 'mantener'} ayuda={t('Poké Balls y Pociones.', 'Poké Balls and Potions.')} />
          <p class="lx-rnd-nota">{t('Los objetos clave y las MO no se tocan nunca.', 'Key items and HMs are never touched.')}</p>
        {/if}
      </div>
    </div>
    {/if}

    <footer class="lx-rnd-pie">
      <label class:lx-rnd-oculto={!conAzar} title={t('Misma semilla y mismos ajustes = misma ROM.', 'Same seed and settings = same ROM.')}>
        <span>{t('Semilla', 'Seed')}</span>
        <input class="lx-rnd-semilla" bind:value={ajustes.semilla} maxlength="24" />
        <button on:click={otraSemilla} title={t('Otra semilla', 'New seed')} aria-label={t('Otra semilla', 'New seed')}>🎲</button>
      </label>
      <label class="lx-rnd-nombre" title={t('Se guarda en la carpeta de tu ROM, sin tocar la original. El .sav del emulador suele llevar el mismo nombre que la ROM.', 'Saved next to your ROM, without touching the original. Emulator saves usually share the ROM name.')}>
        <span>{t('Archivo', 'File')}</span>
        <input bind:value={nombreArchivo} placeholder={rom ? `${rom.nombre.replace(/\.[^.]+$/, '')} (Lockedex ${sinAzar ? t('mejoras', 'improved') : ajustes.semilla})` : ''} maxlength="120" /><small>{esDS ? '.nds' : '.gba'}</small>
      </label>
      <button class="lx-rnd-principal lx-rnd-crear" disabled={estado === 'creando' || !ajustes.semilla || nada} on:click={crear}>
        {estado === 'creando' ? t('Creando…', 'Creating…') : nada ? t('Elige algo que cambiar', 'Choose something to change') : !conAzar || sinAzar ? t('Crear ROM con mejoras', 'Create improved ROM') : t('Crear ROM aleatoria', 'Create random ROM')}
      </button>
    </footer>
  {/if}
  {#if error}<p class="lx-rnd-error lx-rnd-margen">{error}</p>{/if}
</section>

<style>
  /* Paleta del Randomizer: papel, tinta azul marino, cabecera rosa a rayas y el rojo de lo elegido (como en las
     opciones de los juegos de GBA) */
  .lx-rnd {
    --papel: #f8f8f0;
    --tinta: #283850;
    --texto: #303840;
    --rosa: #c04870;
    --rosa-osc: #682038;
    --lateral: #e6eaf2;
    --rojo: #d83030;
    width: min(940px, calc(100vw - 32px));
    max-height: calc(100vh - 64px - var(--lx-barra));
    overflow-y: auto;
    background: var(--papel);
    color: var(--texto);
    border: 4px solid var(--tinta);
    border-radius: 12px;
    box-shadow: 6px 6px 0 rgba(0, 0, 0, 0.4);
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 18px;
    line-height: 22px;
  }
  :global(.dark) .lx-rnd {
    --papel: #1c2430;
    --tinta: #8090a8;
    --texto: #e0e6ee;
    --lateral: #232d3b;
    --rojo: #ff7070;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 14px;
    background: var(--rosa);
    background-image: repeating-linear-gradient(45deg, #c84c78 0 8px, #b84068 8px 16px);
    color: #fff;
  }
  h2 {
    font-size: 24px;
    line-height: 26px;
    text-shadow: 2px 2px 0 var(--rosa-osc);
  }
  h2 small {
    font-size: 12px;
    opacity: 0.85;
  }
  .lx-rnd-x {
    font-size: 18px;
    padding: 0 6px;
    background: transparent !important;
    border: 0 !important;
    color: #fff !important;
  }
  .lx-rnd-margen {
    margin: 0 14px 8px;
  }
  .lx-rnd-fila {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .lx-rnd-nota,
  small {
    font-size: 14px;
    line-height: 18px;
    opacity: 0.8;
  }
  .lx-rnd-nota {
    margin-top: 8px;
  }
  .lx-rnd-falta {
    color: #c03828;
  }
  .lx-rnd-aviso {
    color: #b05010;
  }
  .lx-rnd-copiar code {
    word-break: break-all;
  }
  .lx-rnd-copiar button {
    margin-top: 4px;
  }
  .lx-rnd-error {
    color: #c03828;
  }

  /* ROM que ya tenía la run y resultado */
  .lx-rnd-nota {
    margin-top: 0.6rem;
    font-size: 0.85em;
    color: #4a5568;
  }
  :global(.dark) .lx-rnd-nota {
    color: #b7c2d0;
  }
  .lx-rnd-previo,
  .lx-rnd-hecho {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 12px 14px 0;
    padding: 8px 10px;
    border: 2px dashed var(--tinta);
    border-radius: 8px;
  }
  .lx-rnd-hecho {
    margin-bottom: 14px;
    border-style: solid;
    background: rgba(255, 255, 255, 0.6);
  }
  :global(.dark) .lx-rnd-hecho {
    background: rgba(255, 255, 255, 0.04);
  }
  .lx-rnd-hecho > b:first-child {
    font-size: 24px;
    color: #2a8a40;
  }

  /* Paso 1: elegir la ROM */
  .lx-rnd-inicio {
    display: flex;
    align-items: center;
    gap: 22px;
    margin: 14px;
    padding: 22px 24px;
    border: 3px solid var(--tinta);
    border-radius: 10px;
    background: #fff;
    box-shadow: inset 0 0 0 3px #d8dce8;
  }
  :global(.dark) .lx-rnd-inicio {
    background: #18202b;
    box-shadow: inset 0 0 0 3px #2c3746;
  }
  .lx-rnd-cartucho {
    flex: none;
    width: 84px;
    height: auto;
  }
  .lx-rnd-inicio-texto {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .lx-rnd-inicio-texto > b {
    font-size: 24px;
    line-height: 26px;
  }
  .lx-rnd-inicio-texto p {
    max-width: 56ch;
  }

  /* La ROM elegida, en una tira */
  .lx-rnd-rom {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    margin: 12px 14px 8px;
    padding: 6px 10px;
    border: 2px solid var(--tinta);
    border-radius: 8px;
    background: #fff;
  }
  :global(.dark) .lx-rnd-rom {
    background: #18202b;
  }
  .lx-rnd-cartucho-mini {
    width: 26px;
  }
  .lx-rnd-rom-nombre {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1 1 220px;
  }
  .lx-rnd-rom-nombre small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lx-rnd-encontrado {
    position: relative;
  }
  .lx-rnd-encontrado summary {
    cursor: pointer;
    font-size: 15px;
    color: #2a8a40;
  }
  .lx-rnd-encontrado ul {
    position: absolute;
    right: 0;
    z-index: 3;
    display: grid;
    grid-template-columns: repeat(2, max-content);
    width: max-content;
    max-width: min(560px, 80vw);
    gap: 0 18px;
    margin-top: 4px;
    padding: 8px 12px;
    border: 2px solid var(--tinta);
    border-radius: 8px;
    background: var(--papel);
    box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.25);
    font-size: 15px;
    line-height: 20px;
  }

  .lx-rnd-encontrado li {
    white-space: nowrap;
  }

  /* Empezar desde: puntos de partida */
  .lx-rnd-bloques {
    display: flex;
    gap: 8px;
    margin: 0 14px 10px;
  }
  .lx-rnd-bloques button {
    flex: 1;
    padding: 8px 12px;
    border: 3px solid var(--tinta);
    border-radius: 10px;
    font-size: 18px;
  }
  .lx-rnd-bloques button small {
    opacity: 0.7;
    font-size: 13px;
  }
  /* con !important: la regla de los botones en oscuro pesa más que esta */
  .lx-rnd-bloques button.lx-on {
    background: #c04870 !important;
    color: #fff !important;
  }
  .lx-rnd-azar {
    margin: 0 14px;
  }
  .lx-rnd-editor.lx-rnd-solo {
    display: block;
  }
  .lx-rnd-oculto {
    visibility: hidden;
  }
  .lx-rnd-rapidos {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin: 0 14px 10px;
  }
  .lx-rnd-rapidos > span {
    font-size: 15px;
    opacity: 0.75;
  }
  .lx-rnd-rapidos button {
    padding: 0 10px;
    border-radius: 999px;
  }
  .lx-rnd-rapidos button.lx-on {
    background: var(--tinta);
    color: var(--papel);
  }
  /* los del usuario: con borde de rayas, para que se distingan de los que trae Lockedex */
  .lx-rnd-rapidos .lx-rnd-mio {
    border-style: dashed;
  }
  .lx-rnd-mio-par {
    display: inline-flex;
    align-items: center;
  }
  .lx-rnd-rapidos .lx-rnd-mio-par .lx-rnd-mio {
    border-radius: 999px 0 0 999px;
  }
  .lx-rnd-rapidos .lx-rnd-mio-x {
    padding: 0 8px;
    border-left: 0;
    border-style: dashed;
    border-radius: 0 999px 999px 0;
  }
  .lx-rnd-rapidos .lx-rnd-guardar-btn {
    border-color: transparent;
    background: transparent;
    color: var(--rosa);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  :global(.dark) .lx-rnd-rapidos .lx-rnd-guardar-btn {
    color: #f08cb0;
  }
  .lx-rnd-guardar {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .lx-rnd-guardar input {
    width: 14em;
    padding: 0 8px;
    border: 2px solid var(--tinta);
    border-radius: 6px;
    background: #fff;
    color: var(--texto);
    font: inherit;
  }
  :global(.dark) .lx-rnd-guardar input {
    background: #18202b;
  }


  /* El menú de secciones y su panel */
  .lx-rnd-editor {
    display: grid;
    grid-template-columns: 212px minmax(0, 1fr);
    min-height: 440px;
    margin: 0 14px 12px;
    border: 3px solid var(--tinta);
    border-radius: 10px;
    overflow: hidden;
    background: #fff;
  }
  :global(.dark) .lx-rnd-editor {
    background: #18202b;
  }
  .lx-rnd-menu {
    display: flex;
    flex-direction: column;
    padding: 6px 0;
    background: var(--lateral);
    border-right: 3px solid var(--tinta);
  }
  .lx-rnd-menu button {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 4px 10px 4px 26px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--texto);
    text-align: left;
    font: inherit;
  }
  .lx-rnd-menu button small {
    color: #8090a4;
    opacity: 1;
  }
  .lx-rnd-menu button.lx-cambia small {
    color: var(--rosa);
  }
  :global(.dark) .lx-rnd-menu button.lx-cambia small {
    color: #f08cb0;
  }
  .lx-rnd-menu button:hover:not(:disabled) {
    background: rgba(40, 56, 80, 0.07);
  }
  /* el cursor ▶ del menú del juego, en la sección abierta */
  .lx-rnd-menu button.lx-sel {
    background: #fff;
  }
  :global(.dark) .lx-rnd-menu button.lx-sel {
    background: #18202b;
  }
  .lx-rnd-menu button.lx-sel::before {
    content: '';
    position: absolute;
    left: 10px;
    top: 9px;
    border-left: 9px solid var(--rojo);
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
  }
  .lx-rnd-menu button:disabled {
    opacity: 0.45;
  }
  .lx-rnd-menu button:focus-visible {
    outline: 2px solid var(--tinta);
    outline-offset: -3px;
  }
  .lx-rnd-panel {
    padding: 12px 18px 14px;
    min-width: 0;
  }
  .lx-rnd-panel h3 {
    margin-bottom: 4px;
    padding-bottom: 6px;
    border-bottom: 3px solid var(--tinta);
    font-size: 22px;
    line-height: 26px;
  }

  /* Pie fijo: semilla, nombre y crear */
  .lx-rnd-pie {
    position: sticky;
    bottom: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 14px;
    padding: 10px 14px;
    border-top: 3px solid var(--tinta);
    background: var(--papel);
  }
  .lx-rnd-pie label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lx-rnd-pie label > span {
    font-size: 15px;
    opacity: 0.75;
  }
  .lx-rnd-nombre {
    flex: 1 1 240px;
    min-width: 0;
  }
  .lx-rnd-nombre input {
    flex: 1;
    min-width: 0;
  }
  .lx-rnd-semilla {
    width: 130px;
    letter-spacing: 1px;
  }
  input {
    max-width: 100%;
    min-width: 0;
    padding: 1px 6px;
    border: 2px solid var(--tinta);
    border-radius: 4px;
    background: #fff;
    color: var(--texto);
    font: inherit;
    font-size: 16px;
  }
  :global(.dark) .lx-rnd input {
    background: #141c26;
  }
  button {
    padding: 2px 10px;
    border: 2px solid var(--tinta);
    border-radius: 4px;
    background: #fff;
    color: var(--tinta);
    font: inherit;
  }
  :global(.dark) .lx-rnd button {
    background: #24303e;
    color: #e0e6ee;
  }
  button:disabled {
    opacity: 0.5;
  }
  .lx-rnd-mini {
    padding: 0 8px;
    font-size: 0.9em;
  }
  .lx-rnd-principal {
    background: var(--rosa) !important;
    color: #fff !important;
    border-color: var(--rosa-osc) !important;
    box-shadow: 2px 2px 0 var(--rosa-osc);
  }
  .lx-rnd-crear {
    margin-left: auto;
    padding: 4px 18px;
    font-size: 21px;
  }

  @media (max-width: 720px) {
    .lx-rnd-editor {
      grid-template-columns: 1fr;
      min-height: 0;
    }
    .lx-rnd-menu {
      flex-direction: row;
      overflow-x: auto;
      padding: 0;
      border-right: 0;
      border-bottom: 3px solid var(--tinta);
    }
    .lx-rnd-menu button {
      flex: none;
      padding: 4px 10px 4px 22px;
    }
    .lx-rnd-inicio {
      flex-direction: column;
      align-items: flex-start;
    }
    .lx-rnd-crear {
      margin-left: 0;
      width: 100%;
    }
  }
</style>
