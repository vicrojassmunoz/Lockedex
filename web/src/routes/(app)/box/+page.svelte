<script>
  import { traducirNombre } from '$lib/lockedex/idioma.js'
  import { onMount, getContext } from 'svelte'
  import { fade } from 'svelte/transition'

  import { Footer } from '$c/navs'

  import PokemonCard from '$lib/components/pokemon-card.svelte'

  import { Settings } from '$lib/components/Settings'
  import { Loader, PIcon, IconButton, Tooltip, Toggle, Icon } from '$c/core'
  import { Ball, Plus, Minus, Shiny, X, Deceased, External } from '$icons'

  import TypeLogo from '$lib/components/type-logo.svelte'
  import { Modal as AnalysisModal } from '$lib/components/Analysis'
  import CajaPC from '$lib/lockedex/CajaPC.svelte'
  import CajaJuego from '$lib/lockedex/CajaJuego.svelte'
  import EquipoEquilibrado from '$lib/lockedex/EquipoEquilibrado.svelte'
  import { filtroCombates } from '$lib/lockedex/combatesPosibles.js'
  import { partidaActiva, cargarRutas } from '$lib/lockedex/partida.js'
  import { leerReglas, sinCalculos } from '$lib/lockedex/reglas.js'
  import { activeGame as runActiva } from '$lib/store'
  import { t } from '$lib/lockedex/idioma'

  import { capitalise } from '$utils/string'
  import { drag } from '$utils/drag'
  import { locid } from '$utils/pokemon'

  import {
    getGameStore,
    getBox,
    readdata,
    read,
    readTeam,
    readTeams,
    patch,
    updatePokemon,
    killPokemon
  } from '$lib/store'

  import { canonTypes as types } from '$lib/data/types'
  import { stats, StatIconMap, StatLongMap } from '$lib/data/stats'

  import { UNOWN, createImgUrl } from '$utils/rewrites'
  import { toDb } from '$utils/link'
  import { summarise } from '$utils/badges'

  const region = getContext('region')
  const { getPkmns, getPkmn } = getContext('game')
  const { open } = getContext('simple-modal')

  let minimal = false

  // Vista de la caja: «pc» (la run como PC, con la ficha al elegir) o «juego» (el PC de la partida del
  // emulador). Las fichas heredadas ya no se ofrecen: la ficha sale al elegir un Pokémon en el PC
  let vista = 'pc'
  try {
    vista = localStorage.getItem('lockedex.caja.vista') || 'pc'
    if (!['pc', 'juego'].includes(vista)) vista = 'pc'
  } catch {}
  const cambiarVista = (v) => {
    vista = v
    try {
      localStorage.setItem('lockedex.caja.vista', v)
    } catch {}
  }
  let Particles
  let gameStore,
    teamData = [],
    winData,
    setTeam = (_) => _

  // Medallas de cada Pokémon: sin las de jefes de antes de que lo capturases (ver combatesPosibles.js)
  let posible = () => true
  const victoriasDe = (p, lista, filtro) => (lista || []).filter((w) => filtro(w.id, locid(p)))

  onMount(() => {
    import('$lib/components/particles').then((m) => (Particles = m.default))
    const pa = partidaActiva()
    if (pa?.info?.lid) cargarRutas(pa.info.lid).then((r) => (posible = filtroCombates(Array.isArray(r) ? r : [])))

    const [, , gameId] = readdata()
    gameStore = getGameStore(gameId)
    gameStore.subscribe(
      read((data) => {
        teamData = readTeam(data)
        winData = readTeams(data)
      })
    )

    setTeam = (data) => gameStore.update(patch({ __team: data.slice(0, 6) }))

    // FIXME: Awkward hack to allow page transition cleanup
    ;['game_el'].forEach((id) => {
      const el = document.getElementById(id)
      if (el) {
        el.style = 'opacity: 0'
        setTimeout((_) => el.remove(), 500)
      }
    })
  })

  let loading = true
  let ogbox = [],
    box = [],
    Pokemon = {}
  getBox((b) => {
    ogbox = box = b
    getPkmns(box.map((i) => i.pokemon)).then((data) => {
      Pokemon = data
      loading = false
    })
  })

  let type = ''
  let stat = ''

  const clear = () => (stat = type = '')
  const sum = (l) => l.reduce((acc, it) => acc + it, 0)
  $: filter = (p) => {
    const [fType, fVal] = type.split(':')

    if (fType == 'type')
      return (Pokemon[p.pokemon]?.types || [])
        .map((i) => i.toLowerCase())
        .includes(fVal)

    if (fType == 'badge')
      return winData
        .find((w) => w.id === fVal)
        ?.team?.find((d) => d.id === locid(p))

    return true
  }

  $: typeCounts = types.reduce(
    (acc, it) => ({
      ...acc,
      [it]: ogbox.filter((p) =>
        (Pokemon[p.pokemon]?.types || [])
          .map((i) => i.toLowerCase())
          .includes(it)
      ).length
    }),
    {}
  )

  $: box = [...ogbox].sort((a, b) => {
    if (stat === 'total') {
      return (
        sum(Object.values(Pokemon[b.pokemon]?.baseStats)) -
        sum(Object.values(Pokemon[a.pokemon]?.baseStats))
      )
    }

    if (stat === 'type') {
      const val = Pokemon[b.pokemon].types
        .join('/')
        .localeCompare(Pokemon[a.pokemon].types.join('/'))

      if (val !== 0) return val
      return (
        sum(Object.values(Pokemon[b.pokemon]?.baseStats)) -
        sum(Object.values(Pokemon[a.pokemon]?.baseStats))
      )
    }

    if (type.startsWith('badge')) {
      const [, fVal] = type.split(':')
      const winTeam = winData.find((w) => w.id === fVal)?.team || []
      return (
        winTeam.findIndex((p) => p.id === locid(b)) -
        winTeam.findIndex((p) => p.id === locid(a))
      )
    }

    return stat
      ? Pokemon[b.pokemon]?.baseStats[stat] -
          Pokemon[a.pokemon]?.baseStats[stat]
      : a.id - b.id
  })

  $: enabled = box.length && (stat || type)

  const toid = (p) => `${p.id}@${p.location}`

  let DeathModal
  const openDeathModal = async (args) => {
    if (DeathModal) open(DeathModal, args)
    import('$lib/lockedex/EscenaMuerte.svelte').then((m) => {
      DeathModal = m.default
      open(DeathModal, args)
    })
  }

  let EvoModal
  const openEvoModal = async (args) => {
    if (EvoModal) open(EvoModal, args)
    import('$lib/lockedex/EscenaEvolucion.svelte').then((m) => {
      EvoModal = m.default
      open(EvoModal, args)
    })
  }

  let evoComplete = false
  const handleEvo = ({ evos, alias }, original) =>
    openEvoModal({
      evolutions: evos,
      base: alias,
      nickname: original?.nickname,
      select: handleEvoComplete(original)
    })
  const handleEvoComplete = (o) => async (id) =>
    getPkmn(id).then((p) => {
      getPkmns(box.map((i) => i.pokemon).concat(p.alias)).then((data) => {
        Pokemon = data
        ogbox = ogbox.map((i) => {
          return toid(i) == toid(o) ? { ...i, pokemon: p.alias } : i
        })

        updatePokemon({ ...o, pokemon: p.alias })
        evoComplete = toid(o)
      })
    })

  const handleKill = (o) => () => {
    openDeathModal({
      submit: handleDeath(o),
      pokemon: Pokemon[o.pokemon],
      nickname: o.nickname
    })
  }

  const handleDeath = (o) => (death) => {
    ogbox = ogbox.filter((i) => toid(i) !== toid(o))
    killPokemon({ ...o, death })
    handleTeamRemove(o)
  }

  /** Team management */
  function handleTeamAdd(p) {
    setTeam((teamData || []).filter((i) => i !== locid(p)).concat(locid(p)))
  }

  function handleTeamRemove(p) {
    setTeam((teamData || []).filter((i) => i !== locid(p)))
  }

  let mons = []
  $: {
    mons = (teamData || [])
      .map((t) => ogbox.find((o) => t === locid(o)))
      .filter((i) => i)
      .slice(0, 6)
  }
</script>

{#if loading}
  <Loader />
{:else}
  <div
    out:fade|local={{ duration: 250 }}
    in:fade|local={{ duration: 250, delay: 300 }}
    class="container mx-auto"
  >
    <div class="mx-auto flex flex-col items-center justify-center">
      <main
        class="box flex w-full snap-y scroll-pt-14 flex-col gap-y-4 overflow-hidden px-4 pt-14 pb-32 md:px-8 md:pt-20 md:pb-48 xl:w-3/4 {region}"
      >
        <div
          class="relative -my-2 flex snap-start flex-row items-center gap-x-2 md:mt-0"
        >
          <!-- Randomlocke con tipos aleatorizados: el análisis de tipos saldría con los tipos del juego original -->
          {#if !sinCalculos(leerReglas($runActiva), $runActiva)}
            <AnalysisModal box={Object.values(Pokemon)}>
              <small>Box</small>
            </AnalysisModal>
            <AnalysisModal box={mons.map((p) => Pokemon[p.pokemon])}>
              <small>Team</small>
            </AnalysisModal>
            <button
              class="lx-equilibrar"
              data-lx-original
              title={t('Monta tu equipo con la Caja: tipos, estadísticas, amenazas y consejos al momento', 'Build your team from the box: types, stats, threats and tips as you go')}
              on:click={() => open(EquipoEquilibrado, { aplicar: (lugares) => setTeam(lugares) })}
            >
              {t('Construir equipo', 'Team builder')}
            </button>
          {/if}

          <Settings class="absolute right-0" />

          <div class="lx-vistas" role="tablist" data-lx-original>
            <button role="tab" aria-selected={vista === 'pc'} class:lx-vista-activa={vista === 'pc'} on:click={() => cambiarVista('pc')}>
              {t('Caja PC', 'PC box')}
            </button>
            <button role="tab" aria-selected={vista === 'juego'} class:lx-vista-activa={vista === 'juego'} on:click={() => cambiarVista('juego')} title={t('Las cajas de tu partida del emulador, tal cual', 'The boxes of your emulator save, as they are')}>
              {t('PC del juego', 'Game PC')}
            </button>
          </div>

          <div
            class="mt-0 mr-8 flex gap-x-2 max-md:flex-grow max-md:justify-end md:flex-row-reverse"
            class:invisible={vista === 'pc'}
          >
            <Toggle id="minimal" bind:state={minimal}>
              <small>Hide stats</small>
            </Toggle>
          </div>
        </div>

        <div
          class="z-50 mt-2 inline-flex flex-wrap gap-y-2 gap-x-4 sm:flex-row sm:items-start md:flex-nowrap"
          class:hidden={vista === 'juego'}
        >
          <div
            class="col-span-2 grid w-full grid-cols-5 grid-rows-2 gap-2 sm:w-auto sm:gap-2"
          >
            <IconButton
              rounded
              title="Clear filters"
              disabled={!enabled}
              on:click={clear}
            >
              <Icon class="pl-1" height="1.2em" inline icon={X} />
              <span class="pl-0.5 pr-2 text-sm">{t('Quitar', 'Clear')}</span>
            </IconButton>

            {#each stats as s}
              <label
                class="lx-orden row-span-1 inline-flex h-7 w-full cursor-pointer items-center justify-center px-2 text-center transition"
                class:lx-orden-activo={stat === s}
              >
                <input
                  type="radio"
                  bind:group={stat}
                  name="sortable"
                  value={s}
                />
                {#if StatLongMap[s]}
                  <Tooltip delay="1000"
                    >Sort by highest {StatLongMap[s]}</Tooltip
                  >
                {:else}
                  <Tooltip delay="1000">Sort by {s}</Tooltip>
                {/if}
                {#if StatIconMap[s]}
                  {#if StatIconMap[s].body?.includes('<image')}
                    <!-- Sprites de los juegos (objetos Recio, el personaje del equipo): más grandes para que se vean -->
                    <Icon inline={true} class="lx-orden-sprite" icon={StatIconMap[s]} />
                  {:else}
                    <Icon
                      inline={true}
                      class="text-tiny  {s !== 'spa'
                        ? 'fill-current'
                        : ''} -mt-2.5 mr-2 translate-y-1/2"
                      icon={StatIconMap[s]}
                    />
                  {/if}
                {:else}
                  <span />
                {/if}
                {capitalise(s)}
              </label>
            {/each}
          </div>

          <div
            class="col-span-3 my-1.5 grid grid-cols-6 gap-x-2 gap-y-2 sm:w-auto md:my-0 md:grid-cols-6 xl:grid-cols-9"
          >
            {#each types as t}
              {#if typeCounts[t] > 0}
                <label
                  class="h-6 scale-75 cursor-pointer transition max-md:-mx-1"
                  class:grayscale={(type && !type.endsWith(t)) ||
                    !typeCounts[t]}
                  class:opacity-50={(type && !type.endsWith(t)) ||
                    !typeCounts[t]}
                  class:grayscale-0={type && type.endsWith(t)}
                >
                  <input
                    disabled={!typeCounts[t]}
                    bind:group={type}
                    value="type:{t}"
                    type="radio"
                    name="filter"
                  />
                  <Tooltip delay="1000">Filter to {t} types</Tooltip>
                  <TypeLogo
                    tooltip={false}
                    type={t}
                    className="w-full justify-center"
                  />
                </label>
              {/if}
            {/each}
          </div>

          {#if true}
            {@const gymData = winData.filter((d) => d.group === 'gym-leader')}
            <div
              class:pl-2={gymData.length}
              class:border-l={gymData.length}
              class="col-span-2 my-2 grid origin-left scale-125 grid-cols-4 gap-x-1 border-gray-200 dark:border-gray-500 md:my-0 xl:scale-[1.4] xl:grid-cols-8"
            >
              {#each gymData as d}
                <label
                  class="cursor-pointer self-end px-1 text-center transition max-md:-mx-0.5"
                  class:grayscale={type && !type.endsWith(d.id)}
                  class:grayscale-0={type && type.endsWith(d.id)}
                  class:opacity-50={type && !type.endsWith(d.id)}
                >
                  <PIcon type="b" name={d.type || d.speciality || d.id} />
                  <Tooltip delay="1000">Filter to team for {d.name}</Tooltip>
                  <input
                    bind:group={type}
                    type="radio"
                    value="badge:{d.id}"
                    name="badge"
                  />
                </label>
              {/each}
            </div>
          {/if}
        </div>

        {#if vista === 'juego'}
          <CajaJuego {Pokemon} />
        {:else if vista === 'pc'}
          <CajaPC
            lista={(stat === 'team' ? mons : box).filter(filter)}
            {Pokemon}
            equipo={teamData}
            victorias={winData}
            {posible}
            evoHecha={evoComplete}
            {Particles}
            on:finEvo={() => (evoComplete = false)}
            on:evolucionar={(e) => handleEvo(Pokemon[e.detail.pokemon], e.detail)}
            on:matar={(e) => handleKill(e.detail)()}
            on:equipo={(e) => ((teamData || []).includes(locid(e.detail)) ? handleTeamRemove : handleTeamAdd)(e.detail)}
          />
        {:else}
        <div
          class:grid-cols-1={!minimal}
          class:grid-cols-2={minimal}
          class:sm:grid-cols-2={!minimal}
          class:sm:grid-cols-3={minimal}
          class:md:grid-cols-4={minimal}
          class:lg:grid-cols-3={!minimal}
          class:lg:grid-cols-5={minimal}
          class:xl:grid-cols-4={!minimal}
          class:xl:grid-cols-5={minimal}
          class:gap-y-6={minimal}
          class:gap-x-3={minimal}
          class:gap-x-4={!minimal}
          class:gap-y-8={!minimal}
          class:xl:grid-cols-3={!minimal &&
            (stat === 'team' || type.startsWith('badge:'))}
          class:xl:grid-cols-6={minimal &&
            (stat === 'team' || type.startsWith('badge:'))}
          class="mt-6 grid"
        >
          {#if box.length === 0}
            <span
              class="col-span-4 flex h-96 items-center justify-center text-xl dark:text-gray-600"
              >You have no Pokémon in your box</span
            >
          {/if}
          {#each (stat === 'team' ? mons : box).filter(filter) as p (locid(p))}
            {@const badgeSummary = summarise(p, victoriasDe(p, winData, posible))}

            <span
              use:drag={{ data: p, effect: 'add', hideImg: true }}
              class="snap-start"
            >
              <PIcon
                class="data-drag-img invisible absolute -left-20 -top-20 -z-20"
                name={p.pokemon}
              />

              <PokemonCard
                {minimal}
                sprite={createImgUrl(Pokemon[p.pokemon], {
                  shiny: p.status === 6,
                  ext: 'png'
                })}
                fallback={UNOWN}
                maxStat={Math.max(
                  150,
                  ...Object.values(Pokemon[p.pokemon].baseStats)
                )}
                moves={[]}
                ability={p.nickname
                  ? {
                      name:
                        p.nickname + (p.nature ? ' · ' + traducirNombre(capitalise(p.nature)) : '')
                    }
                  : null}
                name={Pokemon[p.pokemon].name}
                stats={Pokemon[p.pokemon].baseStats}
                nature={p.nature}
                types={(Pokemon[p.pokemon].types || []).map((t) =>
                  t.toLowerCase()
                )}
              >
                <svelte:fragment slot="badges">
                  {#if badgeSummary}
                    {@const { summary, icons } = badgeSummary}
                    <Tooltip>
                      {summary}
                    </Tooltip>
                    {#each icons as icon}
                      <PIcon name={icon} type="b" />
                    {/each}
                  {/if}
                </svelte:fragment>

                <span slot="img">
                  {#if evoComplete === toid(p)}
                    <span
                      style="z-index: 999999"
                      class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                    >
                      <Particles
                        amount={25}
                        icons={['ice-stone', 'dawn-stone', 'fire-stone']}
                        on:end={() => (evoComplete = false)}
                      />
                    </span>
                  {/if}
                  {#if p.status === 6}
                    <Icon
                      inline={true}
                      icon={Shiny}
                      height="3.6em"
                      class="absolute left-1/2 z-50 -translate-y-3/4 -translate-x-full animate-pulse fill-current text-orange-200"
                    />
                    <Icon
                      inline={true}
                      icon={Shiny}
                      height="2.8em"
                      class="absolute top-0 right-0 z-50 translate-y-1/4 -translate-x-2/3 rotate-180 transform animate-pulse fill-current text-orange-300"
                    />
                  {/if}
                </span>

                <span
                  class="z-40 p-2 text-center text-xs text-gray-500"
                  slot="footer"
                  let:id
                >
                  {#if p.location === 'Starter'}
                    {t('Tu inicial', 'Met in a fateful encounter')}
                  {:else if p.status === 2}
                    {t('Regalo en', 'Obtained from')} {traducirNombre(p.location || p.customName)}
                  {:else if p.status === 3}
                    {t('Intercambio en', 'Received in a trade in')} {traducirNombre(p.customName || p.location)}
                  {:else if !p.location || (p.customId && !p.customName)}
                    {t('Lugar desconocido', 'Met in an unknown place')}
                  {:else}
                    {t('Capturado en', 'Met in')} {traducirNombre(p.customName || p.location)}
                  {/if}

                  {#if !p.customName}
                    <span class="mx-1">ǀ</span>

                    <a
                      class="inline border-b border-transparent transition hover:border-black hover:text-black dark:hover:text-gray-50"
                      href={toDb(id)}
                      title="Pokémon DB Link for {id}"
                      rel="noreferrer"
                      target="_blank"
                    >
                      Info
                      <Icon
                        inline={true}
                        icon={External}
                        class="-mt-0.5 inline fill-current"
                      />
                    </a>
                  {/if}

                  <div
                    class:hidden={minimal}
                    class="card-controls absolute -bottom-4 left-1/2 flex -translate-x-1/2 rounded-lg border border-gray-200 bg-red-200 shadow-md"
                  >
                    {#if Pokemon[p.pokemon].evos?.length}
                      <IconButton
                        className="translate-y-1 -mb-px transform scale-75"
                        borderless
                        name="dawn-stone"
                        on:click={handleEvo(Pokemon[p.pokemon], p)}
                      />
                    {/if}
                    <IconButton
                      on:click={handleKill(p)}
                      className="translate-y-1"
                      src={Deceased}
                      borderless
                    />
                    {#if !teamData || teamData?.length < 6 || teamData?.includes(p.location)}
                      <IconButton
                        className="translate-y-1 transform scale-125"
                        borderless
                        src={Ball}
                        title="{teamData?.includes(locid(p))
                          ? `Remove`
                          : `Add`} {p.pokemon} {teamData?.includes(locid(p))
                          ? `from`
                          : `to`} your team"
                        on:click={(teamData?.includes(locid(p))
                          ? handleTeamRemove
                          : handleTeamAdd
                        ).bind({}, p)}
                      >
                        {#if teamData?.includes(locid(p))}
                          <Icon
                            class="absolute right-0.5 top-2 scale-75 transform rounded-full bg-white dark:bg-gray-900"
                            inline
                            icon={Minus}
                          />
                        {:else}
                          <Icon
                            class="absolute right-0.5 top-2 scale-75 transform rounded-full bg-white dark:bg-gray-900"
                            inline
                            icon={Plus}
                          />
                        {/if}
                      </IconButton>
                    {/if}
                  </div>
                </span>
              </PokemonCard>
            </span>
          {/each}
        </div>
        {/if}

        <Footer class="!relative !mt-6 !-mb-20 md:hidden" />
      </main>
    </div>
  </div>
{/if}

<style lang="postcss">
  input {
    display: none;
  }

  /* Botones de ordenar: fichas como las pestañas; la activa, en pantalla LCD */
  .lx-orden :global(.lx-orden-sprite) {
    width: 20px;
    height: 20px;
    margin: -4px 4px -4px -4px;
    image-rendering: pixelated;
  }
  .lx-orden {
    font-family: 'VT323', monospace;
    font-size: 17px;
    line-height: 1;
    color: var(--lx-texto-suave);
    background: var(--lx-panel);
    border: 2px solid var(--lx-bisel);
    border-radius: var(--lx-radio-sm);
  }
  .lx-orden:hover {
    color: var(--lx-texto);
    border-color: var(--lx-tinta);
  }
  .lx-orden-activo {
    color: var(--lx-amarillo);
    background: var(--lx-lcd);
    border-color: var(--lx-tinta);
    box-shadow: var(--lx-sombra-sm);
  }
  .lx-vistas {
    display: inline-flex;
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    overflow: hidden;
    box-shadow: var(--lx-sombra-sm);
    margin-left: 8px;
  }
  .lx-vistas button {
    padding: 3px 12px;
    font-family: 'VT323', monospace;
    font-size: 19px;
    line-height: 1.1;
    background: var(--lx-panel);
    color: var(--lx-texto-suave);
  }
  .lx-vistas button + button {
    border-left: 2px solid var(--lx-tinta);
  }
  .lx-equilibrar {
    padding: 3px 12px;
    font-family: 'VT323', monospace;
    font-size: 19px;
    line-height: 1.1;
    background: var(--lx-panel);
    color: var(--lx-texto);
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    box-shadow: var(--lx-sombra-sm);
  }
  .lx-equilibrar:hover {
    background: var(--lx-rojo);
    color: #fff;
  }
  .lx-vistas button.lx-vista-activa {
    background: var(--lx-rojo);
    color: #fff;
  }

  .card-controls {
    z-index: -2;
    background-color: white;
  }

  :global(.dark) .card-controls,
  :global(.dark) .card-controls:after {
    background-color: theme('colors.gray.900');
    border-color: transparent;
  }
  .card-controls:after {
    content: '';
    position: absolute;
    background-color: white;
    width: calc(100% + 12px);
    left: -6px;
    bottom: calc(50% + 1px);
    z-index: -10;
    height: calc(50% + 1px);
  }

  @media (max-width: theme('screens.md')) {
    .container + :global(footer) {
      @apply hidden;
    }

    :global(body) {
      overflow: hidden;
    }
    main {
      height: calc(100vh - 38px);
      overflow-y: scroll;
    }
  }
</style>
