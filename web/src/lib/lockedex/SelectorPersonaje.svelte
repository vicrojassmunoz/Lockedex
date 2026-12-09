<script>
  // Selector de la foto de perfil: personajes agrupados por región y por tipo (protagonistas, líderes…),
  // con un contador de desbloqueados, un filtro y, al pulsar uno bloqueado, el cartel con cómo conseguirlo.
  // Quién desbloquea a quién está en personajes.js. Elegir un personaje disponible es un solo clic.
  import { createEventDispatcher } from 'svelte'
  import { categoriaDe, CATEGORIAS, skinsDe } from './personajes.js'

  export let regiones = [] // [{ region, avatares: [{ id, nombre }] }] (avatares.js)
  export let estados = {} // id → { ok, pendiente, oculto, texto } (personajes.js)
  export let actual = '' // avatar elegido ahora
  export let es = true

  const dispatch = createEventDispatcher()
  const img = (id) => `/assets/img/leaders/${id}.png`
  let filtro = 'todos' // todos | libres | bloqueados
  let info = null
  // Skin que enseña cada carta (id base → id de la skin). Por defecto la base, o la que tengas puesta.
  let skinVista = {}
  const vista = (base, vistas, puesto) => vistas[base] ?? (skinsDe(base).includes(puesto) ? puesto : base)

  // Lo que ya tienes puesto cuenta como disponible aunque su regla no se cumpla
  const disponible = (id) => !!estados[id]?.ok || id === actual
  const pasaFiltro = (id) => filtro === 'todos' || (filtro === 'libres' ? disponible(id) : !disponible(id))

  // Por región: los grupos con sus personajes (sin los que no salen), en el orden de CATEGORIAS
  $: secciones = regiones.map((g) => {
    const visibles = g.avatares.filter((a) => categoriaDe(a.id)) // las skins extra no cuentan aparte
    return {
      region: g.region,
      total: visibles.length,
      libres: visibles.filter((a) => disponible(a.id)).length,
      grupos: CATEGORIAS.map(([clave, nes, nen]) => ({
        clave,
        titulo: es ? nes : nen,
        lista: visibles.filter((a) => categoriaDe(a.id) === clave && pasaFiltro(a.id))
      })).filter((x) => x.lista.length)
    }
  })
  $: total = secciones.reduce((n, s) => n + s.total, 0)
  $: libres = secciones.reduce((n, s) => n + s.libres, 0)

  const pulsar = (a) => {
    if (disponible(a.id)) {
      info = null
      dispatch('elegir', a.id)
    } else info = { id: a.id, nombre: estados[a.id]?.oculto ? '???' : a.nombre, texto: estados[a.id]?.texto || '', pronto: !!estados[a.id]?.pendiente }
  }
</script>

<div class="sp-cabecera">
  <h2>{es ? 'Elige tu foto' : 'Pick your picture'}</h2>
  <span class="sp-cuenta"><b>{libres}</b> / {total} {es ? 'disponibles' : 'unlocked'}</span>
  <div class="sp-filtro" role="group">
    {#each [['todos', 'Todos', 'All'], ['libres', 'Disponibles', 'Unlocked'], ['bloqueados', 'Bloqueados', 'Locked']] as [clave, nes, nen]}
      <button class:sp-on={filtro === clave} on:click={() => (filtro = clave)}>{es ? nes : nen}</button>
    {/each}
  </div>
</div>

{#if info}
  <div class="sp-cartel" role="status">
    <img src={img(info.id)} alt="" />
    <div>
      <b>🔒 {info.nombre}</b>
      <span>{info.pronto ? '' : es ? 'Para desbloquearlo: ' : 'To unlock: '}{info.texto}</span>
    </div>
    <button on:click={() => (info = null)} aria-label={es ? 'Cerrar' : 'Close'}>✕</button>
  </div>
{/if}

{#each secciones as s}
  {#if s.grupos.length}
    <section class="sp-region">
      <h3>
        {s.region}
        <small>{s.libres}/{s.total}</small>
        <i style="width:{s.total ? (s.libres / s.total) * 100 : 0}%"></i>
      </h3>
      {#each s.grupos as g}
        <h4>{g.titulo}</h4>
        <div class="sp-rejilla">
          {#each g.lista as a}
            {@const mostrada = vista(a.id, skinVista, actual)}
            {@const skins = skinsDe(a.id)}
            {@const e = estados[mostrada] || estados[a.id] || {}}
            {@const ok = disponible(mostrada) || disponible(a.id)}
            <div class="sp-celda">
              <button
                class="sp-carta"
                class:sp-sel={skins.includes(actual)}
                class:sp-bloq={!ok}
                class:sp-oculto={!ok && e.oculto}
                on:click={() => pulsar({ id: mostrada, nombre: a.nombre })}
                title={ok ? a.nombre : e.oculto ? '???' : `${a.nombre} · ${e.texto || ''}`}
              >
                <img src={img(mostrada)} alt={ok ? a.nombre : ''} loading="lazy" />
                <span>{!ok && e.oculto ? '???' : a.nombre}</span>
                {#if !ok}<em class="sp-candado">{e.pendiente ? '⏳' : '🔒'}</em>{:else if skins.includes(actual)}<em class="sp-candado">✓</em>{/if}
              </button>
              {#if skins.length > 1 && !(!ok && e.oculto)}
                <div class="sp-skins" title={es ? 'Skins' : 'Skins'}>
                  {#each skins as sk}
                    <button class:sp-skin-on={sk === mostrada} on:click={() => (skinVista = { ...skinVista, [a.id]: sk })} aria-label={es ? 'Ver esta skin' : 'View this skin'}>
                      <img src={img(sk)} alt="" loading="lazy" />
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
    </section>
  {/if}
{/each}

<style>
  .sp-cabecera {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 16px;
    margin-bottom: 10px;
  }
  .sp-cabecera h2 {
    margin: 0;
    flex: 1 1 auto;
  }
  .sp-cuenta {
    font-size: 13px;
    color: var(--lx-texto-suave);
  }
  .sp-cuenta b {
    font-family: 'VT323', monospace;
    font-size: 22px;
    color: var(--lx-texto);
  }
  .sp-filtro {
    display: flex;
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    overflow: hidden;
  }
  .sp-filtro button {
    padding: 3px 10px;
    font-size: 12px;
    background: var(--lx-panel-2);
  }
  .sp-filtro .sp-on {
    background: var(--lx-tinta);
    color: #fff;
  }
  .sp-cartel {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    padding: 8px 12px;
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    background: var(--lx-panel-2);
    animation: sp-entra 0.18s ease-out both;
  }
  .sp-cartel div {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
  }
  .sp-cartel b {
    font-family: 'VT323', monospace;
    font-size: 22px;
  }
  .sp-cartel img {
    width: 56px;
    height: 56px;
    object-fit: contain;
    filter: grayscale(1) brightness(0.5);
  }
  .sp-region {
    margin-bottom: 14px;
  }
  .sp-region h3 {
    position: relative;
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 4px;
    padding-bottom: 4px;
    font-family: 'VT323', monospace;
    font-size: 22px;
    border-bottom: 2px solid rgba(0, 0, 0, 0.15);
  }
  .sp-region h3 small {
    font-size: 12px;
    color: var(--lx-texto-suave);
  }
  .sp-region h3 i {
    position: absolute;
    left: 0;
    bottom: -2px;
    height: 2px;
    background: var(--lx-tinta);
  }
  .sp-region h4 {
    margin: 8px 0 4px;
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--lx-texto-suave);
  }
  .sp-rejilla {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 6px;
  }
  .sp-celda {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
  }
  .sp-skins {
    display: flex;
    justify-content: center;
    gap: 3px;
  }
  .sp-skins button {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 2px solid rgba(0, 0, 0, 0.25);
    border-radius: 6px;
    background: var(--lx-panel-2);
    overflow: hidden;
  }
  .sp-skins .sp-skin-on {
    border-color: var(--lx-tinta);
  }
  .sp-skins img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top;
    image-rendering: pixelated;
  }
  .sp-carta {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 2px 3px;
    border: 2px solid transparent;
    border-radius: 10px;
    transition: transform 0.12s ease-out, border-color 0.12s;
  }
  .sp-carta:hover {
    transform: translateY(-2px);
    border-color: rgba(0, 0, 0, 0.35);
  }
  .sp-carta img {
    width: 72px;
    height: 72px;
    object-fit: contain;
    image-rendering: pixelated;
  }
  .sp-carta span {
    max-width: 100%;
    font-size: 11px;
    line-height: 1.15;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sp-sel {
    border-color: var(--lx-tinta);
    background: linear-gradient(180deg, #fff7d1, #ffe680);
    color: #1b1b1f;
  }
  .sp-bloq img {
    filter: grayscale(1) brightness(0.45);
  }
  .sp-bloq span {
    opacity: 0.6;
  }
  .sp-oculto img {
    filter: brightness(0) opacity(0.4);
  }
  .sp-candado {
    position: absolute;
    top: 1px;
    right: 3px;
    font-style: normal;
    font-size: 13px;
    line-height: 1;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
  }
  @keyframes sp-entra {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .sp-cartel {
      animation: none;
    }
    .sp-carta {
      transition: none;
    }
  }
</style>
