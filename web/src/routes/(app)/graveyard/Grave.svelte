<script>
  export let pokemon,
    nickname = '',
    death = {},
    id

  import { capitalise, regionise } from '$lib/utils/string'
  import { IMG, createImgUrl } from '$utils/rewrites'
  import { recorte } from '$lib/lockedex/recorte.js'

  import GraveEpitaph from './GraveEpitaph.svelte'
  import Lapida from './Lapida.svelte'
  import { t, traducirNombre } from '$lib/lockedex/idioma'
  import { format } from '$c/DeathModal/prose'
  import { Tooltip, Picture } from '$c/core'

  import Icon from '@iconify/svelte/dist/OfflineIcon.svelte'
  import { Quote, Edit, Plus } from '$icons'

  import { getContext, createEventDispatcher } from 'svelte'
  const { getPkmn } = getContext('game')
  const dispatch = createEventDispatcher()

  let Pokemon
  $: getPkmn(pokemon).then((data) => (Pokemon = data))

  const onclick = () => dispatch('click', { pokemon, nickname, death })

  let gravehash = 0
  $: gravehash = death?.epitaph?.length || nickname?.length || pokemon?.length
  $: graveid = id + 1 || (gravehash % 12) + 1
  $: graveid = graveid === 2 ? 1 : graveid

  // Causa de la muerte en una línea, con lo que se apuntó al marcarlo como caído
  const nombreDe = (o) => (typeof o === 'string' ? o : o?.name || o?.label || o?.alias || o?.value || '')
  $: rival = nombreDe(death?.opponent)
  $: entrenador = nombreDe(death?.trainer)
  $: sitio = nombreDe(death?.location)
  $: causa = rival
    ? entrenador
      ? t(`Cayó ante el ${traducirNombre(regionise(capitalise(rival)))} de ${entrenador}`, `Fell to ${entrenador}'s ${regionise(capitalise(rival))}`)
      : t(`Cayó ante ${traducirNombre(regionise(capitalise(rival)))}`, `Fell to ${regionise(capitalise(rival))}`)
    : entrenador
    ? t(`Cayó contra ${entrenador}`, `Fell against ${entrenador}`)
    : sitio
    ? t(`Cayó en ${traducirNombre(sitio)}`, `Fell at ${sitio}`)
    : ''

  let tooltip
  $: tooltip = format(death?.epitaph, {
    pokemon: { name: regionise(capitalise(pokemon)) },
    nickname,
    ...death
  })
</script>

<div
  on:click={onclick}
  on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onclick(e))}
  role="button"
  tabindex="0"
  class="grave group z-20 mx-auto mt-10 h-48 w-36 scale-150 transform cursor-pointer md:scale-100"
>
  <!-- Epitaph tooltip -->
  {#if tooltip}
    {#key tooltip}
      <Tooltip>{tooltip}</Tooltip>
    {/key}
  {/if}

  <!-- Tombstone Image -->
  <Lapida variante={graveid} semilla={gravehash + (nickname || pokemon || '').length * 7} />

  {#if causa}
    <p class="lx-causa epitaph" role="note">{causa}</p>
  {/if}

  <!-- Añadir o editar: dentro de la piedra, por encima de la hierba, que antes lo tapaba. Sale al pasar por
       encima o con el foco, que es cuando su fila queda delante; si no, las filas de delante lo cortaban -->
  <div
    class="absolute bottom-6 right-0 z-30 w-full opacity-0 text-center transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
  >
    <span
      class="lx-epitafio-boton inline-flex items-center gap-x-1"
    >
      {#if tooltip}
        <Icon inline icon={Edit} />
        {t('Editar', 'Click to edit')}
      {:else}
        <Icon inline icon={Plus} />
        {t('Añadir epitafio', 'Add epitaph')}
      {/if}
    </span>
  </div>

  <!-- Grave data container - Lvl / Image / Name -->

  <div
    class="absolute top-1/2 left-1/2 flex w-full -translate-y-1/2 -translate-x-1/2 flex-col items-center justify-end gap-1"
  >
    {#if death?.lvl}
      <p class="lvl top-2 z-20 !text-lg max-md:hidden">
        {#if death?.lvl?.from && death?.lvl?.to}
          <small>{t('Nv', 'Lv')}</small>{death?.lvl?.from}-<small>{t('Nv', 'Lv')}</small>{death?.lvl?.to}
        {:else if death?.lvl?.to}
          {t('Murió', 'Died')} <small>{t('Nv', 'Lv')}</small>{death?.lvl?.to}
        {/if}
      </p>
    {/if}

    {#if Pokemon}
      <img
        use:recorte
        class="pkmn z-10 -mt-4 -mb-7 mix-blend-darken"
        alt="{nickname} the {pokemon}"
        src={createImgUrl(Pokemon, { ext: 'png' })}
      />
    {/if}

    <slot name="badges" />

    <p class="z-20 pt-4 text-center">
      {#if nickname}
        {capitalise(nickname)} <br /> <span class="lx-especie">{traducirNombre(regionise(capitalise(pokemon)))}</span>
      {:else}
        {traducirNombre(regionise(capitalise(pokemon)))}
      {/if}
    </p>
  </div>
</div>


{#if death?.epitaph}
  <GraveEpitaph {death} {pokemon} {nickname} on:edit={onclick}>
    <slot slot="badges" name="badges" />
  </GraveEpitaph>
{/if}

<style>
  p:not(.epitaph) {
    @apply w-full text-center font-mono text-base leading-3 text-gray-100;
    text-shadow: 1px 1px 0 rgba(0, 0, 0, 0.75);
  }

  .grave {
    @apply transition-all;
  }

  .pkmn {
    @apply z-20 grayscale;
  }

  .lx-epitafio-boton {
    padding: 0 6px;
    font-size: 11px;
    line-height: 1.5;
    color: #f5f5f5;
    background: rgba(23, 23, 23, 0.78);
    border-radius: 4px;
  }
  .lx-especie {
    font-size: 0.8em;
    opacity: 0.85;
  }
  /* Causa de la muerte: aparece al pasar por encima de la lápida */
  .lx-causa {
    position: absolute;
    left: 50%;
    bottom: -44px;
    z-index: 40;
    width: max-content;
    max-width: 12rem;
    transform: translateX(-50%);
    padding: 3px 8px;
    font-family: 'VT323', monospace;
    font-size: 17px;
    line-height: 1;
    text-align: center;
    color: var(--lx-texto);
    background: var(--lx-panel);
    border: 2px solid var(--lx-tinta);
    border-radius: 6px;
    box-shadow: var(--lx-sombra-sm);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.15s;
  }
  .grave:hover .lx-causa {
    opacity: 1;
  }
  /* La lápida (y su fila) se ponen delante al pasar por encima, para que se lea la causa */
  .grave:hover {
    z-index: 70;
  }
  :global(.row:hover),
  :global(.row:focus-within) {
    position: relative;
    z-index: 60;
  }

  :global(.tombstone) {
    @apply absolute inset-2;
    filter: grayscale(0.8) contrast(0.7) brightness(0.8);
  }
  :global(.tombstone--1),
  :global(.tombstone--5),
  :global(.tombstone--7),
  :global(.tombstone--8),
  :global(.tombstone--9) {
    @apply absolute;
    filter: grayscale(0.8) contrast(0.5) brightness(0.6);
  }

  :global(.tombstone.tombstone--1) {
    @apply translate-y-3 translate-x-0.5 skew-x-3 scale-110 scale-x-125 transform;
  }
  :global(.tombstone.tombstone--2) {
    @apply translate-y-2 -translate-x-1 -skew-x-3 transform;
  }
  :global(.tombstone.tombstone--3) {
    @apply translate-y-1 -translate-x-1 -skew-y-2 transform;
  }
  :global(.tombstone.tombstone--4) {
    @apply -translate-y-2 skew-y-6 scale-y-110 transform;
  }
  :global(.tombstone.tombstone--5) {
    @apply translate-y-2 translate-x-1 -skew-y-1 skew-x-3 scale-90 transform;
  }
  :global(.tombstone.tombstone--6) {
    @apply -rotate-6 -skew-x-3 skew-y-6 scale-x-110 transform;
  }
  :global(.tombstone.tombstone--7) {
    @apply translate-y-2 rotate-1 -skew-x-1 -skew-y-1 scale-x-110 scale-x-90 scale-y-90 transform;
  }
  :global(.tombstone.tombstone--8) {
    @apply translate-y-2 translate-x-1 -rotate-6 skew-y-3 scale-x-75 scale-y-90 transform;
  }
  :global(.tombstone.tombstone--9) {
    @apply -translate-y-1 rotate-2 scale-y-110 scale-x-90 transform;
  }
  :global(.tombstone.tombstone--11) {
    @apply translate-y-5 -translate-x-1 -rotate-3 skew-y-3 transform;
  }
  :global(.tombstone.tombstone--12) {
    @apply translate-y-4 translate-x-1 rotate-3 skew-x-3 scale-x-90 transform;
  }

  @media (min-width: theme('screens.md')) {
    .grave:hover {
      @apply scale-110 transform;
    }

    .grave:hover .pkmn {
      filter: none;
    }
  }
</style>
