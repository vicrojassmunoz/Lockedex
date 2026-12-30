<script>
  import { traducirNombre, t, idioma } from '$lib/lockedex/idioma.js'
  import { createImgUrl, UNOWN } from '$utils/rewrites'
  import { recorte } from '$lib/lockedex/recorte.js'

  // Ficha al lado de la fila: sprite grande, el estado como sello de goma y la naturaleza como chip
  const SELLO = {
    1: ['CAPTURADO', 'CAUGHT', '#2e9e4f'],
    2: ['REGALO', 'GIFT', '#2f78df'],
    3: ['CAMBIO', 'TRADED', '#8a4fd8'],
    4: ['HUYÓ', 'FLED', '#7a7a84'],
    5: ['CAÍDO', 'FAINTED', 'var(--lx-texto)'],
    6: ['VARIOCOLOR', 'SHINY', '#d39a00'],
    7: ['DESCARTADO', 'DISCARDED', '#9a6a3a']
  }
  const ABREV = { atk: ['Atq', 'Atk'], def: ['Def', 'Def'], spa: ['AtE', 'SpA'], spd: ['DfE', 'SpD'], spe: ['Vel', 'Spe'] }
  const abrev = (k) => t(...(ABREV[k] || [k, k]))
  import { leerReglas, avisosFila } from '$lib/lockedex/reglas.js'
  import { capturasAlEquipo } from '$lib/lockedex/ajustes.js'
  import { cambiarPorVariocolor } from '$lib/lockedex/cambios.js'
  import { activeGame as runActivaSel } from '$lib/store'
  const reglasRun = typeof window !== 'undefined' ? leerReglas(localStorage.getItem('nuzlocke')) : {}
  // Lockedex: método, niveles y probabilidad de cada Pokémon en esta zona (juegos oficiales, de PokeAPI)
  import { cargarEncuentros, resumenEspecie } from '$lib/lockedex/encuentros.js'
  import { randomActivo, encuentrosRandom } from '$lib/lockedex/random/registro.js'
  import { norm as normLx } from '$lib/lockedex/datos.js'
  // Modo sin spoilers: no se enseña qué sale en la zona hasta que apuntas el encuentro o la revelas
  import { spoilers, revelados, revelar, verZona } from '$lib/lockedex/spoilers.js'
  let encuentrosZona = null
  $: zonaOculta = !verZona($spoilers, $revelados, location)
  $: metodosZona = zonaOculta ? null : encuentrosZona
  const esLx = idioma() === 'es'
  const comoSaleDe = (option, mapa) => (mapa && option ? resumenEspecie(mapa[normLx(option.alias || option.name || '')], location, esLx) : null)
  const nombreExtra = (sufijo) => `${traducirNombre(locationName || location)} · ${sufijo}`
  export let id,
    store,
    location,
    locationName = '',
    type = '',
    infolink = ''

  import { nonnull, equal as oEqual } from '$utils/obj'

  import { read, readdata, patch, getTeams } from '$lib/store'
  import { capitalise } from '$lib/utils/string'

  import { fly } from 'svelte/transition'
  import { Natures, NaturesMap } from '$lib/data/natures'
  import { NuzlockeStates, NuzlockeGroups } from '$lib/data/states'
  import { IconButton, Input } from '$lib/components/core'
  import { Wrapper as SettingsWrapper } from '$lib/components/Settings'

  import AutoCompleteV2 from '$c/core/AutoCompleteV2.svelte'
  import Popover from '$lib/components/core/Popover.svelte'

  import { PIcon, Icon } from '$c/core'
  import {
    Chevron,
    Add,
    Ball,
    Plus,
    Minus,
    Delete,
    Deceased,
    External,
    Bin,
    Hide,
    Dots,
    Map,
    Search,
    LongGrass
  } from '$icons'

  import { createEventDispatcher, onMount, getContext } from 'svelte'

  let selected, nickname, status, nature, hidden, death
  let prevstatus = 'loading'

  // Search text bindings for ACs
  let search, statusSearch, natureSearch

  export let encounters = []
  let encounterItems = []

  // Con una ROM aleatoria de Lockedex, lo que sale en la zona es lo de su registro
  const conRandom = typeof localStorage !== 'undefined' && !!randomActivo()
  let especiesRandom = null
  $: listaEncuentros = especiesRandom || encounters || []
  const encounterF = (_) =>
    getPkmns(listaEncuentros).then((e) =>
      (listaEncuentros || []).map((id) => e[id]).filter((i) => i)
    )

  let Particles, EvoModal, DeathModal
  onMount(() => {
    const [data, claveJuego] = readdata()
    if (conRandom)
      encuentrosRandom().then((r) => {
        encuentrosZona = r.zonas?.[location] || null
        especiesRandom = r.especies?.[location] || null
      })
    else cargarEncuentros(claveJuego).then((m) => (encuentrosZona = m?.[location] || null))
    const loc = data[location]
    if (typeof loc?.pokemon !== 'undefined') {
      const o = {
        ...loc,
        alias: loc.pokemon,
        sprite: loc.pokemon,
        label: capitalise(loc.pokemon)
      }
      selected = o
    }

    import('$lib/components/particles').then((m) => (Particles = m.default))
    import('$lib/lockedex/EscenaEvolucion.svelte').then(
      (m) => (EvoModal = m.default)
    )
    import('$lib/lockedex/EscenaMuerte.svelte').then(
      (m) => (DeathModal = m.default)
    )
    prevstatus = null
  })

  const { getAllPkmn, getPkmn, getPkmns, getEncounterablePkmn } = getContext('game')
  const dispatch = createEventDispatcher()

  let loading = true
  let dupelines = new Set(),
    misslines = new Set()

  let team, inteam

  getTeams((t) => (team = t.team))

  let resetd, hiddenLength
  let especiePendiente = null
  $: avisoFila = $avisosFila?.[location]
  store &&
    store.subscribe(
      read((data) => {
        hiddenLength = data?.__hidden?.length

        const getStateMons = (data, stateGroup) => {
          return Object.values(data)
            .filter((p) => p && (!p.status || stateGroup.includes(p?.status)))
            .map((p) => p.pokemon)
            .filter((i) => i)
        }

        getPkmns(getStateMons(data, NuzlockeGroups.Dupes)).then(
          (p) => (dupelines = new Set(Object.values(p).map((p) => p?.evoline)))
        )
        getPkmns(getStateMons(data, NuzlockeGroups.MissDupes)).then(
          (p) => (misslines = new Set(Object.values(p).map((p) => p?.evoline)))
        )

        if (!!resetd && !data[location]) {
          handleClear()
          return
        }

        const pkmn = data[location]
        if (!pkmn) return

        resetd = pkmn

        status = pkmn.status ? NuzlockeStates[pkmn.status] : null
        nature = pkmn.nature ? NaturesMap[pkmn.nature] : null
        hidden = pkmn.hidden
        nickname = pkmn.nickname
        death = pkmn.death
        if (pkmn.pokemon && pkmn.pokemon !== selected?.alias) {
          // Mientras llega la especie nueva (p. ej. una evolución que trae el .sav) no se escribe la fila:
          // si no, se guardaba otra vez la especie vieja con el mote y la naturaleza nuevos
          especiePendiente = pkmn.pokemon
          getPkmn(pkmn.pokemon).then((p) => {
            selected = p
            especiePendiente = null
            loading = false
          })
        } else if (pkmn.pokemon) loading = false
      })
    )

  // Campos del encuentro que maneja la fila (el resto los ponen otras partes de Lockedex)
  const DE_LA_FILA = ['id', 'pokemon', 'status', 'nature', 'location', 'nickname', 'hidden', 'death']
  const soloDeLaFila = (e) => (e ? Object.fromEntries(Object.entries(e).filter(([k]) => DE_LA_FILA.includes(k))) : e)

  $: {
    const topatch = nonnull({
    id,
    pokemon: selected?.alias,
    status: status?.id,
    nature: nature?.id,
    location: locationName || location,
    ...(nickname ? { nickname } : {}),
    ...(hidden ? { hidden: true } : {}),
    ...(status?.id === 5 && death ? { death } : {})
  });

  if (selected && !especiePendiente && !oEqual(topatch, soloDeLaFila(resetd))) {
    console.log('Patching', location);
    // estado de antes del cambio (al guardar, la suscripción ya pone resetd al nuevo)
    const estadoAntes = +resetd?.status
    // Lockedex: la fila solo escribe sus campos y respeta el resto del encuentro (la marca del huevo del
    // Egglocke, la herencia del Genlocke…). Antes lo reescribía entero y los borraba
    store.update((data) => {
      const d = JSON.parse(data)
      const resto = Object.fromEntries(Object.entries(d[location] || {}).filter(([k]) => !DE_LA_FILA.includes(k)))
      return JSON.stringify({ ...d, [location]: { ...resto, ...topatch } })
    });

    // Remove from team if marked as dead
    if (status?.id === 5 && (team || []).includes(location)) {
      store.update(patch({ __team: team.filter((loc) => loc !== location) }));
    }

    // Captura nueva (o regalo, intercambio, shiny) con hueco en el equipo: entra sola
    const OBTENIDO = [1, 2, 3, 6]
    if (OBTENIDO.includes(status?.id) && !OBTENIDO.includes(estadoAntes) && !(team || []).includes(location) && (team || []).filter(Boolean).length < 6 && capturasAlEquipo($runActivaSel)) {
      store.update(patch({ __team: [...(team || []).filter(Boolean), location] }));
    }
  }

  inteam = (team || []).includes(location);
  }

  const onhide = () => {
    if (
      !hiddenLength &&
      !window.confirm(
        `Hiding a location will delete all encounter data for this location and prevent it from appearing in this run.\n\nYou can reset hidden locations from "Settings".\n\nAre you sure you want to hide ${location}?`
      )
    )
      return

    handleClear()
    dispatch('hide', { id: location })
  }

  const onnew = () => dispatch('new', { id })
  const onextra = (sufijo) => () => dispatch('new', { id, name: nombreExtra(sufijo) })
  const ondelete = () => {
    if (
      selected &&
      !confirm(
        `You are about to delete a custom location - this will also delete your Pokémon, ${selected.name}. Are you sure you wish to continue?`
      )
    )
      return

    handleClear()
    dispatch('delete', { id: location })
  }

  function setTeam(team) {
    store.update(patch({ __team: team.slice(0, 6) }))
  }

  /** Team management */
  function handleTeamAdd() {
    setTeam((team || []).filter((i) => i !== location).concat(location))
  }

  function handleTeamRemove() {
    setTeam((team || []).filter((i) => i !== location))
  }

  function handleClear() {
    status = nickname = selected = death = resetd = null
    search = statusSearch = natureSearch = null
    store.update(
      patch({
        [location]: {},
        __team: team.filter((i) => i !== location).slice(0, 6)
      })
    )
  }

  let statusComplete = false
  const handleStatus = (sid) => () => {
    const cb = (data) => {
      if (NuzlockeGroups.Unavailable.includes(status?.id)) handleTeamRemove()
      if (NuzlockeGroups.Dead.includes(status?.id)) death = data

      status = NuzlockeStates[sid]
      _animateStatus(sid)
    }

    if (sid === 5) return handleDeath(cb)
    else cb()
  }

  const _animateStatus = (sid) => {
    if (sid === 2 || sid === 3) statusComplete = ['parcel', 'profs-letter']
    if (sid === 1)
      statusComplete = ['poke-ball', 'friend-ball', 'heavy-ball', 'master-ball']
    if (sid === 5)
      statusComplete = [
        'thick-club',
        'quick-claw',
        'rare-bone',
        'dragon-fang',
        'sharp-beak'
      ]
    if (sid === 6)
      statusComplete = [
        'health-av-candy',
        'tapunium-z--held',
        'revive',
        'electric-gem',
        'max-revive'
      ]
    if (sid === 100)
      statusComplete = ['revival-herb', 'revival-herb', 'starf-berry']
    if (sid === 200)
      statusComplete = ['thunder-stone', 'fire-stone', 'water-stone']
  }

  const { open } = getContext('simple-modal')
  let evoComplete = false
  const handleSplitEvolution = (base, evolutions) =>
    open(EvoModal, { evolutions, base, nickname, select: handleSingleEvolution })
  const handleSingleEvolution = async (id) =>
    getPkmn(id).then((p) => {
      selected = p
      evoComplete = true
      _animateStatus(200)
    })

  const handleEvolution = (base, evos) => async () =>
    handleSplitEvolution(base, evos)
  // Lockedex: escena «¡Un Pokémon salvaje!» para apuntar el encuentro de la zona
  let EscenaEncuentro
  const abrirEncuentro = async (conMote) => {
    EscenaEncuentro ||= (await import('$lib/lockedex/EscenaEncuentro.svelte')).default
    const candidatos = zonaOculta || (reglasRun.randomlocke && !especiesRandom) ? [] : await encounterF().catch(() => [])
    open(EscenaEncuentro, {
      zona: location,
      candidatos,
      metodos: metodosZona,
      oculta: zonaOculta,
      revelarZona: async () => {
        revelar('zonas', location)
        return { candidatos: await encounterF().catch(() => []), metodos: encuentrosZona }
      },
      buscarTodos: () => getEncounterablePkmn(),
      repetidos: dupelines,
      conMote: !!conMote,
      elegir: ({ pokemon, estado, mote }) => {
        selected = pokemon
        if (conMote && mote) nickname = mote
        status = NuzlockeStates[estado]
        _animateStatus(estado)
      }
    })
  }

  const handleDeath = (submit) =>
    open(DeathModal, { submit, pokemon: selected, nickname })

  const handleReveal = () => {
    hidden = false
    _animateStatus(100)
  }

  $: gray = NuzlockeGroups.Unavailable.includes(status?.id)
</script>

<SettingsWrapper id="nickname-clause" let:setting={nicknames}>
  <div
    class:lg:grid-cols-8={nicknames}
    class:lg:grid-cols-6={!nicknames}
    class="lx-fila relative flex grid w-full grid-cols-2 gap-y-3 gap-x-2 md:grid-cols-4 md:gap-y-2 lg:grid-cols-8 lg:gap-y-0"
  >
    {#if !$$slots.location && selected && !(selected.hidden || hidden) && (selected.imgId || selected.sprite)}
      <span class="lx-ficha-lado" aria-hidden="true">
        <img
          use:recorte
          class="lx-ficha-sprite"
          class:lx-ficha-caido={status?.id === 5}
          src={createImgUrl(selected, { ext: 'png', shiny: status?.id === 6 })}
          alt=""
          on:error={(e) => (e.currentTarget.src = UNOWN)}
        />
        <span class="lx-ficha-datos">
          {#if status && SELLO[status.id]}
            <span class="lx-sello" style="--c: {SELLO[status.id][2]}">{t(SELLO[status.id][0], SELLO[status.id][1])}</span>
          {/if}
          {#if nature?.value?.length}
            <span class="lx-chip-nat"><b>↑</b>{abrev(nature.value[0])} <i>↓</i>{abrev(nature.value[1])}</span>
          {:else if nature}
            <span class="lx-chip-nat">{t('neutra', 'neutral')}</span>
          {/if}
        </span>
      </span>
    {/if}

    <span class="location group relative z-50">
      {#if avisoFila?.length}
        <!-- esta fila rompe una regla (los avisos completos están arriba, en los avisos de la partida) -->
        <span class="lx-fila-aviso" title={avisoFila.join('\n')}>!</span>
      {/if}
      {#if $$slots.location}
        <slot name="location" />
      {:else}
        {location}
      {/if}
      {#if !selected && !especiePendiente}
        <!-- Lockedex: «¡Un Pokémon salvaje!» (también se puede escribir a mano en el buscador) -->
        <button class="lx-salvaje" on:click={() => abrirEncuentro(nicknames)} title={t('¡Un Pokémon salvaje! Elige qué ha salido', 'A wild Pokémon! Pick what appeared')} aria-label={t('Apuntar encuentro', 'Log encounter')} data-lx-original>
          <Icon icon={LongGrass} height="1.25rem" />
        </button>
      {/if}
    </span>

    <SettingsWrapper id="encounter-suggestions" let:setting={suggest}>
      <SettingsWrapper id="dupe-clause" let:setting={dupes}>
        <SettingsWrapper id="missed-dupes" let:setting={missdupes}>
          {#if selected && (selected.hidden || hidden)}
            <button
              class="group relative col-span-2 m-0 inline-flex w-11/12 items-center justify-between overflow-hidden rounded-lg border-2 pr-3 transition-colors hover:border-lime-500 dark:border-gray-600 dark:bg-transparent dark:hover:border-lime-400 dark:hover:bg-gray-700/25 sm:w-full sm:text-xs"
              on:click={handleReveal}
            >
              <div
                class="inline-flex items-center opacity-50 blur grayscale dark:opacity-100"
              >
                <PIcon
                  className="-my-2 sm:-my-3 -mx-2"
                  name={selected.sprite}
                />
                <span>{selected.name}</span>
              </div>
              <span
                class="tracking-wide text-gray-400 group-hover:text-lime-500 dark:text-gray-200 dark:group-hover:text-lime-400"
                >Reveal</span
              >
              <Icon
                icon={LongGrass}
                height="1.4rem"
                class="absolute left-0.5 -bottom-1.5 text-gray-200 transition-colors group-hover:animate-shake group-hover:text-lime-400 dark:text-gray-700 dark:group-hover:text-lime-500 max-sm:animate-shake max-sm:text-lime-400 dark:max-sm:text-lime-500"
              />
              <Icon
                icon={LongGrass}
                height="1.4rem"
                class="absolute left-7 -bottom-1.5 text-gray-200 transition-colors group-hover:animate-shake group-hover:text-lime-400 dark:text-gray-700 dark:group-hover:text-lime-500 max-sm:animate-shake max-sm:text-lime-400 dark:max-sm:text-lime-500"
              />
              <Icon
                icon={LongGrass}
                height="2.5rem"
                class="absolute left-1.5 -bottom-3 text-gray-300 transition-colors group-hover:animate-shake group-hover:text-lime-500 dark:text-gray-600 dark:group-hover:text-lime-400 max-sm:animate-shake max-sm:text-lime-500 dark:max-sm:text-lime-400"
              />
            </button>
          {:else}
            {@const fetchSearch = (search && search !== selected) || !suggest || zonaOculta}

            <AutoCompleteV2
              inset={selected ? true : '2.4em'}
              itemF={(_) => (fetchSearch ? getEncounterablePkmn() : encounterF())}
              max={fetchSearch ? 16 : (listaEncuentros || []).length}
              on:change={(_) => (search = null)}
              bind:search
              bind:selected
              id="{location} Encounter"
              name="{location} Encounter"
              placeholder="Find encounter"
              class="col-span-2 w-11/12 sm:w-full"
            >
              <span
                class="flex h-8 items-center px-4 py-5 md:py-6"
                class:hidden={dupes === 2 &&
                  (missdupes ? misslines : dupelines).has(option?.evoline)}
                class:dupe={(dupes === 1 || (reglasRun.especie && dupes !== 2)) &&
                  (missdupes ? misslines : dupelines).has(option?.evoline)}
                aria-label={label}
                slot="option"
                let:option
                let:label
              >
                <PIcon
                  name={option?.sprite}
                  className="transform -mb-4 -ml-6 -mt-5 -mr-2"
                />
                <!-- nombre y, debajo, «repetido» y cómo se encuentra: así no se pisan en las listas estrechas -->
                <span class="lx-opcion-texto" title={comoSaleDe(option, metodosZona)?.detalle || null}>
                  <span class="lx-opcion-nombre">{@html label}</span>
                  {#if ((dupes === 1 || (reglasRun.especie && dupes !== 2)) && (missdupes ? misslines : dupelines).has(option?.evoline)) || comoSaleDe(option, metodosZona)}
                    <span class="lx-opcion-sub text-tiny">
                      {#if (dupes === 1 || (reglasRun.especie && dupes !== 2)) && (missdupes ? misslines : dupelines).has(option?.evoline)}<span class="dupe__span">{t('repetido', 'dupe')}</span>{#if comoSaleDe(option, metodosZona)} · {/if}{/if}{#if comoSaleDe(option, metodosZona)}<span class="lx-opcion-metodo">{comoSaleDe(option, metodosZona).linea}</span>{/if}
                    </span>
                  {/if}
                </span>
              </span>

              <svelte:fragment slot="icon" let:iconClass>
                {#if selected}
                  <div class="absolute left-4 top-2 z-50">
                    {#if statusComplete}
                      <Particles
                        amount={Math.round(Math.random() * 4) +
                          Math.pow(statusComplete.length, 2)}
                        icons={statusComplete}
                        on:end={() => (statusComplete = false)}
                      />
                    {/if}
                  </div>

                  <PIcon
                    name={selected.sprite}
                    className="{gray ? 'grayscale' : ''} -left-2 {iconClass}"
                  />
                {:else}
                  <Icon
                    inline={true}
                    height="0.7em"
                    icon={Search}
                    class="left-3 fill-current text-gray-500 {iconClass}"
                  />
                {/if}
              </svelte:fragment>
            </AutoCompleteV2>
          {/if}
        </SettingsWrapper>
      </SettingsWrapper>
    </SettingsWrapper>

    <SettingsWrapper id="nickname-clause" on="1">
      <Input
        rounded
        bind:value={nickname}
        name="{location} Nickname"
        placeholder="Nickname"
        className="col-span-2 {!selected || hidden || status?.id === 4
          ? 'hidden sm:block'
          : ''}"
      />
    </SettingsWrapper>

    <SettingsWrapper id="permadeath" on="1" condition={status?.id === 5}>
      <div
        class="flex h-10 cursor-not-allowed items-center rounded-lg border-2 text-sm text-gray-800 shadow-sm dark:border-gray-600 dark:text-gray-200"
      >
        <Icon
          inline={true}
          class="mx-2 fill-current"
          icon={NuzlockeStates[5].icon}
        />
        Dead
      </div>

      <svelte:fragment slot="else">
        <AutoCompleteV2
          itemF={(_) => Object.values(NuzlockeStates)}
          labelF={(_) => traducirNombre(_.state)}
          inset={status ? '2rem' : null}
          bind:search={statusSearch}
          bind:selected={status}
          id="{location} Status"
          name="{location} Status"
          placeholder="Status"
          class="{!selected || hidden ? 'hidden sm:block' : ''} {status?.id ===
          4
            ? 'col-span-2 sm:col-span-1'
            : 'col-span-1'}"
        >
          <svelte:fragment slot="icon" let:iconClass let:selected>
            {#if selected}
              <Icon
                inline={true}
                class="{iconClass} left-3 fill-current"
                icon={selected.icon}
              />
            {/if}
          </svelte:fragment>

          <div
            on:click={handleStatus(option.id)}
            class="inline-flex items-center py-2 pr-3 pl-1 md:py-3"
            slot="option"
            let:option
            let:label
          >
            <Icon
              inline={true}
              icon={option.icon}
              class="mr-2 transform fill-current md:scale-125"
            />
            {@html label}
          </div>
        </AutoCompleteV2>
      </svelte:fragment>
    </SettingsWrapper>

    <AutoCompleteV2
      itemF={(_) => Natures}
      labelF={(n) => traducirNombre(n?.label || n)}
      max={Natures.length}
      bind:search={natureSearch}
      bind:selected={nature}
      id="{location} Nature"
      name="{location} Nature"
      placeholder="Nature"
      class="col-span-1 {!selected || status?.id === 4 || hidden
        ? 'hidden sm:block'
        : ''}"
    >
      <div
        class="group -mx-1 flex inline-flex w-full items-center justify-between py-2 px-1 md:py-3"
        slot="option"
        let:option
        let:label
      >
        <span>{@html label}</span>
        {#if option.value.length}
          <span
            class="-my-4 -mr-3 flex items-end gap-x-2 text-tiny text-xs sm:flex-col sm:gap-x-0"
          >
            <span
              class="inline-flex items-center justify-end text-orange-400 dark:group-hover:text-orange-800"
            >
              {option.value[0]}
              <Icon inline={true} icon={Chevron} class="fill-current" />
            </span>
            <span
              class="inline-flex items-center text-blue-300 dark:group-hover:text-blue-600"
            >
              {option.value[1]}
              <Icon
                inline={true}
                icon={Chevron}
                class="rotate-180 transform fill-current"
              />
            </span>
          </span>
        {/if}
      </div>
    </AutoCompleteV2>

    <span class="inline-flex gap-x-2 text-left">
      {#if selected && status && status.id !== 4 && status.id !== 5}
        <IconButton
          rounded
          src={Deceased}
          title={t(`Marcar a ${selected.name} como caído`, `Kill ${selected.name}`)}
          track="kill"
          on:click={handleStatus(5)}
          containerClassName={!selected || hidden ? 'hidden sm:block' : ''}
        />
      {/if}

      {#if selected && !hidden && !status}
        <IconButton
          rounded
          name="poke-ball"
          color="orange"
          className="-translate-y-0.5"
          containerClassName={!selected ? 'hidden sm:block' : ''}
          on:click={handleStatus(1)}
          title={t(`Capturar a ${selected.name}`, `Capture ${selected.name}`)}
        />
      {/if}

      {#if selected && !hidden && selected?.evos?.length && (!status || NuzlockeGroups.Available.includes(status.id))}
        <IconButton
          rounded
          name="dawn-stone"
          className="-translate-y-0.5"
          containerClassName={!selected ? 'hidden sm:block' : ''}
          color="green"
          title={t(`Evolucionar a ${selected.name}`, `Evolve ${selected.name}`)}
          on:click={handleEvolution(selected.sprite, selected.evos)}
        />
      {/if}

      {#if selected && !hidden && (inteam || team.length < 6) && status && NuzlockeGroups.Available.includes(status.id)}
        <IconButton
          rounded
          src={Ball}
          className="transform scale-125"
          containerClassName="relative"
          color="sky"
          title={inteam
            ? t(`Quitar a ${selected.name} del equipo`, `Remove ${selected.name} from your team`)
            : t(`Meter a ${selected.name} en el equipo`, `Add ${selected.name} to your team`)}
          on:click={inteam ? handleTeamRemove : handleTeamAdd}
        >
          <Icon
            class="absolute right-0.5 top-0.5 scale-75 transform rounded-full bg-white dark:bg-gray-800"
            inline
            icon={inteam ? Minus : Plus}
          />
        </IconButton>
      {/if}

      <Popover
        title="Open contextual menu"
        className="absolute top-16 mt-0.5 right-1 sm:top-0 sm:relative "
      >
        <Icon inline={true} height="1.4em" icon={Dots} class="fill-current" />

        <ul
          in:fly={{ duration: 250, x: 50 }}
          class="popover flex w-44 flex-col divide-y rounded-xl bg-white pt-2 shadow-lg dark:divide-gray-600 dark:bg-gray-900"
          slot="popover"
        >
          <strong
            class="inline-flex w-full items-center justify-between px-4 pb-2"
          >
            {locationName || location}
            <Icon inline={true} icon={Map} class="fill-current" />
          </strong>

          <li>
            <button on:click={onnew}>
              <Icon inline={true} icon={Add} class="mr-2 fill-current" />
              {t('Añadir lugar', 'Add Location')}
            </button>
          </li>
          {#if reglasRun.regalos && status?.id === 2}
            <li data-lx-original>
              <button on:click={onextra('extra')} title="Cláusula de regalos: el regalo no gasta el encuentro de la zona">
                <Icon inline={true} icon={Add} class="mr-2 fill-current" />
                Encuentro extra (regalo)
              </button>
            </li>
          {/if}
          {#if reglasRun.variocolorCambio && [1, 2, 3].includes(status?.id)}
            <li data-lx-original>
              <button on:click={() => cambiarPorVariocolor($runActivaSel, location)} title="Variocolor intercambiable: el shiny ocupa el sitio del normal, que no puede haber muerto">
                <Icon inline={true} icon={Add} class="mr-2 fill-current" />
                {t('Cambiar por variocolor', 'Swap for shiny')}
              </button>
            </li>
          {/if}
          {#if reglasRun.variocolor}
            <li data-lx-original>
              <button on:click={onextra('variocolor')} title="Cláusula variocolor: un shiny siempre se puede capturar">
                <Icon inline={true} icon={Add} class="mr-2 fill-current" />
                Variocolor extra
              </button>
            </li>
          {/if}
          {#if reglasRun.estaticos}
            <li data-lx-original>
              <button on:click={onextra('estático')} title="Los estáticos y legendarios no gastan el encuentro de la zona">
                <Icon inline={true} icon={Add} class="mr-2 fill-current" />
                Estático extra
              </button>
            </li>
          {/if}

          <SettingsWrapper id="permadeath" on="1" condition={status?.id === 5}>
            <li slot="else">
              <button on:click={handleClear}>
                <Icon inline={true} icon={Delete} class="mr-2 fill-current" />
                {t('Borrar encuentro', 'Clear Encounter')}
              </button>
            </li>
          </SettingsWrapper>

          {#if type === 'custom'}
            <li>
              <button on:click={ondelete}>
                <Icon inline={true} icon={Bin} class="mr-2 fill-current" />
                {t('Borrar lugar', 'Delete Location')}
              </button>
            </li>
          {/if}

          {#if type !== 'custom' && type !== 'starter'}
            <li>
              <button on:click={onhide}>
                <Icon inline={true} icon={Hide} class="mr-2 fill-current" />
                Hide Location
              </button>
            </li>
          {/if}

          {#if selected && !hidden && selected?.evos?.length && (!status || NuzlockeGroups.Available.includes(status.id))}
            <li>
              <button
                class="inline-flex"
                on:click={handleEvolution(selected.sprite, selected.evos)}
              >
                <PIcon
                  className="transform scale-75 -mr-2 -ml-1.5 -my-1 grayscale"
                  type="item"
                  name="dawn-stone"
                />
                <span class="ml-0.5">{traducirNombre('Evolve')} {nickname || selected.name}</span>
              </button>
            </li>
          {/if}

          {#if selected && !hidden && !status}
            <li>
              <button class="inline-flex" on:click={handleStatus(1)}>
                <PIcon
                  className="transform scale-75 -mr-2 -ml-1.5 -my-1 grayscale"
                  type="item"
                  name="poke-ball"
                />
                {t(`Capturar a ${selected.name}`, `Capture ${selected.name}`)}
              </button>
            </li>
          {/if}

          {#if selected && !hidden && (inteam || team.length < 6) && status && NuzlockeGroups.Available.includes(status.id)}
            <li>
              <button
                class="inline-flex"
                title={inteam
                  ? t(`Quitar a ${selected.name} del equipo`, `Remove ${selected.name} from your team`)
                  : t(`Meter a ${selected.name} en el equipo`, `Add ${selected.name} to your team`)}
                on:click={inteam ? handleTeamRemove : handleTeamAdd}
              >
                <span class="relative mr-2">
                  <Icon inline icon={Ball} class="scale-125 transform" />
                  <Icon
                    class="group-bg absolute -right-1.5 -top-1 scale-75 transform rounded-full bg-white dark:bg-gray-900"
                    inline
                    icon={inteam ? Minus : Plus}
                  />
                </span>
                {inteam ? traducirNombre('Remove from Team') : traducirNombre('Add to Team')}
              </button>
            </li>
          {/if}

          {#if infolink && !zonaOculta}
            <li>
              <a
                href={infolink}
                title="Pokémon DB Link for {location}"
                rel="noreferrer"
                target="_blank"
              >
                <Icon
                  inline={true}
                  icon={External}
                  class="-mt-0.5 mr-2 inline fill-current"
                />
                {t('Información de la zona', 'Route Info')}
              </a>
            </li>
          {/if}
        </ul>
      </Popover>
    </span>
  </div>
</SettingsWrapper>

<style lang="postcss">
  .lx-fila-aviso {
    position: absolute;
    left: -12px;
    top: 0;
    z-index: 2;
    width: 18px;
    height: 18px;
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 12px;
    line-height: 14px;
    text-align: center;
    color: #403000;
    background: #ffc830;
    border: 2px solid #283850;
    clip-path: polygon(2px 0, calc(100% - 2px) 0, 100% 2px, 100% calc(100% - 2px), calc(100% - 2px) 100%, 2px 100%, 0 calc(100% - 2px), 0 2px);
    cursor: help;
    animation: lx-fila-aviso 1s steps(1, end) infinite;
  }
  @keyframes lx-fila-aviso {
    50% {
      background: #ffe080;
    }
  }

  /* Fila en una línea (ventana de 1024 px o más): columnas con su ancho en vez de ocho iguales, para
     que el estado («Intercambiado») quepa entero, el lugar no se corte y los botones de la derecha no
     se salgan de la ficha. Las de ancho fijo mantienen las filas alineadas entre sí. */
  @media (min-width: 1024px) {
    .lx-fila:global(.lg\:grid-cols-8) {
      grid-template-columns: 112px minmax(0, 1fr) minmax(0, 1fr) minmax(0, 0.75fr) minmax(0, 0.75fr) 148px minmax(96px, 1fr) 150px;
    }
    .lx-fila:global(.lg\:grid-cols-6) {
      grid-template-columns: 112px minmax(0, 1.2fr) minmax(0, 1.2fr) 148px minmax(96px, 1fr) 150px;
    }
    .lx-fila {
      column-gap: 6px;
    }
    .location {
      margin-right: 4px !important;
      overflow-wrap: anywhere;
    }
  }

  /* Ficha al lado de la fila (solo con la ventana ancha, donde hay sitio a la izquierda) */
  .lx-ficha-lado {
    display: none;
  }
  @media (min-width: 1200px) {
    .lx-ficha-lado {
      position: absolute;
      right: calc(100% + 10px);
      top: 50%;
      transform: translateY(-50%);
      display: flex;
      align-items: center;
      gap: 4px;
      width: 150px;
      justify-content: flex-end;
      pointer-events: none;
    }
  }
  .lx-ficha-sprite {
    /* recortado a su dibujo (use:recorte), así que ya llena su hueco */
    width: 56px;
    height: 56px;
    margin: -4px 0;
    object-fit: contain;
    image-rendering: pixelated;
    filter: drop-shadow(2px 2px 0 rgba(0, 0, 0, 0.18));
  }
  .lx-ficha-caido {
    filter: grayscale(1) opacity(0.55);
  }
  .lx-ficha-datos {
    order: -1;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 3px;
  }
  /* Sello de goma: torcido, con el color del estado */
  .lx-sello {
    transform: rotate(-6deg);
    padding: 1px 4px 0;
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 12px;
    line-height: 13px;
    letter-spacing: 1px;
    color: var(--c);
    border: 2px solid var(--c);
    background: color-mix(in srgb, var(--c) 10%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 35%, transparent);
  }
  .lx-chip-nat {
    padding: 0 4px;
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 12px;
    line-height: 14px;
    color: var(--lx-texto-suave);
    background: var(--lx-panel-2);
    border: 1px solid var(--lx-bisel);
  }
  .lx-chip-nat b {
    font-weight: normal;
    color: #e0503a;
  }
  .lx-chip-nat i {
    font-style: normal;
    color: #3a78e0;
  }

  .lx-opcion-texto {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.1;
  }
  .lx-opcion-nombre,
  .lx-opcion-sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lx-opcion-metodo {
    opacity: 0.7;
  }
  .lx-salvaje {
    display: inline-flex;
    vertical-align: middle;
    margin-left: 4px;
    color: #58a838;
    opacity: 0.75;
  }
  .lx-salvaje:hover {
    opacity: 1;
    animation: lx-hierba 0.4s steps(4, end);
  }
  @keyframes lx-hierba {
    25% { transform: rotate(-12deg); }
    75% { transform: rotate(12deg); }
  }
  .dupe {
    @apply mr-2 text-tiny grayscale;
    opacity: 0.45;
  }

  .location {
    @apply col-span-2 mr-4 mt-4 flex h-full items-center text-lg font-medium sm:col-span-1 sm:mt-0 sm:text-sm sm:font-normal md:col-span-4 lg:col-span-1 lg:justify-end lg:text-right;
  }

  ul.popover {
    @apply text-gray-800;
  }
  .popover button,
  .popover a {
    @apply w-full cursor-pointer px-4 py-2 text-left text-tiny transition;
  }
  .popover li:hover {
    @apply text-red-400;
  }
  .popover li:last-of-type {
    @apply rounded-b-xl;
  }
  .popover li,
  .popover li :global(*) {
    @apply inline-flex items-center;
  }

  :global(.dark) ul.popover {
    @apply text-gray-50;
  }
  :global(.dark) .popover li:hover {
    @apply bg-orange-500 text-white;
  }
  :global(.dark) .popover li:hover :global(.group-bg) {
    @apply bg-orange-500 text-white;
  }
</style>
