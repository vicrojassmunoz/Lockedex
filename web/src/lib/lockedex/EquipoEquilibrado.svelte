<script>
  // Construir equipo: tu equipo (o el que propone Lockedex) y, en vivo con cada cambio, a qué tipos pega,
  // qué recibe, las estadísticas, las amenazas y consejos con el cambio que los arregla
  import { onMount, getContext, tick } from 'svelte'
  import { partidaActiva, cargarRutas, resumirPartida } from './partida.js'
  import { prepararCandidatos, buscarEquipo, duelosContraJefe, motivos, analisisEquipo, consejosEquipo, deltaCambio, puntuar, permitido } from './equilibrar.js'
  import { calcularRiesgo } from './riesgo.js'
  import { tipos as tiposEs, habilidades as cargarHabs, movimientos as cargarMovs, norm } from './datos.js'
  import { COLOR_TIPO, RIESGO } from './colores.js'
  import { recorte } from './recorte.js'
  import { t, idioma, traducirNombre } from './idioma.js'
  import { equipoVisible, jefeVisible } from './spoilers.js'

  // aplicar(lugares): pone ese equipo en la run
  export let aplicar = () => {}

  const { close } = getContext('simple-modal')
  const es = idioma() === 'es'

  let estado = 'cargando'
  let datos = null // { candidatos, cap, jefe, reglas, notas, gen, parejas, conSav }
  let partida = null
  let tt = {}
  let habs = {}
  let movsEn = {} // nombre en inglés (el de la calculadora) → en español
  const movEs = (en) => (en ? (es ? movsEn[norm(en)] || en : en) : '')
  const nombreHab = (k) => {
    const h = habs?.[norm(k)]
    return h ? (es ? h.es : h.en) : k
  }
  let modo = 'general'
  let fijos = new Set()
  let equipo = [] // el que se está montando
  let mejor = null // el que propone Lockedex con los fijos
  let duelos = null
  let riesgoAhora = null
  let riesgoEquipo = null
  let calculando = false
  let hueco = null // índice del hueco que se cambia (-1: añadir), o null
  // Modo sin spoilers: contra un jefe oculto se calcula igual, pero sin nombrar a sus Pokémon (ni a él)
  $: equipoOculto = !!datos?.jefe && !equipoVisible(datos.jefe.valor, false, partida?.id)
  $: jefeOculto = !!datos?.jefe && !jefeVisible(datos.jefe.valor, false, partida?.id)

  const sprite = (m) => (m.imgId ? `/assets/img/pokemon/base-${m.imgId}.png` : '/assets/img/pokemon/base-201-question.png')
  const nombreTipo = (x) => (es ? tt[x] || x : x.charAt(0).toUpperCase() + x.slice(1))
  const abrev = (x) => nombreTipo(x).slice(0, 3).toUpperCase()
  const nombres = (lista) => lista.map((m) => m.nombre).join(', ')
  const nombreRival = (b, i) =>
    equipoOculto
      ? t(`Su Pokémon n.º ${i + 1}`, `Their Pokémon #${i + 1}`)
      : traducirNombre(
          String(b.name)
            .split('-')
            .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
            .join(' ')
        )
  const STATS = { hp: ['PS', 'HP'], atk: ['Ataque', 'Attack'], def: ['Defensa', 'Defense'], spa: ['At. Esp.', 'Sp. Atk'], spd: ['Def. Esp.', 'Sp. Def'], spe: ['Velocidad', 'Speed'] }
  const nombreStat = (k) => (es ? STATS[k][0] : STATS[k][1])
  const colorStat = (v) => (v >= 90 ? '#48a058' : v >= 65 ? '#d8a820' : '#d05050')

  $: actuales = datos ? datos.candidatos.filter((c) => c.enEquipo) : []
  $: entran = equipo.filter((m) => !m.enEquipo)
  $: salen = actuales.filter((m) => !equipo.includes(m))
  const ctx = () => ({ modo, gen: datos.gen, duelos, parejas: datos.parejas, candidatos: datos.candidatos })

  // En vivo: todo lo que se ve del equipo sale de aquí
  let an = null
  let consejos = []
  let chips = []
  $: if (datos && estado === 'listo') (equipo, modo, duelos, fijos, analizar())
  const analizar = () => {
    const c = ctx()
    an = analisisEquipo(equipo, c)
    consejos = consejosEquipo(equipo, c, { fijos })
    chips = motivos(equipo, c)
    pedirRiesgo()
  }
  // La propuesta de Lockedex (con los fijos): se recalcula al cambiar de modo o de fijos
  $: mejora = datos && mejor && equipo.length ? puntuar(mejor, ctx()) - puntuar(equipo, ctx()) : 0
  $: mismaPropuesta = mejor && mejor.length === equipo.length && mejor.every((m) => equipo.includes(m))

  onMount(async () => {
    try {
      partida = partidaActiva()
      if (!partida?.info) throw new Error('sin run')
      const rutas = await cargarRutas(partida.info.lid)
      const resumen = resumirPartida(partida, rutas)
      let movs
      ;[datos, tt, habs, movs] = await Promise.all([prepararCandidatos(partida, resumen), tiposEs(), cargarHabs(), cargarMovs()])
      for (const m of Object.values(movs || {})) if (m?.en) movsEn[norm(m.en)] = m.es || m.en
      if (!datos.candidatos.length) {
        estado = 'vacio'
        return
      }
      fijos = new Set()
      await proponer({ usar: !actuales.length })
      equipo = actuales.length ? [...actuales] : equipo
      estado = 'listo'
    } catch (e) {
      console.error('[equipo]', e)
      estado = 'error'
    }
  })

  const proponer = async ({ usar = false } = {}) => {
    calculando = true
    await new Promise((r) => setTimeout(r, 30))
    try {
      if (modo === 'jefe' && datos.jefe && !duelos)
        duelos = await duelosContraJefe(datos.jefe, datos.candidatos, { gen: datos.gen, cap: datos.cap, grupo: partida.info.grupo, random: datos.random })
      mejor = buscarEquipo(datos.candidatos, ctx(), fijos).equipo
      if (usar) equipo = [...mejor]
    } finally {
      calculando = false
    }
  }

  // Riesgo contra el jefe del equipo que se monta (y del tuyo de ahora, una vez)
  const comoRiesgo = (eq) =>
    eq.map((c) => ({ nombre: c.nombre, alias: c.alias, especie: c.especie, types: c.types, nivel: c.nivelCalc, movimientos: c.movimientos, naturaleza: c.naturaleza, habilidad: c.habilidad, ivs: c.ivs, evs: c.evs, objeto: c.objeto }))
  let pedido = 0
  let espera = null
  const pedirRiesgo = () => {
    clearTimeout(espera)
    if (modo !== 'jefe' || !datos?.jefe || !equipo.length) return (riesgoEquipo = null)
    const n = ++pedido
    espera = setTimeout(async () => {
      const args = { jefe: datos.jefe, gen: datos.gen, cap: datos.cap, grupo: partida.info.grupo, random: datos.random }
      if (!riesgoAhora && actuales.length) riesgoAhora = await calcularRiesgo({ ...args, equipo: comoRiesgo(actuales) })
      const r = await calcularRiesgo({ ...args, equipo: comoRiesgo(equipo) })
      if (n === pedido) riesgoEquipo = r
    }, 350)
  }

  const cambiarModo = async (m) => {
    if (m === modo || calculando) return
    modo = m
    await proponer()
  }
  const alternarFijo = async (m) => {
    if (calculando) return
    const n = new Set(fijos)
    if (n.has(m.lugar)) n.delete(m.lugar)
    else if (n.size < 6) n.add(m.lugar)
    fijos = n
    await proponer()
  }
  // Cambios a mano
  const abrirHueco = async (i) => {
    hueco = hueco === i ? null : i
    await tick()
    document.querySelector('.lx-eq-elegir')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  const poner = (c) => {
    if (hueco === null) return
    equipo = hueco < 0 || hueco >= equipo.length ? [...equipo, c] : equipo.map((m, j) => (j === hueco ? c : m))
    hueco = null
  }
  const quitar = (i) => {
    const m = equipo[i]
    equipo = equipo.filter((_, j) => j !== i)
    if (fijos.has(m.lugar)) {
      const n = new Set(fijos)
      n.delete(m.lugar)
      fijos = n
    }
    hueco = null
  }
  const probar = (c) => {
    if (!c?.entra) return
    equipo = c.sale ? equipo.map((m) => (m === c.sale ? c.entra : m)) : [...equipo, c.entra]
  }
  const usar = () => {
    aplicar(equipo.map((m) => m.lugar))
    close()
  }

  // Candidatos para el hueco que se cambia, de lo que más mejora a lo que menos
  $: opciones =
    datos && hueco !== null
      ? datos.candidatos
          .filter((c) => !equipo.includes(c) && permitido(hueco >= 0 ? equipo.filter((_, j) => j !== hueco) : equipo, c, ctx()))
          .map((c) => ({ c, d: deltaCambio(equipo, hueco, c, ctx()) }))
          .sort((a, b) => b.d - a.d)
      : []
  const ganaA = (c) => (duelos || []).filter((x) => (x.duelos[c.lugar]?.valor || 0) >= 2).length
  const flecha = (d) => (d >= 1.5 ? ['▲▲', 'lx-sube'] : d >= 0.3 ? ['▲', 'lx-sube'] : d > -0.3 ? ['=', ''] : d > -1.5 ? ['▼', 'lx-baja'] : ['▼▼', 'lx-baja'])

  const textoChip = (c) => {
    switch (c.clave) {
      case 'cubre':
        return t(`Cubre ${c.tipos.map(nombreTipo).join(', ')}`, `Covers ${c.tipos.map(nombreTipo).join(', ')}`)
      case 'resiste':
        return t(`Resiste ${c.tipos.map(nombreTipo).join(', ')}`, `Resists ${c.tipos.map(nombreTipo).join(', ')}`)
      case 'habilidad':
        return c.inmune
          ? t(`Inmune a ${c.tipos.map(nombreTipo).join(', ')} (${nombreHab(c.habilidad)})`, `Immune to ${c.tipos.map(nombreTipo).join(', ')} (${nombreHab(c.habilidad)})`)
          : t(`Aguanta ${c.tipos.map(nombreTipo).join(', ')} (${nombreHab(c.habilidad)})`, `Takes less ${c.tipos.map(nombreTipo).join(', ')} (${nombreHab(c.habilidad)})`)
      case 'rapido':
        return t('El más rápido', 'Fastest')
      case 'fuerte':
        return t('El más fuerte', 'Strongest')
      case 'mejorQue':
        return t(`Mejor que ${c.nombres.join(' y ')} (mismos tipos)`, `Better than ${c.nombres.join(' and ')} (same types)`)
      case 'gana':
        if (equipoOculto) return t(`Gana a ${c.nombres.length} de su equipo`, `Beats ${c.nombres.length} of their team`)
        return t(`Gana a ${c.nombres.map((n) => traducirNombre(n.charAt(0).toUpperCase() + n.slice(1))).join(', ')}`, `Beats ${c.nombres.join(', ')}`)
      case 'sinAtaques':
        return t('Sin ataques todavía', 'No attacks yet')
      default:
        return ''
    }
  }
  const textoNota = (n) => {
    if (n.clave === 'monotipo') return t(`Monotipo ${nombreTipo(n.tipo)}: solo cuentan los de ese tipo (${n.fuera} fuera).`, `Monotype ${n.tipo}: only that type counts (${n.fuera} left out).`)
    if (n.clave === 'nivel') return t(`Nivel máximo ${n.cap}: fuera ${n.nombres.join(', ')}.`, `Level cap ${n.cap}: ${n.nombres.join(', ')} left out.`)
    if (n.clave === 'wedlocke') return t('Wedlocke: nunca los dos de una pareja.', 'Wedlocke: never both partners.')
    return ''
  }
  const nombreRiesgo = (r) => (r ? RIESGO[r.nivel] : null)
  const mov = (a) => (es ? a.es : a.en) || a.clave
  const statDe = (clase) => (clase === 'physical' ? nombreStat('atk') : nombreStat('spa'))
  const claseTxt = (clase) => (clase === 'physical' ? t('físico', 'physical') : t('especial', 'special'))
  const luegoTxt = (l) => (l ? t(` Aprende ${mov(l)} (${l.potencia}) al Nv. ${l.nivel}.`, ` Learns ${mov(l)} (${l.potencia}) at Lv. ${l.nivel}.`) : '')
  const textoConsejo = (c) => {
    switch (c.clave) {
      case 'mejorCambio':
        return c.cambio.sale
          ? t(`Cambiar a ${c.cambio.sale.nombre} por ${c.cambio.entra.nombre} es lo que más mejora el equipo.`, `Swapping ${c.cambio.sale.nombre} for ${c.cambio.entra.nombre} improves the team the most.`)
          : t(`Meter a ${c.cambio.entra.nombre} es lo que más mejora el equipo.`, `Adding ${c.cambio.entra.nombre} improves the team the most.`)
      case 'debilidad':
        return t(
          `${c.debiles.length} débiles a ${nombreTipo(c.tipo)} (${nombres(c.debiles)})${an?.tipos.find((x) => x.tipo === c.tipo)?.resisten.length || an?.tipos.find((x) => x.tipo === c.tipo)?.inmunes.length ? '' : ' y nadie lo aguanta'}.`,
          `${c.debiles.length} weak to ${nombreTipo(c.tipo)} (${nombres(c.debiles)}).`
        )
      case 'sinRespuesta':
        return t(`Nadie le pega ni neutro a ${nombreTipo(c.tipo)}.`, `Nobody hits ${nombreTipo(c.tipo)} even neutrally.`)
      case 'sinGolpe':
        return t(`${c.m.nombre} tiene mucho ${statDe(c.clase)} (${c.m.stats[c.clase === 'physical' ? 'atk' : 'spa']}) y ningún ataque ${claseTxt(c.clase)}${datos.gen <= 3 ? ' (en la 3.ª gen lo decide el tipo del ataque)' : ''}.`, `${c.m.nombre} has high ${statDe(c.clase)} but no ${claseTxt(c.clase)} attack.`) + luegoTxt(c.luego)
      case 'golpeFlojo':
        return t(`${c.m.nombre} pega mejor con ${statDe(c.clase)} (${c.m.stats[c.clase === 'physical' ? 'atk' : 'spa']}), pero su mejor ataque ${claseTxt(c.clase)} es ${mov(c.mov)} (${c.mov.potencia}).`, `${c.m.nombre} hits harder with ${statDe(c.clase)}, but its best ${claseTxt(c.clase)} attack is ${mov(c.mov)} (${c.mov.potencia}).`) + luegoTxt(c.luego)
      case 'sinStab':
        return t(`${c.m.nombre} no tiene ataques de su tipo (${c.m.types.map(nombreTipo).join('/')}).`, `${c.m.nombre} has no attacks of its own type.`) + luegoTxt(c.luego)
      case 'sinEspeciales':
        return t('Nadie pega con Ataque Especial: un rival con mucha Defensa os aguanta a todos.', 'Nobody hits with Special Attack: a bulky physical wall stops you all.')
      case 'sinFisicos':
        return t('Nadie pega con Ataque físico: un rival con mucha Defensa Especial os aguanta a todos.', 'Nobody hits with Attack: a specially bulky foe stops you all.')
      case 'lento':
        return t('Equipo lento: nadie llega a 85 de Velocidad base, casi siempre te pegarán primero.', 'Slow team: nobody reaches 85 base Speed.')
      case 'nivelBajo':
        return t(`${c.m.nombre} va muy por detrás: Nv. ${c.m.nivel} frente a ${c.nivelMedio} de media.`, `${c.m.nombre} is far behind: Lv. ${c.m.nivel} vs ${c.nivelMedio} average.`)
      case 'sinAtaques':
        return t(`${c.m.nombre} no tiene ataques todavía.`, `${c.m.nombre} has no attacks yet.`)
      case 'rival':
        return t(`${nombreRival(c.rival, c.indice)} gana a ${c.pierden.length} de tu equipo.`, `${nombreRival(c.rival, c.indice)} beats ${c.pierden.length} of your team.`)
      case 'jefeDefensa':
        return t(
          `${c.n} de ${c.total} de su equipo pegan ${c.defensa === 'spd' ? 'especial' : 'físico'}, así que cuenta tu ${nombreStat(c.defensa)}: la del equipo es de ${c.media} de media${c.bajo ? `, por debajo de lo normal en tu Caja (${c.caja})` : ', bien'}.`,
          `${c.n} of their ${c.total} hit ${c.defensa === 'spd' ? 'special' : 'physical'}: your ${nombreStat(c.defensa)} is what counts. Your team averages ${c.media}${c.bajo ? `, below your box (${c.caja})` : ', good'}.`
        )
      case 'jefeFloja':
        return t(
          `${c.n} de ${c.total} de su equipo tienen floja la ${nombreStat(c.ataque === 'atk' ? 'def' : 'spd')}: pégales ${c.ataque === 'atk' ? 'físico' : 'especial'}. ${c.tuyos.length ? `Tus ${c.ataque === 'atk' ? 'físicos' : 'especiales'}: ${nombres(c.tuyos)}.` : `No llevas a nadie que pegue ${c.ataque === 'atk' ? 'físico' : 'especial'}.`}`,
          `${c.n} of their ${c.total} have a weak ${nombreStat(c.ataque === 'atk' ? 'def' : 'spd')}: hit them ${c.ataque === 'atk' ? 'physically' : 'specially'}.`
        )
      default:
        return ''
    }
  }
  const textoArreglo = (c) => {
    if (!c.cambio || c.clave === 'mejorCambio') return ''
    const quien = c.cambio.entra.nombre
    const por = c.cambio.sale ? t(` en lugar de ${c.cambio.sale.nombre}`, ` instead of ${c.cambio.sale.nombre}`) : ''
    switch (c.clave) {
      case 'debilidad':
        return t(`Lo aguanta ${quien}${por}.`, `${quien} resists it${por}.`)
      case 'sinRespuesta':
        return t(`${quien} le pega supereficaz${por}.`, `${quien} hits it super effectively${por}.`)
      case 'sinEspeciales':
      case 'sinFisicos':
        return t(`${quien} pega así${por}.`, `${quien} does${por}.`)
      case 'lento':
        return t(`${quien} es rápido${por}.`, `${quien} is fast${por}.`)
      case 'rival':
        return t(`${quien} le gana${por}.`, `${quien} beats it${por}.`)
      case 'jefeDefensa':
        return t(`${quien} lo aguanta mejor${por}.`, `${quien} takes it better${por}.`)
      case 'jefeFloja':
        return t(`${quien} pega así${por}.`, `${quien} does${por}.`)
      default:
        return ''
    }
  }
</script>

<section class="lx-eq" data-lx-original>
  <header>
    <h2>{t('Construir equipo', 'Team builder')}</h2>
    <button class="lx-eq-x" on:click={close} aria-label={t('Cerrar', 'Close')}>✕</button>
  </header>

  {#if estado === 'cargando'}
    <p class="lx-eq-msg">{t('Mirando tu Caja…', 'Looking at your box…')}</p>
  {:else if estado === 'vacio'}
    <p class="lx-eq-msg">{t('No hay Pokémon vivos que cumplan tus reglas en la Caja ni en el equipo.', 'No living Pokémon that meet your rules in the box or team.')}</p>
  {:else if estado === 'error'}
    <p class="lx-eq-msg">{t('No se pudo calcular el equipo de esta run.', 'Could not work out a team for this run.')}</p>
  {:else}
    <div class="lx-eq-barra">
      <div class="lx-eq-modos" role="tablist">
        <button role="tab" class:lx-sel={modo === 'general'} on:click={() => cambiarModo('general')}>{t('General', 'General')}</button>
        <button role="tab" class:lx-sel={modo === 'jefe'} disabled={!datos.jefe} on:click={() => cambiarModo('jefe')}>
          {datos.jefe ? (jefeOculto ? t('Contra el próximo jefe', 'Vs the next boss') : t(`Contra ${datos.jefe.name}`, `Vs ${datos.jefe.name}`)) : t('Sin próximo jefe', 'No next boss')}
        </button>
      </div>
      <div class="lx-eq-acciones">
        <button on:click={() => (equipo = [...mejor])} disabled={!mejor || mismaPropuesta || calculando}>{t('Proponer el mejor', 'Suggest the best')}</button>
        <button on:click={() => (equipo = [...actuales])} disabled={!actuales.length}>{t('Volver a mi equipo', 'Back to my team')}</button>
      </div>
    </div>
    <p class="lx-eq-notas">
      {t(`${datos.candidatos.length} Pokémon vivos`, `${datos.candidatos.length} living Pokémon`)} ·
      {datos.conSav
        ? t('con los movimientos, niveles y objetos de tu .sav', 'with your .sav moves, levels and items')
        : t(`sin .sav: con lo que aprenden por nivel hasta el Nv. ${datos.cap || 50}`, `no .sav: level-up moves up to Lv. ${datos.cap || 50}`)}
      · {t('toca «Cambiar» en cualquiera y todo se recalcula al momento', 'tap «Swap» on anyone and everything updates instantly')}
      {#each datos.notas as n}<br />{textoNota(n)}{/each}
    </p>

    {#if mejor && !mismaPropuesta && mejora >= 0.5 && !calculando}
      <p class="lx-eq-aviso">
        ★ {t('Lockedex lo mejoraría:', 'Lockedex would improve it:')}
        {#if mejor.filter((m) => !equipo.includes(m)).length}{t('mete a', 'add')} <b>{nombres(mejor.filter((m) => !equipo.includes(m)))}</b>{/if}{#if equipo.filter((m) => !mejor.includes(m)).length}{t(', saca a', ', drop')} <b>{nombres(equipo.filter((m) => !mejor.includes(m)))}</b>{/if}.
        <button on:click={() => (equipo = [...mejor])}>{t('Ver propuesta', 'See it')}</button>
      </p>
    {/if}

    <ol class="lx-eq-equipo" class:lx-eq-calculando={calculando}>
      {#each equipo as m, i (m.lugar)}
        <li class:lx-nuevo={!m.enEquipo} class:lx-cambiando={hueco === i}>
          <div class="lx-eq-cab">
            <img src={sprite(m)} alt="" use:recorte width="56" height="56" />
            <div>
              <b>{m.nombre}</b>
              <small>{[m.nivel ? `${t('Nv.', 'Lv.')} ${m.nivel}` : '', !m.enEquipo ? t('NUEVO', 'NEW') : ''].filter(Boolean).join(' · ')}</small>
              <span class="lx-eq-tipos">
                {#each m.types as x}<i style="background: {COLOR_TIPO[x]}">{nombreTipo(x)}</i>{/each}
              </span>
            </div>
          </div>
          <div class="lx-eq-mini-stats">
            {#each Object.keys(STATS) as k, j}
              <span title="{nombreStat(k)}: {m.base[k]}{m.stats ? ` · ${m.stats[k]} ${t('al nivel del combate', 'at battle level')}` : ''}">
                <b><i style="height: {Math.min(100, (m.base[k] / 160) * 100)}%; background: {colorStat(m.base[k])}" /></b>
                <small>{(es ? ['PS', 'At', 'Df', 'AE', 'DE', 'Ve'] : ['HP', 'At', 'Df', 'SA', 'SD', 'Sp'])[j]}</small>
              </span>
            {/each}
          </div>
          <ul class="lx-eq-chips">
            {#each chips[i] || [] as c}<li class="lx-c-{c.clave}">{textoChip(c)}</li>{/each}
          </ul>
          <div class="lx-eq-botones">
            <button class="lx-eq-fijar" class:lx-fijo={fijos.has(m.lugar)} on:click={() => alternarFijo(m)} title={t('Fijo: «Proponer el mejor» no lo cambia', 'Locked: «Suggest the best» keeps it')}>
              {fijos.has(m.lugar) ? t('FIJO', 'LOCKED') : t('Fijar', 'Lock')}
            </button>
            <button class="lx-eq-cambiar" on:click={() => abrirHueco(i)}>{hueco === i ? t('Cerrar', 'Close') : t('Cambiar', 'Swap')}</button>
          </div>
        </li>
      {/each}
      {#if equipo.length < 6}
        <li class="lx-eq-vacio" class:lx-cambiando={hueco === -1}>
          <button on:click={() => abrirHueco(-1)}>＋ {t('Añadir', 'Add')}</button>
        </li>
      {/if}
    </ol>
    {#if calculando}<p class="lx-eq-msg lx-eq-msg-mini">{t('Calculando…', 'Calculating…')}</p>{/if}

    {#if hueco !== null}
      <div class="lx-eq-elegir">
        <div class="lx-eq-elegir-cab">
          <b>{hueco >= 0 ? t(`Cambiar a ${equipo[hueco]?.nombre} por…`, `Swap ${equipo[hueco]?.nombre} for…`) : t('Añadir al equipo…', 'Add to the team…')}</b>
          <small>{t('▲ mejora el equipo · ▼ lo empeora', '▲ improves the team · ▼ makes it worse')}</small>
          {#if hueco >= 0}<button on:click={() => quitar(hueco)}>{t('Dejar el hueco vacío', 'Leave the slot empty')}</button>{/if}
          <button on:click={() => (hueco = null)} aria-label={t('Cerrar', 'Close')}>✕</button>
        </div>
        {#if opciones.length}
          <div class="lx-eq-opciones">
            {#each opciones as { c, d } (c.lugar)}
              <button on:click={() => poner(c)} title={t(`Puntuación del equipo: ${d >= 0 ? '+' : ''}${d.toFixed(1)}`, `Team score: ${d >= 0 ? '+' : ''}${d.toFixed(1)}`)}>
                <img src={sprite(c)} alt="" use:recorte width="36" height="36" />
                <span>
                  <b>{c.nombre}</b>
                  <small>{c.nivel ? `${t('Nv.', 'Lv.')} ${c.nivel} · ` : ''}{c.types.map(nombreTipo).join('/')}{modo === 'jefe' && duelos?.length ? t(` · gana a ${ganaA(c)}/${duelos.length}`, ` · beats ${ganaA(c)}/${duelos.length}`) : ''}</small>
                </span>
                <em class={flecha(d)[1]}>{flecha(d)[0]}</em>
              </button>
            {/each}
          </div>
        {:else}
          <p class="lx-eq-msg lx-eq-msg-mini">{t('No queda nadie más en la Caja.', 'Nobody else left in the box.')}</p>
        {/if}
      </div>
    {/if}

    {#if an && equipo.length}
      <section class="lx-eq-panel">
        <h3>{t('Tipos', 'Types')}</h3>
        <div class="lx-eq-rejilla-scroll">
          <table class="lx-eq-rejilla">
            <thead>
              <tr>
                <th />
                {#each an.tipos as x}<th class:lx-amenaza={an.amenazas.includes(x)}><i style="background: {COLOR_TIPO[x.tipo]}" title={nombreTipo(x.tipo)}>{abrev(x.tipo)}</i></th>{/each}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t('Le pegas', 'You hit')}</td>
                {#each an.tipos as x}
                  <td
                    class={x.pega >= 2 ? 'lx-bien' : x.pega >= 1 ? '' : 'lx-mal'}
                    title={x.quien ? `${x.quien.nombre}: ${mov(x.mov)} (×${x.pega})` : t('Nadie tiene ataques', 'No attacks')}>{x.pega >= 2 ? '×2' : x.pega >= 1 ? '·' : x.pega > 0 ? '½' : '0'}</td>
                {/each}
              </tr>
              <tr>
                <td>{t('Débiles', 'Weak')}</td>
                {#each an.tipos as x}
                  <td class={x.debiles.length >= 3 ? 'lx-mal lx-fuerte' : x.debiles.length ? 'lx-mal' : ''} title={nombres(x.debiles)}>{x.debiles.length || ''}</td>
                {/each}
              </tr>
              <tr>
                <td>{t('Lo aguantan', 'Resist')}</td>
                {#each an.tipos as x}
                  <td class={x.resisten.length + x.inmunes.length ? 'lx-bien' : ''} title={[...x.resisten, ...x.inmunes].map((m) => `${m.nombre}${x.inmunes.includes(m) ? ' (×0)' : ''}`).join(', ')}>
                    {x.resisten.length + x.inmunes.length || ''}{x.inmunes.length ? '•' : ''}
                  </td>
                {/each}
              </tr>
            </tbody>
          </table>
        </div>
        <small class="lx-eq-leyenda">{t('×2 supereficaz · «·» neutro · ½ poco eficaz · • alguien es inmune · columna roja: amenaza. Pasa el ratón para ver quién.', '×2 super effective · «·» neutral · ½ not very effective · • someone is immune · red column: threat. Hover to see who.')}</small>
      </section>

      <div class="lx-eq-dos">
        <section class="lx-eq-panel">
          <h3>{t('Estadísticas base del equipo', 'Team base stats')}</h3>
          <ul class="lx-eq-stats">
            {#each an.stats as s}
              <li class:lx-importa={modo === 'jefe' && an.jefe && (an.jefe.defensa === s.k || an.jefe.ataque === s.k)}>
                <span>{nombreStat(s.k)}</span>
                <span class="lx-eq-barra-stat" title={t(`Media del equipo ${s.media} · mediana de tu Caja ${s.caja}`, `Team average ${s.media} · box median ${s.caja}`)}>
                  <i style="width: {Math.min(100, (s.media / 150) * 100)}%; background: {colorStat(s.media)}" />
                  <u style="left: {Math.min(100, (s.caja / 150) * 100)}%" />
                </span>
                <b>{s.media}</b>
                <small>{s.mejor ? `${s.mejor.nombre} ${s.valor}` : ''}</small>
              </li>
            {/each}
          </ul>
          <p class="lx-eq-rol">
            {t('Físicos', 'Physical')}: <b>{nombres(an.fisicos) || t('nadie', 'nobody')}</b><br />
            {t('Especiales', 'Special')}: <b>{nombres(an.especiales) || t('nadie', 'nobody')}</b>
          </p>
          <small class="lx-eq-leyenda">{t('Barra: media del equipo · rayita: lo normal en tu Caja · a la derecha, el mejor en cada una (al nivel del combate).', 'Bar: team average · tick: your box median · right: the best one in each (at battle level).')}{modo === 'jefe' && an.jefe && (an.jefe.defensa || an.jefe.ataque) ? t(' En rojo, las que importan contra este jefe.', ' In red, the ones that matter against this boss.') : ''}</small>
        </section>

        <section class="lx-eq-panel">
          <h3>{t('Amenazas', 'Threats')}</h3>
          {#if !an.amenazas.length}
            <p class="lx-eq-ok">{t('Ningún tipo pilla a medio equipo sin que alguien lo aguante.', 'No type catches half the team without someone resisting it.')}</p>
          {/if}
          <ul class="lx-eq-amenazas">
            {#each an.amenazas as x}
              <li>
                <i style="background: {COLOR_TIPO[x.tipo]}">{nombreTipo(x.tipo)}</i>
                <span>{t(`débiles: ${nombres(x.debiles)}`, `weak: ${nombres(x.debiles)}`)}{x.resisten.length + x.inmunes.length ? t(` · lo aguanta ${nombres([...x.resisten, ...x.inmunes])}`, ` · resisted by ${nombres([...x.resisten, ...x.inmunes])}`) : t(' · nadie lo aguanta', ' · nobody resists it')}</span>
              </li>
            {/each}
          </ul>
        </section>
      </div>

      {#if modo === 'jefe' && an.rivales.length}
        <section class="lx-eq-panel">
          <h3>{jefeOculto ? t('Su equipo', 'Their team') : t(`El equipo de ${datos.jefe.name}`, `${datos.jefe.name}'s team`)}</h3>
          {#if an.jefe}
            <p class="lx-eq-resumen-jefe">
              {#if an.jefe.pegaEsp || an.jefe.pegaFis}
                {t(`Pegan especial ${an.jefe.pegaEsp} y físico ${an.jefe.pegaFis} de ${an.jefe.n}`, `${an.jefe.pegaEsp} hit special and ${an.jefe.pegaFis} physical of ${an.jefe.n}`)}{an.jefe.defensa ? t(`: aguanta con tu ${nombreStat(an.jefe.defensa)} (media ${an.jefe.tuyo[an.jefe.defensa]})`, `: tank with your ${nombreStat(an.jefe.defensa)} (avg ${an.jefe.tuyo[an.jefe.defensa]})`) : ''}.
              {/if}
              {#if an.jefe.flojaDef || an.jefe.flojaSpd}
                {t(`Flojos de Defensa ${an.jefe.flojaDef}, de Def. Esp. ${an.jefe.flojaSpd}`, `Weak Defense ${an.jefe.flojaDef}, weak Sp. Def ${an.jefe.flojaSpd}`)}{an.jefe.ataque ? t(`: pégales ${an.jefe.ataque === 'atk' ? 'físico' : 'especial'}`, `: hit them ${an.jefe.ataque === 'atk' ? 'physically' : 'specially'}`) : ''}.
              {/if}
            </p>
          {/if}
          <div class="lx-eq-rejilla-scroll">
            <table class="lx-eq-rivtabla">
              <thead>
                <tr>
                  <th />
                  <th>{t('Pega', 'Hits')}</th>
                  <th>{t('Aguanta', 'Bulk')}</th>
                  <th>{t('Te hace más daño', 'Hurts you most')}</th>
                  <th>{t('Tu mejor respuesta', 'Your best answer')}</th>
                </tr>
              </thead>
              <tbody>
                {#each an.rivales as r, i}
                  <tr class:lx-mal={r.pierden.length >= Math.ceil(equipo.length / 2)}>
                    <td>
                      <b>{nombreRival(r.jefe, i)}</b>
                      <small>{t(`gana a ${r.pierden.length} de ${equipo.length}`, `beats ${r.pierden.length} of ${equipo.length}`)}</small>
                    </td>
                    <td>
                      {#if r.pega && r.stats}
                        {r.pega === 'special' ? t('Especial', 'Special') : r.pega === 'physical' ? t('Físico', 'Physical') : t('Mixto', 'Mixed')}
                        <small>{r.pega === 'special' ? `${nombreStat('spa')} ${r.stats.spa}` : r.pega === 'physical' ? `${nombreStat('atk')} ${r.stats.atk}` : `${r.stats.atk} / ${r.stats.spa}`}</small>
                      {:else}—{/if}
                    </td>
                    <td>
                      {#if r.stats}
                        <span class:lx-floja={r.floja === 'def'}>{t('Def.', 'Def')} {r.stats.def}</span> ·
                        <span class:lx-floja={r.floja === 'spd'}>{t('Def. Esp.', 'Sp. Def')} {r.stats.spd}</span>
                        <small>{t('PS', 'HP')} {r.stats.hp} · {t('Vel.', 'Spe')} {r.stats.spe}</small>
                      {:else}—{/if}
                    </td>
                    <td>
                      {#if r.peor}
                        {r.peor.m.nombre}: {t('hasta', 'up to')} {Math.min(100, Math.round(r.peor.recibe * 100))} %
                        {#if r.peor.mov}<small>{movEs(r.peor.mov)}</small>{/if}
                      {:else}—{/if}
                    </td>
                    <td>
                      {#if r.respuesta}
                        {r.respuesta.nombre}
                        {#if r.duelo?.mejor}<small>{movEs(r.duelo.mejor)} · {r.duelo.tu === 1 ? t('de un golpe', 'one hit') : t(`${r.duelo.tu} golpes`, `${r.duelo.tu} hits`)}</small>{/if}
                      {:else}<span class="lx-floja">{t('nadie claro', 'nobody clear')}</span>{/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <small class="lx-eq-leyenda">{t('Sus estadísticas de verdad a su nivel; en rojo, su defensa floja. Daño con su mejor ataque contra cada uno de los tuyos (la calculadora usa el Ataque o el At. Esp. de quien pega y la Defensa o la Def. Esp. de quien recibe).', 'Their real stats at their level; in red, their weaker defense. Damage with their best move against each of yours (the calculator uses the attacker’s Atk or SpA and the defender’s Def or SpD).')}</small>
        </section>
      {/if}

      <section class="lx-eq-panel">
        <h3>{t('Consejos', 'Tips')}</h3>
        {#if !consejos.length}
          <p class="lx-eq-ok">{t('Nada que decir: el equipo está muy bien montado.', 'Nothing to say: the team is well built.')}</p>
        {/if}
        <ul class="lx-eq-consejos">
          {#each consejos as c}
            <li class="lx-tono-{c.tono}">
              <i>{c.tono === 'mal' ? '!' : c.tono === 'ojo' ? '?' : '★'}</i>
              <span>{textoConsejo(c)} {textoArreglo(c)}</span>
              {#if c.cambio}<button on:click={() => probar(c.cambio)}>{t('Probar', 'Try it')}</button>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <footer>
      <p>
        {#if modo === 'jefe' && riesgoEquipo}
          <span class="lx-eq-riesgo" style="--c: {nombreRiesgo(riesgoEquipo).color}">{t('Riesgo', 'Risk')}: {es ? nombreRiesgo(riesgoEquipo).es : nombreRiesgo(riesgoEquipo).en}</span>
          {#if riesgoAhora && riesgoAhora.nivel !== riesgoEquipo.nivel}<small>({t('ahora', 'now')}: {es ? nombreRiesgo(riesgoAhora).es : nombreRiesgo(riesgoAhora).en})</small>{/if}
        {/if}
        {#if !entran.length && !salen.length}
          {t('Es tu equipo de ahora.', 'This is your current team.')}
        {:else}
          {#if salen.length}{t('Sale', 'Out:')} <b>{nombres(salen)}</b>{#if entran.length}{t(', entra', '; in:')} {/if}{:else}{t('Entra', 'In:')} {/if}
          {#if entran.length}<b>{nombres(entran)}</b>{/if}.
        {/if}
      </p>
      <button class="lx-eq-aplicar" disabled={!equipo.length || (!entran.length && !salen.length)} on:click={usar}>{t('Usar este equipo', 'Use this team')}</button>
    </footer>
  {/if}
</section>

<style>
  .lx-eq {
    width: min(1000px, calc(100vw - 32px));
    max-height: calc(100vh - 64px - var(--lx-barra));
    overflow-y: auto;
    background: #f8f8f0;
    color: #303840;
    border: 4px solid #283850;
    border-radius: 12px;
    box-shadow: 6px 6px 0 rgba(0, 0, 0, 0.4);
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 12px;
  }
  :global(.dark) .lx-eq {
    background: #1c2430;
    color: #e0e6ee;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 14px;
    background: #d04848;
    color: #fff;
  }
  h2 {
    font-size: 24px;
    line-height: 24px;
    text-shadow: 2px 2px 0 #702020;
  }
  .lx-eq-x {
    font-size: 18px;
    padding: 0 6px;
  }
  .lx-eq-msg {
    padding: 24px 14px;
    text-align: center;
    color: #8890a0;
  }
  .lx-eq-msg-mini {
    padding: 0 14px 6px;
  }
  .lx-eq-barra {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
    padding: 10px 14px 0;
  }
  .lx-eq-modos,
  .lx-eq-acciones {
    display: flex;
    gap: 6px;
  }
  .lx-eq-modos button,
  .lx-eq-acciones button,
  .lx-eq-botones button,
  .lx-eq-elegir-cab button,
  .lx-eq-aviso button,
  .lx-eq-consejos button {
    padding: 2px 10px;
    border: 2px solid #283850;
    border-radius: 4px;
    background: #fff;
    color: #283850;
  }
  :global(.dark) .lx-eq-modos button,
  :global(.dark) .lx-eq-acciones button,
  :global(.dark) .lx-eq-botones button,
  :global(.dark) .lx-eq-elegir-cab button,
  :global(.dark) .lx-eq-aviso button,
  :global(.dark) .lx-eq-consejos button {
    background: #24303e;
    color: #e0e6ee;
    border-color: #8090a8;
  }
  .lx-eq-modos button.lx-sel {
    background: #d04848;
    border-color: #702020;
    color: #fff;
  }
  button:disabled {
    opacity: 0.5;
  }
  .lx-eq-notas {
    padding: 6px 14px 0;
    color: #707880;
    line-height: 16px;
  }
  .lx-eq-cab img,
  .lx-eq-opciones img {
    image-rendering: pixelated;
  }
  .lx-fijo {
    background: #f8d048 !important;
    border-color: #a87818 !important;
    color: #403000 !important;
  }
  .lx-eq-equipo {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px;
    padding: 10px 14px;
    transition: opacity 0.2s;
  }
  .lx-eq-calculando {
    opacity: 0.45;
  }
  .lx-eq-equipo > li {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px 8px;
    background: #fff;
    border: 2px solid #c8d0d8;
    border-radius: 6px;
  }
  :global(.dark) .lx-eq-equipo > li {
    background: #24303e;
    border-color: #34404e;
  }
  .lx-eq-equipo > li.lx-nuevo {
    border-color: #48a058;
    box-shadow: inset 0 0 0 1px #48a058;
  }
  .lx-eq-cab {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lx-eq-cab div {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .lx-eq-cab b {
    font-weight: normal;
    font-size: 16px;
    line-height: 18px;
  }
  .lx-eq-cab small {
    color: #707880;
  }
  .lx-nuevo .lx-eq-cab small {
    color: #2f8040;
  }
  .lx-eq-tipos {
    display: flex;
    gap: 2px;
    margin-top: 2px;
  }
  .lx-eq-tipos i {
    font-style: normal;
    padding: 0 4px;
    color: #fff;
    border-radius: 3px;
    text-shadow: 1px 1px 0 rgba(0, 0, 0, 0.35);
  }
  .lx-eq-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }
  .lx-eq-chips li {
    padding: 0 5px;
    border-radius: 3px;
    background: #e8eef8;
    color: #284878;
  }
  :global(.dark) .lx-eq-chips li {
    background: #2c3a52;
    color: #c8d8f0;
  }
  .lx-eq-chips .lx-c-habilidad {
    background: #f0e8fb;
    color: #5a2e8c;
  }
  .lx-eq-chips .lx-c-gana {
    background: #e0f4e4;
    color: #206030;
  }
  .lx-eq-chips .lx-c-sinAtaques {
    background: #fbe4e4;
    color: #902020;
  }
  .lx-eq-riesgo {
    padding: 0 6px;
    border-radius: 3px;
    background: var(--c);
    color: #202020;
  }
  footer {
    position: sticky;
    bottom: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px 10px;
    background: inherit;
    border-top: 2px solid #d8dee6;
  }
  footer p {
    flex: 1;
    line-height: 16px;
  }
  footer b {
    font-weight: normal;
    color: #d04848;
  }
  .lx-eq-aplicar {
    padding: 4px 14px;
    color: #fff;
    background: #d04848;
    box-shadow: inset 0 -2px 0 #702020;
    clip-path: polygon(2px 0, calc(100% - 2px) 0, 100% 2px, 100% calc(100% - 2px), calc(100% - 2px) 100%, 2px 100%, 0 calc(100% - 2px), 0 2px);
  }
  .lx-eq-aplicar:hover {
    background: #e05858;
  }

  /* --- Constructor en vivo --- */
  .lx-eq-aviso {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    margin: 8px 14px 0;
    padding: 4px 8px;
    background: #fff4c8;
    border: 2px solid #d8a820;
    border-radius: 4px;
    color: #504000;
  }
  :global(.dark) .lx-eq-aviso {
    background: #3a3418;
    color: #f0e0a0;
  }
  .lx-eq-aviso b {
    font-weight: normal;
    color: #a04010;
  }
  .lx-eq-aviso button {
    margin-left: auto;
  }
  .lx-eq-equipo > li.lx-cambiando {
    border-color: #d04848;
    box-shadow: inset 0 0 0 1px #d04848;
  }
  .lx-eq-vacio {
    align-items: center;
    justify-content: center;
    min-height: 120px;
    border-style: dashed !important;
  }
  .lx-eq-vacio button {
    padding: 8px 16px;
    font-size: 14px;
    color: #707880;
  }
  .lx-eq-mini-stats {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 3px;
  }
  .lx-eq-mini-stats span {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 1px;
    cursor: default;
  }
  .lx-eq-mini-stats b {
    position: relative;
    height: 20px;
    background: #e8ecf0;
    border: 1px solid #d0d6dc;
  }
  :global(.dark) .lx-eq-mini-stats b {
    background: #18202a;
    border-color: #34404e;
  }
  .lx-eq-mini-stats i {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
  }
  .lx-eq-mini-stats small {
    font-size: 9px;
    line-height: 9px;
    text-align: center;
    color: #8890a0;
  }
  .lx-eq-botones {
    display: flex;
    gap: 4px;
    margin-top: auto;
  }
  .lx-eq-botones button {
    padding: 0 8px;
    font-size: 11px;
  }
  .lx-eq-cambiar {
    margin-left: auto;
  }
  .lx-eq-elegir {
    margin: 0 14px 10px;
    padding: 8px;
    border: 2px solid #d04848;
    border-radius: 6px;
    background: #fff;
  }
  :global(.dark) .lx-eq-elegir {
    background: #24303e;
  }
  .lx-eq-elegir-cab {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    margin-bottom: 6px;
  }
  .lx-eq-elegir-cab b {
    font-weight: normal;
    font-size: 15px;
  }
  .lx-eq-elegir-cab small {
    color: #707880;
    margin-right: auto;
  }
  .lx-eq-opciones {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 4px;
    max-height: 260px;
    overflow-y: auto;
  }
  .lx-eq-opciones button {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px 2px 2px;
    text-align: left;
    border: 2px solid #c8d0d8;
    border-radius: 4px;
  }
  .lx-eq-opciones button:hover {
    border-color: #283850;
    background: #f0f4f8;
  }
  :global(.dark) .lx-eq-opciones button {
    border-color: #34404e;
  }
  :global(.dark) .lx-eq-opciones button:hover {
    background: #2c3a4a;
  }
  .lx-eq-opciones span {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
  }
  .lx-eq-opciones b {
    font-weight: normal;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lx-eq-opciones small {
    color: #707880;
  }
  .lx-eq-opciones em {
    font-style: normal;
    font-size: 13px;
    color: #8890a0;
  }
  .lx-sube {
    color: #2f8040 !important;
  }
  .lx-baja {
    color: #c03030 !important;
  }
  .lx-eq-panel {
    margin: 0 14px 10px;
    padding: 8px 10px;
    background: #fff;
    border: 2px solid #c8d0d8;
    border-radius: 6px;
  }
  :global(.dark) .lx-eq-panel {
    background: #24303e;
    border-color: #34404e;
  }
  .lx-eq-panel h3 {
    margin-bottom: 6px;
    font-size: 15px;
    color: #d04848;
  }
  .lx-eq-panel h4 {
    margin: 8px 0 4px;
    font-size: 13px;
    color: #707880;
  }
  .lx-eq-leyenda {
    display: block;
    margin-top: 4px;
    color: #8890a0;
    font-size: 10px;
    line-height: 13px;
  }
  .lx-eq-ok {
    color: #2f8040;
  }
  .lx-eq-rejilla-scroll {
    overflow-x: auto;
  }
  .lx-eq-rejilla {
    border-collapse: separate;
    border-spacing: 2px;
    width: 100%;
  }
  .lx-eq-rejilla th {
    padding: 0;
  }
  .lx-eq-rejilla th i {
    display: block;
    padding: 1px 0;
    font-style: normal;
    font-size: 10px;
    color: #fff;
    text-align: center;
    border-radius: 2px;
    text-shadow: 1px 1px 0 rgba(0, 0, 0, 0.35);
  }
  .lx-eq-rejilla th.lx-amenaza i {
    box-shadow: 0 0 0 2px #d04848;
  }
  .lx-eq-rejilla td {
    min-width: 30px;
    padding: 1px 0;
    text-align: center;
    background: #f0f2f4;
    border-radius: 2px;
    color: #8890a0;
    cursor: default;
  }
  :global(.dark) .lx-eq-rejilla td {
    background: #1c2430;
  }
  .lx-eq-rejilla td:first-child {
    min-width: 72px;
    padding-right: 6px;
    text-align: right;
    background: none;
    white-space: nowrap;
  }
  .lx-eq-rejilla td.lx-bien {
    background: #d8f0dc;
    color: #206030;
  }
  .lx-eq-rejilla td.lx-mal {
    background: #fbe0e0;
    color: #a02020;
  }
  .lx-eq-rejilla td.lx-fuerte {
    background: #e05050;
    color: #fff;
  }
  :global(.dark) .lx-eq-rejilla td.lx-bien {
    background: #1f4028;
    color: #a8e0b0;
  }
  :global(.dark) .lx-eq-rejilla td.lx-mal {
    background: #4a2020;
    color: #f0b0b0;
  }
  .lx-eq-dos {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  }
  .lx-eq-dos > .lx-eq-panel:first-child {
    margin-right: 5px;
  }
  .lx-eq-dos > .lx-eq-panel:last-child {
    margin-left: 5px;
  }
  .lx-eq-stats li {
    display: grid;
    grid-template-columns: 70px 1fr 28px 110px;
    align-items: center;
    gap: 6px;
    line-height: 16px;
  }
  .lx-eq-stats small {
    color: #707880;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lx-eq-stats b {
    font-weight: normal;
    text-align: right;
  }
  .lx-eq-barra-stat {
    position: relative;
    height: 8px;
    background: #e8ecf0;
    border: 1px solid #c8d0d8;
  }
  :global(.dark) .lx-eq-barra-stat {
    background: #18202a;
    border-color: #34404e;
  }
  .lx-eq-barra-stat i {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
  }
  .lx-eq-barra-stat u {
    position: absolute;
    top: -3px;
    bottom: -3px;
    width: 2px;
    background: #283850;
  }
  :global(.dark) .lx-eq-barra-stat u {
    background: #e0e6ee;
  }
  .lx-eq-rol {
    margin-top: 6px;
    line-height: 16px;
    color: #707880;
  }
  .lx-eq-rol b {
    font-weight: normal;
    color: inherit;
  }
  :global(.lx-eq) .lx-eq-rol b {
    color: #303840;
  }
  :global(.dark) .lx-eq-rol b {
    color: #e0e6ee;
  }
  .lx-eq-amenazas li {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 2px 0;
    line-height: 15px;
  }
  .lx-eq-amenazas i {
    flex: none;
    padding: 0 4px;
    font-style: normal;
    color: #fff;
    border-radius: 3px;
    text-shadow: 1px 1px 0 rgba(0, 0, 0, 0.35);
  }
  .lx-eq-consejos li {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 3px 0;
    line-height: 15px;
    border-bottom: 1px dashed #d8dee6;
  }
  :global(.dark) .lx-eq-consejos li {
    border-color: #34404e;
  }
  .lx-eq-consejos li:last-child {
    border-bottom: 0;
  }
  .lx-eq-consejos i {
    flex: none;
    width: 16px;
    height: 16px;
    line-height: 16px;
    text-align: center;
    font-style: normal;
    color: #fff;
    border-radius: 3px;
  }
  .lx-eq-consejos span {
    flex: 1;
  }
  .lx-eq-consejos button {
    flex: none;
    padding: 0 8px;
    font-size: 11px;
  }
  .lx-tono-mal i {
    background: #d04848;
  }
  .lx-tono-ojo i {
    background: #d8a820;
  }
  .lx-tono-bien i {
    background: #48a058;
  }
  .lx-eq-riesgo {
    margin-right: 6px;
  }
  :global(.dark) footer {
    border-top-color: #34404e;
  }
  .lx-eq-stats li.lx-importa span:first-child {
    color: #d04848;
  }
  .lx-eq-stats li.lx-importa span:first-child::after {
    content: ' ◂';
  }
  .lx-eq-resumen-jefe {
    margin-bottom: 6px;
    line-height: 16px;
  }
  .lx-eq-rivtabla {
    width: 100%;
    border-collapse: collapse;
  }
  .lx-eq-rivtabla th {
    padding: 2px 6px;
    text-align: left;
    font-weight: normal;
    color: #707880;
    border-bottom: 2px solid #d8dee6;
  }
  .lx-eq-rivtabla td {
    padding: 3px 6px;
    vertical-align: top;
    line-height: 15px;
    border-bottom: 1px dashed #d8dee6;
  }
  :global(.dark) .lx-eq-rivtabla th,
  :global(.dark) .lx-eq-rivtabla td {
    border-color: #34404e;
  }
  .lx-eq-rivtabla td small {
    display: block;
    color: #8890a0;
  }
  .lx-eq-rivtabla td b {
    font-weight: normal;
  }
  .lx-eq-rivtabla tr.lx-mal td:first-child b {
    color: #c03030;
  }
  .lx-floja {
    color: #c03030;
  }
  footer small {
    margin-right: 8px;
    color: #707880;
  }
</style>
