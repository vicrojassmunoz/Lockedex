<script>
  import { savedGames, createGame, activeGame, parse, updateGame } from '$lib/store'
  import { get } from 'svelte/store'
  import Reglas from '$lib/lockedex/Reglas.svelte'
  import { PLANTILLAS, guardarReglas, aplicarAjustes, leerReglas } from '$lib/lockedex/reglas.js'
  import { enlazarGenlocke } from '$lib/lockedex/genlocke.js'
  import { leerPartida } from '$lib/lockedex/partida.js'
  import { onMount } from 'svelte'

  // Genlocke: «/new?genlocke=<run anterior>» copia sus reglas y enlaza la run nueva con ella
  let genlockeDe = null
  onMount(() => {
    const previa = new URLSearchParams(location.search).get('genlocke')
    const p = previa && leerPartida(previa)
    if (!p) return
    genlockeDe = p
    reglasNuevas = { ...leerReglas(previa), genlocke: true }
  })

  let reglasNuevas = { ...PLANTILLAS.clasico.reglas, plantilla: 'clasico' }
  let personalizar = false
  // «Aleatorizar mi ROM»: la partida se abre con el randomizer de Lockedex (3.ª gen de GBA y Diamante, Perla y Platino)
  const JUEGOS_RANDOM = ['ruby', 'saph', 'em', 'fr', 'lg', 'd', 'p', 'pt']
  // Con Randomlocke se elige de dónde sale la ROM: del randomizer de Lockedex (se abre al crear la partida) o de
  // otro (ya la tienes). Antes era una casilla pequeña que se pasaba por alto
  let origenRom = 'lockedex'
  $: randomlocke = !!reglasNuevas.randomlocke
  $: juegoConRandomizer = !!selected && JUEGOS_RANDOM.includes(selected)
  // Con Randomlocke se viene a aleatorizar; con cualquier otra plantilla, de entrada, a jugar con la ROM normal
  // (o a personalizarla con Lockedex: mejoras de comodidad, y más adelante dificultad)
  let eraRandomlocke = null
  $: if (randomlocke !== eraRandomlocke) (origenRom = randomlocke ? 'lockedex' : 'normal'), (eraRandomlocke = randomlocke)
  $: conRandomizer = juegoConRandomizer && origenRom === 'lockedex'
  const marcarRandomizer = () => {
    const id = get(activeGame)
    if (conRandomizer && id && JUEGOS_RANDOM.includes(selected)) localStorage.setItem('lockedex.abrirRandomizer', id)
  }
  let ajustesExtra = {}

  // Guarda las reglas elegidas en la run recién creada y aplica sus ajustes
  const aplicarReglas = () => {
    const id = get(activeGame)
    if (!id) return
    guardarReglas(id, reglasNuevas)
    if (genlockeDe) enlazarGenlocke(id, genlockeDe.id)
    const plantilla = reglasNuevas.plantilla || 'libre'
    parse((saves) => {
      const g = saves[id]
      if (!g) return
      let ajustes = aplicarAjustes(g.settings, plantilla)
      const lista = ajustes.split('')
      for (const [i, v] of Object.entries(ajustesExtra)) lista[+i] = v
      savedGames.update(updateGame({ ...g, settings: lista.join('') }))
    })(get(savedGames))
  }
  import { ScreenContainer } from '$lib/components/containers'

  import {
    Radio,
    Button,
    Tabs,
    Input,
    Logo,
    Tooltip
  } from '$lib/components/core'
  import AutoComplete from '$c/core/AutoCompleteV2.svelte'

  import Icon from '@iconify/svelte/dist/OfflineIcon.svelte'
  import { File, Dice } from '$icons'

  import Games from '$lib/data/games.json'
  import { coincideJuego, nombreJuego } from '$lib/lockedex/juegos.js'
  import { idioma } from '$lib/lockedex/idioma.js'

  const es = idioma() === 'es'
  let busqueda = ''
  const visible = (id, game, busqueda, gen) =>
    game.logo && (busqueda ? coincideJuego(id, game, busqueda) : gen === 'All' || game.gen === gen)
  $: visibles = Object.entries(validGames || {}).filter(([id, g]) => visible(id, g, busqueda, gen))
  const alPulsar = (e) => {
    if (e.key === 'Enter' && visibles.length) selected = visibles[0][0]
    if (e.key === 'Escape') busqueda = ''
  }
  import { IMG } from '$lib/utils/rewrites'

  import { filterObj } from '$lib/utils/arr'

  let validGames = filterObj(Games, (g) => g.supported)

  let gameName = ''
  const handleNewGame = () => {
    if (!selectedGame?.supported)
      return alert(`Sorry, ${selectedGame?.title} is currently not supported`)

    let createid = selected
    if (selectedGame?.difficulty)
      createid += difficultyOptions?.[difficulty]?.id || ''

    savedGames.update(createGame(gameName, createid))
    aplicarReglas()
    marcarRandomizer()
    window.location = '/game'
  }

  const handleGenGame = () => {
    if (!selectedGame?.supported)
      return alert(`Sorry, ${selectedGame?.title} is currently not supported`)

    // En los juegos con dificultades (Negro 2, Blanco 2, Blaze Black 2…) la lista de rutas lleva también
    // su sufijo: sin él la petición daba 404 y la run se creaba con datos vacíos
    const sufijo = selectedGame?.difficulty ? difficultyOptions?.[difficulty]?.id || '' : ''
    fetch(`/api/route/generate/${selectedGame.pid}${sufijo}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`)
        return res.text()
      })
      .then((res) => {
        JSON.parse(res) // si no viene entero, mejor no crear la run
        savedGames.update(createGame(gameName, selected + sufijo, res))
        aplicarReglas()
        marcarRandomizer()
        window.location = '/game'
      })
      .catch((e) => {
        console.warn('[nueva partida] encuentros al azar', e?.message || e)
        alert(es ? 'No se han podido sortear los encuentros de este juego. No se ha creado la partida: prueba con «Crear partida».' : 'Could not roll random encounters for this game. No run was created: try “Create game”.')
      })
  }

  let hoverActive = false
  const togglehover = () => (hoverActive = !hoverActive)

  let selected
  const handleSelect = (id) => () =>
    selected === id ? (selected = null) : (selected = id)

  let difficulty = 0,
    difficultyOptions = []

  let gen = 'All'
  const gens = [
    { label: 'All', val: 'All' },
    { label: 'Rom Hacks', val: 'romhack' }
  ].concat(
    ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map((l) => ({
      label: `Gen ${l}`,
      val: l
    }))
  )

  let customName
  $: {
    if ((selectedGame && !gameName) || customName === gameName) {
      customName = gameName = selectedGame
        ? `${nombreJuego(selected, selectedGame)} Nuzlocke`
        : ''
    }
  }

  $: difficultyOptions = selectedGame?.difficulty?.map((d) => ({
    id: d.split(':')[1],
    name: d.split(':')[0] || 'Normal'
  }))
  $: selectedGame = validGames[selected]
  $: disabled = !gameName.length || !selected
</script>

<svelte:head>
  <title>Lockedex | Nueva partida</title>
</svelte:head>

<ScreenContainer
  title="Select a New Nuzlocke"
  icon={File}
  className="mb-20 relative"
>
  {#if genlockeDe}
    <p class="lx-nuevo-genlocke" data-lx-original>
      {es
        ? `Genlocke: siguiente juego después de «${genlockeDe.nombre}». Se copian sus reglas y tu equipo campeón pasa a la nueva run como herencia.`
        : `Genlocke: next game after «${genlockeDe.nombre}». Its rules are copied and your champion team carries over as an inheritance.`}
    </p>
  {/if}
  <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-y-4">
    <Input
      rounded
      placeholder="Name"
      className="sm:flex-1"
      maxlength={26}
      bind:value={gameName}
    />

    <AutoComplete
      max={Object.keys(validGames).length}
      itemF={(_) => Object.keys(validGames)}
      labelF={(i) => i && Games[i].title}
      placeholder="Game"
      class="block sm:hidden"
      bind:selected
    >
      <div
        class="flex inline-flex h-auto max-h-8 w-full items-center px-2 py-6"
        slot="option"
        let:option={i}
        let:label
      >
        {#if Games[i].logo}
          <Logo
            logo="{Games[i].logo}"
            alt={Games[i].title + ' logo'}
            class="mr-2 w-12"
            role="presentation"
            aspect="192x96"
          />
        {/if}
        {@html label}
      </div>
    </AutoComplete>

    {#if selectedGame?.difficulty}
      <div
        class="my-3 -mr-32 flex flex-auto basis-full flex-col gap-2 md:order-2 md:my-2 md:inline-flex md:flex-row"
      >
        <label
          ><b>Difficulty</b><br /><small class="sm:hidden"
            >This game offers multiple difficulty choices</small
          ></label
        >
        <Radio
          name="difficulty"
          options={difficultyOptions.map((d) => d.name)}
          className="!flex-row gap-x-1"
          bind:selected={difficulty}
        />
      </div>
    {/if}

    <Button rounded {disabled} on:click={handleNewGame}>Create game</Button>
    <div>
      <Tooltip
        >{es
          ? 'Crea la partida con un encuentro al azar ya puesto en cada zona, pensado para juegos de mundo abierto como Escarlata y Púrpura. No es el Randomlocke: para un juego pasado por un randomizer, elige la regla «Randomlocke» de abajo.'
          : 'Creates the run with a random encounter already set in each area, for open-world games like Scarlet & Violet. This is not Randomlocke: for a randomized ROM, pick the «Randomlocke» rules below.'}</Tooltip
      >
      <Button
        className="w-full md:w-auto"
        rounded
        {disabled}
        on:click={handleGenGame}
      >
        {es ? 'Encuentros al azar' : 'Random encounters'}
        <Icon inline="true" icon={Dice} class="inline" />
      </Button>
    </div>
  </div>

  <div class="lx-reglas-nueva" data-lx-original>
    <span>{es ? 'Reglas:' : 'Rules:'}</span>
    {#each Object.entries(PLANTILLAS) as [k, p]}
      <button
        class:lx-sel={reglasNuevas.plantilla === k}
        on:click={() => {
          reglasNuevas = { ...p.reglas, plantilla: k }
          ajustesExtra = {}
          // «A mi manera» no trae ninguna regla puesta: se abre el editor para elegirlas
          if (k === 'libre') personalizar = true
        }}>{es ? p.es : p.en}</button
      >
    {/each}
    <button class="lx-personalizar" on:click={() => (personalizar = !personalizar)}>{personalizar ? '▴' : '▾'} {es ? 'Personalizar' : 'Customise'}</button>
  </div>
  {#if randomlocke}
    <section class="lx-nuevo-random" data-lx-original aria-label={es ? 'ROM de tu Randomlocke' : 'Your Randomlocke ROM'}>
      <h3><span aria-hidden="true">🎲</span> {es ? 'ROM de tu Randomlocke' : 'Your Randomlocke ROM'}</h3>
      <div class="lx-nr-opciones" role="radiogroup">
        <button role="radio" aria-checked={origenRom === 'lockedex' && juegoConRandomizer} class:lx-on={origenRom === 'lockedex' && juegoConRandomizer} disabled={!!selected && !juegoConRandomizer} on:click={() => (origenRom = 'lockedex')}>
          <b>{es ? 'Crearla con Lockedex' : 'Make it with Lockedex'}</b>
          <small>{es ? 'Al crear la partida se abre «Personalizar partida»: eliges tu ROM original y qué cambia. Lockedex sabrá qué sale en cada zona y qué llevan los jefes.' : '“Customize run” opens when the run is created: pick your original ROM and what changes. Lockedex will know every area and boss team.'}</small>
        </button>
        <button role="radio" aria-checked={origenRom === 'otra' || (!!selected && !juegoConRandomizer)} class:lx-on={origenRom === 'otra' || (!!selected && !juegoConRandomizer)} on:click={() => (origenRom = 'otra')}>
          <b>{es ? 'Ya tengo una ROM aleatoria' : 'I already have a random ROM'}</b>
          <small>{es ? 'De otro randomizer. Apuntas a mano lo que te sale, y en las reglas marcas qué se aleatorizó.' : 'From another randomizer. You log what you meet, and mark in the rules what was randomized.'}</small>
        </button>
      </div>
      {#if !selected}
        <p>{es ? 'El randomizer de Lockedex funciona con RojoFuego, VerdeHoja, Rubí, Zafiro, Esmeralda, Diamante, Perla y Platino.' : 'The Lockedex randomizer works with FireRed, LeafGreen, Ruby, Sapphire, Emerald, Diamond, Pearl and Platinum.'}</p>
      {:else if !juegoConRandomizer}
        <p>{es ? 'Para este juego no hay randomizer de Lockedex (solo RojoFuego, VerdeHoja, Rubí, Zafiro, Esmeralda, Diamante, Perla y Platino): usa tu ROM de otro.' : 'There is no Lockedex randomizer for this game (only FireRed, LeafGreen, Ruby, Sapphire, Emerald, Diamond, Pearl and Platinum): use your ROM from another one.'}</p>
      {/if}
    </section>
  {/if}
  {#if !randomlocke && (!selected || juegoConRandomizer)}
    <section class="lx-nuevo-random" data-lx-original aria-label={es ? 'ROM de tu partida' : 'Your run’s ROM'}>
      <h3><span aria-hidden="true">🛠️</span> {es ? 'ROM de tu partida' : 'Your run’s ROM'}</h3>
      <div class="lx-nr-opciones" role="radiogroup">
        <button role="radio" aria-checked={origenRom === 'normal'} class:lx-on={origenRom === 'normal'} on:click={() => (origenRom = 'normal')}>
          <b>{es ? 'Mi ROM tal cual' : 'My ROM as it is'}</b>
          <small>{es ? 'Juegas con tu ROM sin tocarla.' : 'You play with your ROM untouched.'}</small>
        </button>
        <button role="radio" aria-checked={origenRom === 'lockedex'} class:lx-on={origenRom === 'lockedex'} on:click={() => (origenRom = 'lockedex')}>
          <b>{es ? 'Personalizarla con Lockedex' : 'Customize it with Lockedex'}</b>
          <small>{es ? 'Al crear la partida se abre «Personalizar partida»: mejoras de comodidad (MT infinitas, capturas más fáciles…) y, si quieres, aleatorizar. Tu ROM no se toca: sale una nueva al lado.' : '“Customize run” opens when the run is created: comfort improvements (infinite TMs, easier catching…) and, if you want, randomizing. Your ROM is untouched: a new one is made next to it.'}</small>
        </button>
      </div>
    </section>
  {/if}
  {#if personalizar}
    <div class="lx-reglas-editor">
      <Reglas
        borrador
        ocultas={conRandomizer ? (randomlocke ? ['entrenadoresAleatorios', 'nivelesJefes', 'datosAleatorios', 'evoIntercambio'] : ['nivelesJefes']) : []}
        reglas={{ ...reglasNuevas }}
        on:cambio={(e) => (reglasNuevas = { ...e.detail })}
        on:ajuste={(e) => (ajustesExtra = { ...ajustesExtra, [e.detail.indice]: e.detail.valor })}
      />
    </div>
  {/if}

  <div class="lx-buscar-juego hidden sm:flex" data-lx-original>
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2.4" fill="none" /><path d="m20 20-4-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
    <!-- svelte-ignore a11y-autofocus -->
    <input
      type="search"
      bind:value={busqueda}
      on:keydown={alPulsar}
      autofocus
      placeholder={es ? 'Buscar juego… (Esmeralda, Platino, Radical Red…)' : 'Search game… (Emerald, Platinum, Radical Red…)'}
    />
    {#if busqueda}
      <span>{visibles.length} {es ? (visibles.length === 1 ? 'juego' : 'juegos') : visibles.length === 1 ? 'game' : 'games'}{visibles.length ? (es ? ' · Intro para elegir el primero' : ' · Enter picks the first') : ''}</span>
    {/if}
  </div>

  {#if !busqueda}
    <Tabs
      name="gens"
      className="hidden sm:flex lx-pestanas-desplazables"
      tabs={gens}
      bind:selected={gen}
    />
  {/if}

  <ul
    role="radiogroup"
    aria-labelledby="sc_title"
    class="lx-rejilla-juegos grid hidden items-center justify-center gap-x-4 gap-y-6 sm:grid"
  >
    {#each Object.entries(validGames) as [id, game]}
      {#if visible(id, game, busqueda, gen)}
        <button
          role="radio"
          aria-checked={selected === id}
          title="Pokemon {game.title}"
          on:click={handleSelect(id)}
          on:mouseenter={togglehover}
          on:mouseleave={togglehover}
          class="text-wrap group w-full cursor-pointer text-center text-xs font-medium transition-colors hover:text-yellow-500 dark:hover:text-yellow-300"
          class:dark:text-yellow-300={selected === id}
          class:text-yellow-500={selected === id}
        >
          <Logo
            logo="{game.logo}"
            aspect="192x96"
            role="presentation"
            alt={'Pokémon ' + game.title + ' logo'}
            class="mx-auto mb-2 w-24 transition group-hover:grayscale-0 {(selected &&
              selected !== id) ||
            hoverActive
              ? 'grayscale'
              : ''} {selected === id
              ? 'drop-shadow-highlight grayscale-0'
              : ''} cursor-pointer"
          />
          <strong class="mx-auto max-w-[16ch] line-clamp-2" data-lx-original>{nombreJuego(id, game)}</strong
          >
        </button>
      {/if}
    {/each}
  </ul>
  {#if busqueda && !visibles.length}
    <p class="lx-sin-juegos hidden sm:block" data-lx-original>
      {es ? `No hay ningún juego que coincida con «${busqueda}».` : `No game matches “${busqueda}”.`}
    </p>
  {/if}
</ScreenContainer>

<div class="h-28 w-8" />

<style>
  /* Randomlocke: de dónde sale la ROM. Los colores del Randomizer (rosa a rayas) */
  .lx-nuevo-random {
    margin: 10px 0 12px;
    border: 3px solid #682038;
    border-radius: 10px;
    background: #fff;
    box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.15);
    overflow: hidden;
  }
  :global(.dark) .lx-nuevo-random {
    background: #1e1c33;
  }
  .lx-nuevo-random h3 {
    padding: 4px 12px;
    background: #c04870;
    background-image: repeating-linear-gradient(45deg, #c84c78 0 8px, #b84068 8px 16px);
    color: #fff;
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 18px;
    line-height: 24px;
    text-shadow: 2px 2px 0 #682038;
  }
  .lx-nr-opciones {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 8px;
    padding: 10px 12px 4px;
  }
  .lx-nr-opciones button {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px 8px 30px;
    border: 2px solid #c0c8d0;
    border-radius: 8px;
    text-align: left;
    position: relative;
  }
  /* el cursor ▶ de los menús de GBA marca la elegida */
  .lx-nr-opciones button::before {
    content: '';
    position: absolute;
    left: 10px;
    top: 11px;
    border-left: 9px solid transparent;
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
  }
  .lx-nr-opciones button.lx-on {
    border-color: #c04870;
    background: rgba(192, 72, 112, 0.08);
  }
  .lx-nr-opciones button.lx-on::before {
    border-left-color: #c04870;
  }
  .lx-nr-opciones button:disabled {
    opacity: 0.45;
  }
  .lx-nr-opciones b {
    font-size: 15px;
  }
  .lx-nr-opciones small {
    font-size: 12.5px;
    line-height: 16px;
    opacity: 0.8;
  }
  .lx-nuevo-random p {
    padding: 2px 12px 8px;
    font-size: 12.5px;
    opacity: 0.8;
  }
  .lx-nuevo-genlocke {
    margin-bottom: 12px;
    padding: 8px 12px;
    color: #e8f0ff;
    background: #182848;
    border: 3px solid #5078c8;
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 12px;
    line-height: 16px;
  }

  .lx-buscar-juego {
    align-items: center;
    gap: 8px;
    margin: 4px 0 10px;
    padding: 6px 12px;
    border: 3px solid #1b1b1f;
    border-radius: 10px;
    background: #fff;
    box-shadow: 3px 3px 0 rgba(0, 0, 0, 0.15);
  }
  :global(.dark) .lx-buscar-juego {
    background: #1e1c33;
  }
  .lx-buscar-juego svg {
    width: 18px;
    height: 18px;
    flex: none;
    opacity: 0.6;
  }
  .lx-buscar-juego input {
    flex: 1;
    border: 0;
    outline: none;
    background: transparent;
    font-size: 15px;
  }
  .lx-buscar-juego span {
    font-family: 'VT323', monospace;
    font-size: 16px;
    opacity: 0.7;
    white-space: nowrap;
  }
  .lx-sin-juegos {
    text-align: center;
    opacity: 0.6;
    padding: 24px 0;
  }
  .lx-rejilla-juegos {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    width: min(860px, calc(100vw - 120px));
  }
  :global(.lx-pestanas-desplazables) {
    overflow-x: auto;
    max-width: calc(100vw - 120px);
  }
  .lx-reglas-nueva {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font-size: 13px;
  }
  .lx-reglas-nueva span {
    font-weight: 600;
    margin-right: 2px;
  }
  .lx-reglas-nueva button {
    padding: 3px 9px;
    border-radius: 8px;
    border: 2px solid #1b1b1f;
  }
  .lx-reglas-nueva button.lx-sel {
    background: #dc0a2d;
    color: #fff;
  }
  .lx-reglas-nueva .lx-personalizar {
    border-color: transparent;
    opacity: 0.75;
    margin-left: auto;
  }
  /* El editor de reglas, entero (sin caja con barra propia): como el Randomizer, menú de grupos y sus filas */
  .lx-reglas-editor {
    max-width: calc(100vw - 120px);
    margin: 4px 0 10px;
  }
</style>