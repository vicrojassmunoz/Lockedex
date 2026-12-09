<script>
  // Selector de la foto de perfil: personajes agrupados por región y por tipo (protagonistas, líderes…),
  // en cartas con aire de carta Pokémon: nombre y tipo arriba, el dibujo en un marco con el color del tipo
  // y, abajo, lo que hay que hacer para tenerlo. Las skins (dos diseños de un mismo personaje) se cambian
  // con las miniaturas de la carta. Quién desbloquea a quién está en personajes.js; elegir un personaje
  // disponible es un solo clic y, en uno bloqueado, sale el cartel con cómo conseguirlo.
  import { createEventDispatcher } from 'svelte'
  import { categoriaDe, CATEGORIAS, skinsDe, tipoDe, nombreTipo } from './personajes.js'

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

  // Colores de tipo de la paleta de la app (lib/data/colors.ts); gris si el personaje no tiene tipo
  const COLOR = {
    normal: '#a8a878', fire: '#ef8030', water: '#6890f0', grass: '#78c84f', electric: '#f9d030', ice: '#99d8d8',
    fighting: '#c03128', poison: '#a040a0', ground: '#e0c068', flying: '#a790f0', psychic: '#f85888', bug: '#a8b820',
    rock: '#b7a039', ghost: '#705898', dragon: '#7038f8', dark: '#6f5848', steel: '#b8b8d0', fairy: '#f0b6bc'
  }
  // Etiqueta de cada skin según de dónde sale el sprite
  const ERA = { frlg: ['Kanto', 'Kanto'], gs: ['Johto', 'Johto'], rs: ['Hoenn', 'Hoenn'], dp: ['Sinnoh', 'Sinnoh'], blwh: ['Teselia', 'Unova'] }
  const etiquetaSkin = (id) => ERA[id.split('-')[0]]?.[es ? 0 : 1] || ''

  // Lo que ya tienes puesto cuenta como disponible aunque su regla no se cumpla.
  // Las funciones reciben `estados` y `actual` como argumentos (y no los leen de fuera) para que Svelte
  // vuelva a calcular la lista al cambiarlos: dentro de una función no ve esa dependencia.
  const disponible = (id, estados, actual) => !!estados[id]?.ok || id === actual
  const pasaFiltro = (id, filtro, estados, actual) => filtro === 'todos' || (filtro === 'libres' ? disponible(id, estados, actual) : !disponible(id, estados, actual))

  // Por región: los grupos con sus personajes (sin los que no salen), en el orden de CATEGORIAS
  const armar = (regiones, estados, actual, filtro, es) =>
    regiones.map((g) => {
      const visibles = g.avatares.filter((a) => categoriaDe(a.id)) // las skins extra no cuentan aparte
      return {
        region: g.region,
        total: visibles.length,
        libres: visibles.filter((a) => disponible(a.id, estados, actual)).length,
        grupos: CATEGORIAS.map(([clave, nes, nen]) => ({
          clave,
          titulo: es ? nes : nen,
          lista: visibles.filter((a) => categoriaDe(a.id) === clave && pasaFiltro(a.id, filtro, estados, actual))
        })).filter((x) => x.lista.length)
      }
    })
  $: secciones = armar(regiones, estados, actual, filtro, es)
  $: total = secciones.reduce((n, s) => n + s.total, 0)
  $: libres = secciones.reduce((n, s) => n + s.libres, 0)

  const pulsar = (a) => {
    if (disponible(a.id, estados, actual)) {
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
  <button class="sp-cerrar" on:click={() => dispatch('cerrar')} aria-label={es ? 'Cerrar' : 'Close'} title={es ? 'Cerrar' : 'Close'}>✕</button>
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
            {@const ok = disponible(mostrada, estados, actual) || disponible(a.id, estados, actual)}
            {@const oculto = !ok && e.oculto}
            {@const tipo = tipoDe(a.id)}
            <div class="sp-carta" class:sp-sel={skins.includes(actual)} class:sp-bloq={!ok} class:sp-oculto={oculto} style="--c:{COLOR[tipo] || '#8d8d99'}">
              <button class="sp-cuerpo" on:click={() => pulsar({ id: mostrada, nombre: a.nombre })} title={ok ? a.nombre : oculto ? '???' : `${a.nombre} · ${e.texto || ''}`}>
                <span class="sp-nombre">
                  <b>{oculto ? '???' : a.nombre}</b>
                  {#if tipo && !oculto}<i class="sp-tipo">{nombreTipo(tipo, es)}</i>{/if}
                </span>
                <span class="sp-arte">
                  <img src={img(mostrada)} alt={ok ? a.nombre : ''} loading="lazy" />
                  {#if !ok}<em class="sp-candado">{e.pendiente ? '⏳' : '🔒'}</em>{:else if skins.includes(actual)}<em class="sp-candado sp-puesto">✓</em>{/if}
                </span>
                <span class="sp-pie">
                  {#if skins.includes(actual)}{es ? 'En uso' : 'In use'}{:else if ok}{es ? 'Disponible' : 'Available'}{:else}{e.texto || ''}{/if}
                </span>
              </button>
              {#if skins.length > 1 && !oculto}
                <span class="sp-skins" aria-label="Skins">
                  {#each skins as sk}
                    <button class:sp-skin-on={sk === mostrada} on:click={() => (skinVista = { ...skinVista, [a.id]: sk })} title={etiquetaSkin(sk)}>
                      <img src={img(sk)} alt="" loading="lazy" />
                      <small>{etiquetaSkin(sk)}</small>
                    </button>
                  {/each}
                </span>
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
  .sp-cerrar {
    padding: 2px 9px;
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    background: var(--lx-panel-2);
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
    margin-bottom: 18px;
  }
  .sp-region h3 {
    position: relative;
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 4px;
    padding-bottom: 4px;
    border-bottom: 2px solid rgba(0, 0, 0, 0.15);
    font-family: 'VT323', monospace;
    font-size: 22px;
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
    margin: 10px 0 6px;
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--lx-texto-suave);
  }

  /* Carta: marco grueso, nombre y tipo arriba, dibujo en su caja, requisito abajo */
  .sp-rejilla {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr)); /* 3 cartas por fila; 2 y 1 en ventanas estrechas */
    gap: 14px;
  }
  @media (max-width: 760px) {
    .sp-rejilla {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 480px) {
    .sp-rejilla {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .sp-carta {
    display: flex;
    flex-direction: column;
    border: 3px solid var(--lx-tinta);
    border-radius: 14px;
    background: linear-gradient(180deg, #fbf3c9, #f1e2a0);
    color: #1b1b1f;
    box-shadow: 0 4px 0 rgba(0, 0, 0, 0.3);
    transition: transform 0.14s ease-out, box-shadow 0.14s ease-out;
  }
  .sp-carta:hover {
    transform: translateY(-3px);
    box-shadow: 0 7px 0 rgba(0, 0, 0, 0.3);
  }
  .sp-cuerpo {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 8px 6px;
    text-align: left;
    color: inherit;
  }
  .sp-nombre {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .sp-nombre b {
    font-family: 'VT323', monospace;
    font-size: 21px;
    line-height: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sp-tipo {
    flex: none;
    padding: 1px 7px;
    border: 2px solid var(--lx-tinta);
    border-radius: 999px;
    background: var(--c);
    font-style: normal;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    color: #1b1b1f;
  }
  .sp-arte {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 156px;
    border: 3px solid var(--lx-tinta);
    border-radius: 8px;
    background:
      radial-gradient(circle at 50% 30%, rgba(255, 255, 255, 0.75), transparent 62%),
      linear-gradient(160deg, var(--c), color-mix(in srgb, var(--c) 45%, #fff));
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.45);
    overflow: hidden;
  }
  .sp-arte img {
    height: 148px;
    width: 148px;
    object-fit: contain;
    image-rendering: pixelated;
    filter: drop-shadow(0 3px 0 rgba(0, 0, 0, 0.25));
  }
  .sp-pie {
    min-height: 28px;
    padding: 2px 4px;
    font-size: 11px;
    line-height: 1.2;
    text-align: center;
    border-top: 2px dashed rgba(0, 0, 0, 0.25);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .sp-candado {
    position: absolute;
    top: 4px;
    right: 6px;
    font-style: normal;
    font-size: 18px;
    line-height: 1;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
  }
  .sp-puesto {
    padding: 0 5px;
    border-radius: 6px;
    background: #1b1b1f;
    color: #ffe680;
    font-size: 14px;
    text-shadow: none;
  }
  /* En uso: marco dorado */
  .sp-sel {
    border-color: #b8860b;
    background: linear-gradient(180deg, #fff3a8, #ffd24a);
    box-shadow: 0 0 0 3px rgba(255, 210, 74, 0.6), 0 4px 0 rgba(0, 0, 0, 0.3);
  }
  /* Bloqueada: carta apagada y dibujo en silueta */
  .sp-bloq {
    background: linear-gradient(180deg, #d9d6cc, #bdb9ac);
  }
  .sp-bloq .sp-arte {
    background: linear-gradient(160deg, #8d8d99, #b9b9c4);
  }
  .sp-bloq .sp-arte img {
    filter: grayscale(1) brightness(0.4);
  }
  .sp-bloq .sp-tipo {
    background: #c9c9d1;
  }
  .sp-oculto .sp-arte img {
    filter: brightness(0) opacity(0.5);
  }

  /* Skins: tira de miniaturas grandes con su etiqueta */
  .sp-skins {
    display: flex;
    gap: 6px;
    padding: 6px 8px 8px;
    border-top: 2px solid rgba(0, 0, 0, 0.18);
  }
  .sp-skins button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 2px;
    border: 2px solid rgba(0, 0, 0, 0.25);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.55);
    color: inherit;
  }
  .sp-skins .sp-skin-on {
    border-color: var(--lx-tinta);
    background: #fff;
    box-shadow: 0 2px 0 rgba(0, 0, 0, 0.3);
  }
  .sp-skins img {
    width: 64px;
    height: 64px;
    object-fit: contain;
    image-rendering: pixelated;
  }
  .sp-skins small {
    font-size: 10px;
    line-height: 1;
  }
  .sp-bloq .sp-skins img {
    filter: grayscale(1) brightness(0.45);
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
    .sp-carta:hover {
      transform: none;
    }
  }
</style>
