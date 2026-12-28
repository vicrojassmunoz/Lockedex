<script>
  // Ruleta por medalla: tras cada gimnasio sale un premio (ruleta.js) y desde aquí se cobra, escribiéndolo en la
  // partida del emulador (ruletaSav.js). Las medallas que ya tenías al activar la regla no cuentan.
  import { onDestroy } from 'svelte'
  import { leerReglas } from './reglas.js'
  import { leerPartida } from './partida.js'
  import { devolverCaido } from './derrotas.js'
  import { getGameStore } from '$lib/store'
  import { crearAzar } from './random/azar.js'
  import { PREMIOS, RAREZAS, premio, posibles, sortear, leerRuleta, guardarRuleta, nuevaRuleta } from './ruleta.js'
  import { juegoSavDe, abrirSav, datosRuleta, darObjeto, cambiarPokemon, darHuevo } from './ruletaSav.js'
  import { cargar } from './datos.js'
  import { t, traducirNombre } from './idioma.js'

  export let id = ''
  export let datos = {}

  let estado = null
  let abierto = null // número de medalla del premio que se está cobrando
  let extra = null // datos del juego (datosRuleta)
  let pokemon = [] // los del .sav
  let naturalezas = []
  let elegido = '' // pv del Pokémon
  let valor = '' // objeto, MT, naturaleza, habilidad o movimiento
  let hueco = 0
  let busca = '' // lo escrito en el buscador de objetos y MT
  let stats = []
  let caido = ''
  let ocupado = false
  let error = ''
  let aviso = ''
  let girando = null // { medalla, id } mientras gira
  let temporizador

  const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  // busca en el nombre que se ve y también en el otro idioma
  const filtrar = (lista, texto) => lista.filter((o) => sinTildes(`${o.nombre} ${o.otro}`).includes(sinTildes(texto.trim())))

  const STATS = [
    ['hp', 'PS', 'HP'],
    ['atk', 'Ataque', 'Attack'],
    ['def', 'Defensa', 'Defense'],
    ['spa', 'At. Esp.', 'Sp. Atk'],
    ['spd', 'Def. Esp.', 'Sp. Def'],
    ['spe', 'Velocidad', 'Speed']
  ]

  $: reglas = id && datos ? leerReglas(id) : {}
  $: activa = !!reglas.ruleta
  $: juegoSav = id ? juegoSavDe(leerPartida(id)) : null
  $: lideres = (Array.isArray(datos?.__teams) ? datos.__teams : []).filter((e) => e?.group === 'gym-leader')
  // Solo con los datos de la run ya cargados (si no, todas las medallas parecerían nuevas)
  $: cargados = datos && Object.keys(datos).some((k) => !k.startsWith('__'))
  $: if (activa && id && cargados) revisar(lideres)
  $: pendientes = (estado?.premios || []).filter((p) => !p.hecho)
  $: cobrados = (estado?.premios || []).filter((p) => p.hecho)
  $: caidos = Object.entries(datos || {})
    .filter(([k, e]) => !k.startsWith('__') && e?.pokemon && +e.status === 5)
    .map(([lugar, e]) => ({ lugar, ...e }))

  const revisar = () => {
    let e = leerRuleta(id)
    if (!e) {
      e = nuevaRuleta(lideres.map((l) => String(l.id)))
      guardarRuleta(id, e)
    }
    let ultimo = null
    for (const l of lideres) {
      if (e.vistos.includes(String(l.id))) continue
      const medalla = e.vistos.length + 1
      const sale = sortear({
        semilla: e.semilla,
        medalla,
        historial: e.premios.map((p) => p.premio),
        disponibles: posibles(juegoSav),
        excluidos: e.excluidos,
        cruel: !!reglas.ruletaCruel
      })
      e.vistos.push(String(l.id))
      e.premios.push({ jefe: String(l.id), nombre: l.name || l.id, medalla, premio: sale, fecha: Date.now(), hecho: null })
      ultimo = { medalla, id: sale }
    }
    if (ultimo) {
      guardarRuleta(id, e)
      girar(ultimo)
    }
    estado = e
  }

  const girar = ({ medalla, id: final }) => {
    if (typeof window === 'undefined') return
    const ruedan = PREMIOS.filter((p) => p.rareza !== 'cruel' || reglas.ruletaCruel).map((p) => p.id)
    const vueltas = ruedan.length * 2 + ruedan.indexOf(final)
    let i = 0
    clearTimeout(temporizador)
    const paso = () => {
      if (i >= vueltas) {
        girando = null
        return
      }
      girando = { medalla, id: ruedan[i % ruedan.length] }
      i++
      temporizador = setTimeout(paso, 50 + (i / vueltas) ** 3 * 280)
    }
    paso()
  }
  onDestroy(() => clearTimeout(temporizador))

  const limpiar = () => {
    elegido = valor = caido = busca = ''
    hueco = 0
    stats = []
    error = ''
  }

  const abrir = async (p) => {
    limpiar()
    aviso = ''
    if (abierto === p.medalla) return (abierto = null)
    abierto = p.medalla
    extra = null
    if (!juegoSav) return
    ocupado = true
    try {
      extra = await datosRuleta(id)
      naturalezas = await cargar('naturalezas.json')
      if (['naturaleza', 'habilidad', 'movimiento', 'ivs', 'variocolor', 'revivir', 'cruelNaturaleza', 'cruelObjeto'].includes(p.premio)) {
        const { sav } = await abrirSav(id)
        pokemon = [...sav.equipo.map((x) => ({ ...x, enEquipo: true })), ...sav.cajas]
      }
    } catch (e) {
      error = String(e?.message || e)
      extra = null
    } finally {
      ocupado = false
    }
  }

  const nombrePk = (x) => `${x.mote || traducirNombre(x.especie)} · ${t('Nv.', 'Lv.')} ${x.nivel ?? '?'}${x.enEquipo ? '' : ` (${t('caja', 'box')} ${x.caja})`}`
  const nombreNat = (n) => {
    const x = Array.isArray(naturalezas) ? naturalezas.find((y) => y.id === n || y.en?.toLowerCase() === n) : naturalezas?.[n]
    return x ? t(x.es, x.en) : n
  }

  $: mon = pokemon.find((x) => String(x.pv) === String(elegido)) || null
  $: elegibles = (() => {
    const p = estado?.premios.find((x) => x.medalla === abierto)?.premio
    if (p === 'variocolor') return pokemon.filter((x) => !x.variocolor && x.numero !== 201)
    if (p === 'naturaleza') return pokemon.filter((x) => x.numero !== 201)
    if (p === 'habilidad' && extra) return pokemon.filter((x) => extra.otrasHabilidades(x).length)
    if (p === 'movimiento' && extra) return pokemon.filter((x) => extra.huevoMovs(x).some((m) => !x.movimientos.includes(m)))
    return pokemon
  })()
  // las tres naturalezas que se ofrecen salen de la semilla: cerrar y volver a abrir no las cambia
  const tresNaturalezas = (x) => {
    const otras = crearAzar(`${estado.semilla}|${abierto}|${x.pv}`).barajar(Array.from({ length: 25 }, (_, i) => i))
    return otras.filter((n) => n !== x.pv % 25).slice(0, 3)
  }
  $: revivibles = caidos.filter((c) => c.pv !== undefined && pokemon.some((x) => x.pv === c.pv && x.otid === c.otid))

  const marcarHecho = (p, texto, mas = {}) => {
    estado = { ...estado, premios: estado.premios.map((x) => (x.medalla === p.medalla ? { ...x, hecho: { texto, fecha: Date.now(), ...mas } } : x)) }
    guardarRuleta(id, estado)
    abierto = null
    limpiar()
  }

  const hacer = async (p, accion) => {
    if (ocupado) return
    ocupado = true
    error = aviso = ''
    try {
      // un texto, o { texto, …lo que haya que recordar del premio }
      const hecho = await accion()
      const { texto, ...mas } = typeof hecho === 'string' ? { texto: hecho } : hecho
      marcarHecho(p, texto, mas)
      aviso = t(
        `¡Hecho! ${texto}. Si el juego está abierto, cárgalo desde la partida guardada (no desde un estado rápido).`,
        `Done! ${texto}. If the game is open, load it from the in-game save (not a save state).`
      )
    } catch (e) {
      error = String(e?.message || e)
    } finally {
      ocupado = false
    }
  }

  const cobrar = (p) =>
    hacer(p, async () => {
      if (p.premio === 'objeto' || p.premio === 'mt') {
        const o = (p.premio === 'mt' ? extra.mt : extra.objetos).find((x) => x.id === +valor)
        await darObjeto(id, o.id, 1)
        return `${o.nombre} → ${extra.gen === 3 ? t('PC (objetos)', 'PC (items)') : t('mochila', 'bag')}`
      }
      if (p.premio === 'huevo' || p.premio === 'huevoLegendario') {
        const h = await darHuevo(id, extra, p.premio === 'huevoLegendario')
        const texto = t(`Huevo en la caja ${h.caja} (cuando nazca y guardes, la app te ofrece añadirlo a la run)`, `Egg in box ${h.caja} (once it hatches and you save, the app offers to add it to your run)`)
        return { texto, especie: h.especie }
      }
      if (p.premio === 'naturaleza') {
        await cambiarPokemon(id, mon, { naturaleza: +valor }, extra)
        return `${nombrePk(mon)}: ${nombreNat(extra.tablas.naturalezas[+valor])}`
      }
      if (p.premio === 'habilidad') {
        const h = extra.habilidades(mon).find((x) => x.slot === +valor)
        await cambiarPokemon(id, mon, extra.gen === 3 ? { habilidadSlot: h.slot } : { habilidad: h.numero }, extra)
        return `${nombrePk(mon)}: ${h.nombre}`
      }
      if (p.premio === 'movimiento') {
        const mov = +valor
        await cambiarPokemon(id, mon, { movimiento: { hueco: +hueco, id: mov, pp: extra.pp(mov) } }, extra)
        return `${nombrePk(mon)}: ${extra.nombreMov(mov)}`
      }
      if (p.premio === 'ivs') {
        await cambiarPokemon(id, mon, { perfectos: stats }, extra)
        return `${nombrePk(mon)}: ${stats.map((k) => t(...STATS.find((s) => s[0] === k).slice(1))).join(' + ')} 31`
      }
      if (p.premio === 'variocolor') {
        await cambiarPokemon(id, mon, { variocolor: true }, extra)
        return `${nombrePk(mon)} ✦`
      }
      if (p.premio === 'revivir') {
        const c = revivibles.find((x) => x.lugar === caido)
        const s = pokemon.find((x) => x.pv === c.pv && x.otid === c.otid)
        // en el equipo hay que curarlo, o la sincronización lo daría por caído otra vez
        if (s.enEquipo) await cambiarPokemon(id, s, { curar: true }, extra)
        devolverCaido(c.lugar, getGameStore(id))
        return t(`${nombrePk(s)} revive`, `${nombrePk(s)} is revived`)
      }
      // los crueles eligen solos, con la semilla
      const azar = crearAzar(`${estado.semilla}|${p.medalla}|cruel`)
      const equipo = pokemon.filter((x) => x.enEquipo && (p.premio === 'cruelObjeto' ? x.objeto : x.numero !== 201))
      if (!equipo.length) return t('Te libras: no hay a quién quitarle nada', 'You are spared: nobody to take it from')
      const victima = azar.elegir(equipo)
      if (p.premio === 'cruelObjeto') {
        await cambiarPokemon(id, victima, { quitarObjeto: true }, extra)
        return t(`${nombrePk(victima)} pierde su objeto`, `${nombrePk(victima)} loses its item`)
      }
      const naturaleza = (victima.pv % 25 + 1 + azar.entero(24)) % 25
      await cambiarPokemon(id, victima, { naturaleza }, extra)
      return `${nombrePk(victima)}: ${nombreNat(extra.tablas.naturalezas[naturaleza])}`
    })

  const aMano = (p) => {
    if (confirm(t('¿Darlo por cobrado sin tocar la partida?', 'Mark it as claimed without touching the save?'))) marcarHecho(p, t('Aplicado a mano', 'Applied by hand'))
  }
  const excluir = (premioId) => {
    const fuera = estado.excluidos.includes(premioId) ? estado.excluidos.filter((x) => x !== premioId) : [...estado.excluidos, premioId]
    estado = { ...estado, excluidos: fuera }
    guardarRuleta(id, estado)
  }

  $: listo = (() => {
    const p = estado?.premios.find((x) => x.medalla === abierto)?.premio
    if (!extra) return false
    if (p === 'objeto' || p === 'mt') return valor !== ''
    if (p === 'huevo' || p === 'huevoLegendario' || p?.startsWith('cruel')) return true
    if (p === 'naturaleza' || p === 'habilidad' || p === 'movimiento') return !!mon && valor !== ''
    if (p === 'ivs') return !!mon && stats.length === 2
    if (p === 'variocolor') return !!mon
    return !!caido
  })()
</script>

{#if activa && estado}
  <section class="lx-ruleta" data-lx-original>
    <header>★ {t('RULETA POR MEDALLA', 'BADGE WHEEL')}</header>

    {#if girando}
      <p class="lx-rul-gira" style="--c: {RAREZAS[premio(girando.id).rareza].color}">{t(premio(girando.id).es, premio(girando.id).en)}</p>
    {:else}
      {#if !estado.premios.length}
        <p>{t('El próximo gimnasio que venzas tira la ruleta.', 'The next gym you beat spins the wheel.')}</p>
      {/if}
      <!-- el premio sin cobrar no caduca: dicho aquí para que no parezca que hay que gastarlo ya -->
      {#if pendientes.length}
        <h3>{t(`Premios guardados (${pendientes.length})`, `Saved prizes (${pendientes.length})`)}</h3>
        <p>{t('Cóbralos cuando quieras: no caducan.', 'Claim them whenever you like: they never expire.')}</p>
      {/if}
      {#each pendientes as p (p.medalla)}
        {@const x = premio(p.premio)}
        <article style="--c: {RAREZAS[x.rareza].color}">
          <button class="lx-rul-premio" on:click={() => abrir(p)}>
            <small>{t(`Medalla ${p.medalla}`, `Badge ${p.medalla}`)} · {t(RAREZAS[x.rareza].es, RAREZAS[x.rareza].en)}</small>
            <b>{t(x.es, x.en)}</b>
          </button>
          {#if abierto === p.medalla}
            <div class="lx-rul-cobro">
              {#if !juegoSav}
                <p>{t('En este juego Lockedex no escribe la partida: aplícalo tú y márcalo.', 'Lockedex does not write saves for this game: apply it yourself and mark it.')}</p>
              {:else if extra}
                <p>{t('Antes: guarda en el juego y ciérralo o vuelve al menú.', 'First: save in the game and close it or go back to the menu.')}</p>
                {#if p.premio === 'objeto' || p.premio === 'mt'}
                  {@const todos = p.premio === 'mt' ? extra.mt : extra.objetos}
                  {@const vistos = filtrar(todos, busca)}
                  <input type="search" bind:value={busca} placeholder={p.premio === 'mt' ? t('Buscar MT o movimiento…', 'Search TM or move…') : t('Buscar objeto…', 'Search item…')} />
                  <div class="lx-rul-lista">
                    {#each vistos as o (o.id)}
                      <button class:elegido={valor === o.id} aria-pressed={valor === o.id} on:click={() => (valor = o.id)}>{o.nombre}</button>
                    {:else}
                      <p>{t('Nada con ese nombre.', 'Nothing by that name.')}</p>
                    {/each}
                  </div>
                  {#if valor !== ''}<p>{t('Elegido', 'Picked')}: {todos.find((o) => o.id === valor)?.nombre}</p>{/if}
                {:else if p.premio === 'huevo' || p.premio === 'huevoLegendario'}
                  <p>{t('Va al primer hueco libre del PC y eclosiona enseguida.', 'It goes to the first free PC slot and hatches quickly.')}</p>
                {:else if p.premio === 'revivir'}
                  {#if revivibles.length}
                    <select bind:value={caido}>
                      <option value="">{t('¿A quién?', 'Who?')}</option>
                      {#each revivibles as c}<option value={c.lugar}>{c.nickname || traducirNombre(c.pokemon)} · {traducirNombre(c.lugar)}</option>{/each}
                    </select>
                  {:else}
                    <p>{t('No tienes ningún caído que siga en la partida: el premio se queda guardado.', 'No fallen Pokémon is still in the save: the prize is kept.')}</p>
                  {/if}
                {:else if p.premio.startsWith('cruel')}
                  <p>{t('No se elige: la ruleta decide a quién.', 'No choice: the wheel picks who.')}</p>
                {:else}
                  <select bind:value={elegido} on:change={() => ((valor = ''), (stats = []))}>
                    <option value="">{t('¿A quién?', 'Who?')}</option>
                    {#each elegibles as x}<option value={String(x.pv)}>{nombrePk(x)}</option>{/each}
                  </select>
                  {#if mon && p.premio === 'naturaleza'}
                    <select bind:value={valor}>
                      <option value="">{t('Naturaleza…', 'Nature…')}</option>
                      {#each tresNaturalezas(mon) as n}<option value={n}>{nombreNat(extra.tablas.naturalezas[n])}</option>{/each}
                    </select>
                  {:else if mon && p.premio === 'habilidad'}
                    <select bind:value={valor}>
                      <option value="">{t('Habilidad…', 'Ability…')}</option>
                      {#each extra.otrasHabilidades(mon) as h}<option value={h.slot}>{h.nombre}</option>{/each}
                    </select>
                  {:else if mon && p.premio === 'movimiento'}
                    <select bind:value={valor}>
                      <option value="">{t('Movimiento…', 'Move…')}</option>
                      {#each extra.huevoMovs(mon).filter((m) => !mon.movimientos.includes(m)) as m}<option value={m}>{extra.nombreMov(m)}</option>{/each}
                    </select>
                    <select bind:value={hueco}>
                      {#each [0, 1, 2, 3].slice(0, Math.min(4, mon.movimientos.length + 1)) as h}
                        <option value={h}>{mon.movimientos[h] ? t(`Olvida ${extra.nombreMov(mon.movimientos[h])}`, `Forget ${extra.nombreMov(mon.movimientos[h])}`) : t('En el hueco libre', 'Into the free slot')}</option>
                      {/each}
                    </select>
                  {:else if mon && p.premio === 'ivs'}
                    <div class="lx-rul-stats">
                      {#each STATS as [k, es, en]}
                        <label><input type="checkbox" value={k} bind:group={stats} disabled={stats.length === 2 && !stats.includes(k)} /> {t(es, en)} ({mon.ivs[k]})</label>
                      {/each}
                    </div>
                  {/if}
                {/if}
              {/if}
              <div class="lx-rul-botones">
                {#if juegoSav}<button class="lx-rul-si" disabled={!listo || ocupado} on:click={() => cobrar(p)}>{ocupado ? '…' : t('Cobrar', 'Claim')}</button>{/if}
                <button on:click={() => aMano(p)}>{t('Aplicado a mano', 'Applied by hand')}</button>
              </div>
            </div>
          {/if}
        </article>
      {/each}
    {/if}

    {#if error}<p class="lx-rul-error">{error}</p>{/if}
    {#if aviso}<p class="lx-rul-ok">{aviso}</p>{/if}

    {#if cobrados.length}
      <details>
        <summary>{t(`Premios cobrados (${cobrados.length})`, `Claimed prizes (${cobrados.length})`)}</summary>
        {#each cobrados as p (p.medalla)}<p>{p.medalla}. {p.hecho.texto}</p>{/each}
      </details>
    {/if}
    <details>
      <summary>{t('Qué premios entran', 'Which prizes are in')}</summary>
      <div class="lx-rul-stats">
        {#each PREMIOS.filter((x) => posibles(juegoSav).includes(x.id) && (x.rareza !== 'cruel' || reglas.ruletaCruel)) as x}
          <label><input type="checkbox" checked={!estado.excluidos.includes(x.id)} on:change={() => excluir(x.id)} /> {t(x.es, x.en)}</label>
        {/each}
      </div>
    </details>
  </section>
{/if}

<style>
  .lx-ruleta {
    padding: 8px 12px 10px;
    color: #eef0ff;
    background: repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.03) 0 2px, transparent 2px 4px), #1b1b3a;
    border: 3px solid #e8a013;
    box-shadow: inset 0 0 0 2px #1b1b3a, inset 0 0 0 4px #4a3a70;
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 12px;
    line-height: 18px;
  }
  header {
    text-align: center;
    font-size: 20px;
    line-height: 24px;
    color: #ffd060;
    text-shadow: 2px 2px 0 #000;
  }
  p {
    text-align: center;
  }
  h3 {
    margin-top: 4px;
    text-align: center;
    font-size: 16px;
    color: #ffd060;
  }
  .lx-rul-gira {
    margin: 8px 0;
    padding: 8px;
    font-size: 20px;
    border: 3px solid var(--c);
  }
  article {
    margin: 6px 0;
    border: 2px solid var(--c);
  }
  .lx-rul-premio {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 4px 8px;
    text-align: center;
  }
  .lx-rul-premio small {
    color: var(--c);
  }
  .lx-rul-premio b {
    font-weight: normal;
    font-size: 16px;
  }
  .lx-rul-cobro {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 4px 8px 8px;
  }
  input[type='search'] {
    width: 100%;
    padding: 2px 4px;
    color: #1b1b3a;
    background: #f8f8f8;
  }
  .lx-rul-lista {
    width: 100%;
    max-height: 144px;
    overflow-y: auto;
    border: 2px solid #4a3a70;
  }
  .lx-rul-lista button {
    display: block;
    width: 100%;
    padding: 0 6px;
    text-align: left;
  }
  .lx-rul-lista button:hover {
    background: #4a3a70;
  }
  .lx-rul-lista button.elegido {
    color: #1b1b3a;
    background: #ffd060;
  }
  select {
    max-width: 100%;
    padding: 2px 4px;
    color: #1b1b3a;
    background: #f8f8f8;
  }
  .lx-rul-stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 12px;
  }
  .lx-rul-botones {
    display: flex;
    gap: 8px;
  }
  .lx-rul-botones button {
    padding: 2px 12px;
    color: #1b1b3a;
    background: #d8d8f0;
    box-shadow: inset 0 -2px 0 #8888a8;
  }
  .lx-rul-botones .lx-rul-si {
    color: #1b1b3a;
    background: #ffd060;
    box-shadow: inset 0 -2px 0 #a07010;
  }
  button:disabled {
    opacity: 0.45;
  }
  .lx-rul-error {
    color: #ff8090;
  }
  .lx-rul-ok {
    color: #90f0a0;
  }
  summary {
    cursor: pointer;
    text-align: center;
    opacity: 0.8;
  }
</style>
