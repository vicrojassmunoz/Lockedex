<script>
  // Una fila del Randomizer como las del menú de OPCIONES de los juegos de GBA: el nombre a la izquierda y
  // los valores a la derecha, con el elegido en rojo. Debajo, la explicación del valor elegido (si la tiene).
  import { createEventDispatcher } from 'svelte'
  export let etiqueta = ''
  export let opciones = [] // [[valor, texto, explicación?], …]
  export let value
  export let disabled = false
  export let ayuda = '' // explicación fija, si el valor no trae la suya

  const dispatch = createEventDispatcher()
  const igual = (a, b) => String(a) === String(b)
  // con bind:value cambia el valor; sin él, el que la usa se entera por «cambio»
  const elegir = (v) => {
    value = v
    dispatch('cambio', v)
  }
  $: elegida = opciones.find(([v]) => igual(v, value))
  $: explicacion = elegida?.[2] || ayuda
</script>

<div class="lx-op" class:lx-op-off={disabled} role="radiogroup" aria-label={etiqueta} aria-disabled={disabled}>
  <span class="lx-op-etq">{etiqueta}</span>
  <span class="lx-op-valores">
    {#each opciones as [v, texto]}
      <button type="button" role="radio" aria-checked={igual(v, value)} class:lx-on={igual(v, value)} {disabled} on:click={() => elegir(v)}>{texto}</button>
    {/each}
  </span>
  {#if explicacion}<small class="lx-op-ayuda">{explicacion}</small>{/if}
</div>

<style>
  .lx-op {
    display: grid;
    grid-template-columns: minmax(150px, 0.8fr) minmax(0, 1.6fr);
    align-items: baseline;
    gap: 2px 14px;
    padding: 7px 0;
    border-bottom: 2px dotted #c8d0dc;
  }
  .lx-op:last-of-type {
    border-bottom: 0;
  }
  :global(.dark) .lx-op {
    border-bottom-color: #3a4658;
  }
  .lx-op-etq {
    line-height: 20px;
  }
  .lx-op-valores {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 4px;
  }
  /* Valores: texto plano; el elegido, en rojo y con la raya de abajo, como en las opciones del juego */
  .lx-op-valores button {
    padding: 0 6px;
    border: 0;
    border-bottom: 3px solid transparent;
    border-radius: 0;
    background: transparent;
    color: #8090a4;
    font: inherit;
    line-height: 22px;
    cursor: pointer;
  }
  .lx-op-valores button:hover:not(:disabled) {
    color: #283850;
  }
  .lx-op-valores button.lx-on {
    color: #d83030;
    border-bottom-color: #d83030;
  }
  :global(.dark) .lx-op-valores button {
    color: #7a8698;
  }
  :global(.dark) .lx-op-valores button:hover:not(:disabled) {
    color: #e0e6ee;
  }
  :global(.dark) .lx-op-valores button.lx-on {
    color: #ff7070;
    border-bottom-color: #ff7070;
  }
  .lx-op-valores button:focus-visible {
    outline: 2px solid #283850;
    outline-offset: 1px;
  }
  .lx-op-ayuda {
    grid-column: 2;
    font-size: 14px;
    line-height: 17px;
    opacity: 0.75;
  }
  .lx-op-off {
    opacity: 0.4;
  }
  .lx-op-off button {
    cursor: default;
  }
  @media (max-width: 640px) {
    .lx-op {
      grid-template-columns: 1fr;
    }
    .lx-op-ayuda {
      grid-column: 1;
    }
  }
</style>
