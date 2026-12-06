<script>
  // Perfil de entrenador: foto, estadísticas de todas tus runs y logros
  import { onMount, getContext } from 'svelte'
  import { leerSalon } from '$lib/lockedex/salon.js'
  import { recorte } from '$lib/lockedex/recorte.js'
  import { createImgUrl } from '$utils/rewrites'
  import TarjetaEntrenador from '$lib/lockedex/TarjetaEntrenador.svelte'
  import avatares from '$lib/lockedex/avatares.js'
  import { actualizarEquipo } from '$lib/components/icons/sprites.js'
  import Games from '$lib/data/games.json'
  import { idioma } from '$lib/lockedex/idioma.js'
  import { nombreJuego } from '$lib/lockedex/juegos.js'
  import { registrarLogros } from '$lib/lockedex/logros.js'
  import { calcularPerfil } from '$lib/lockedex/perfilDatos.js'
  import { estadoPersonaje } from '$lib/lockedex/personajes.js'

  const es = idioma() === 'es'
  const CLAVE = 'lockedex.perfil'

  let perfil = { nombre: '', avatar: 'rs-may', lema: '' }
  let eligiendo = false
  let runs = []
  let est = null
  let cargando = true
  // Salón de la Fama: las runs que vencieron al Campeón (lo más nuevo primero)
  let salon = []
  const { open } = getContext('simple-modal')
  const verFicha = (e) => open(TarjetaEntrenador, { id: e.id, entrada: e })

  const guardar = () => localStorage.setItem(CLAVE, JSON.stringify(perfil))
  const img = (id) => `/assets/img/leaders/${id}.png`

  onMount(async () => {
    try {
      perfil = { ...perfil, ...(JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}) }
    } catch {}

    salon = leerSalon().slice().sort((a, b) => b.fecha - a.fecha)
    try {
      await calcular()
    } catch (e) {
      console.error('[perfil] no se pudieron calcular las estadísticas', e)
      fallo = true
    } finally {
      cargando = false
    }
  })

  let fallo = false
  let estJuegos = []
  let partidas = [] // una por run, para saber qué personajes están desbloqueados
  let info = null // personaje bloqueado que se acaba de pulsar: enseña cómo conseguirlo
  const calcular = async () => {
    const r = await calcularPerfil(es)
    runs = r.runs
    est = r.est
    estJuegos = r.estJuegos
    partidas = r.partidas
    registrarLogros(est.logros) // apunta la fecha y encola el aviso de los nuevos
  }

  // Estado de cada personaje. El que ya tienes puesto sigue disponible aunque su regla no se cumpla
  // (así, al activar los bloqueos nadie pierde la foto que usaba).
  $: estados = Object.fromEntries(avatares.flatMap((g) => g.avatares).map((a) => [a.id, estadoPersonaje(a.id, partidas, es)]))
  const pulsar = (a) => {
    const e = estados[a.id]
    if (e.ok || a.id === perfil.avatar) {
      info = null
      elegir(a.id)
    } else info = { nombre: a.nombre, id: a.id, texto: e.texto }
  }
  const elegir = (id) => {
    perfil.avatar = id
    guardar()
    actualizarEquipo() // el icono de «Equipo» es el personaje del mapa del avatar
    eligiendo = false
  }
  const nombreAvatar = (id) => avatares.flatMap((g) => g.avatares).find((a) => a.id === id)?.nombre || ''
</script>

<svelte:head>
  <title>Lockedex | {es ? 'Perfil' : 'Profile'}</title>
</svelte:head>

<main class="lx-perfil" data-lx-original>
  <section class="lx-tarjeta">
    <button class="lx-foto" on:click={() => (eligiendo = !eligiendo)} title={es ? 'Cambiar foto' : 'Change picture'}>
      <img src={img(perfil.avatar)} alt={nombreAvatar(perfil.avatar)} />
      <span>{es ? 'CAMBIAR' : 'CHANGE'}</span>
    </button>
    <div class="lx-datos">
      <small>{es ? 'FICHA DE ENTRENADOR' : 'TRAINER CARD'}</small>
      <input class="lx-nombre" bind:value={perfil.nombre} on:change={guardar} placeholder={es ? 'Tu nombre' : 'Your name'} maxlength="16" />
      <input class="lx-lema" bind:value={perfil.lema} on:change={guardar} placeholder={es ? 'Tu frase de entrenador…' : 'Your trainer motto…'} maxlength="60" />
      {#if est}
        <div class="lx-medallero">
          <span><b>{est.medallas}</b>{es ? 'medallas' : 'badges'}</span>
          <span><b>{est.completadas}</b>{es ? 'ligas ganadas' : 'leagues won'}</span>
          <span><b>{est.runs}</b>runs</span>
        </div>
      {/if}
    </div>
  </section>

  {#if eligiendo}
    <section class="lx-panel">
      <h2>{es ? 'Elige tu foto' : 'Pick your picture'}</h2>
      {#if info}
        <div class="lx-cartel" role="status">
          <img src={img(info.id)} alt="" />
          <div>
            <b>🔒 {info.nombre}</b>
            <span>{es ? 'Para desbloquearlo:' : 'To unlock:'} {info.texto}</span>
          </div>
          <button on:click={() => (info = null)} aria-label={es ? 'Cerrar' : 'Close'}>✕</button>
        </div>
      {/if}
      {#each avatares as g}
        <h3>{g.region}</h3>
        <div class="lx-rejilla">
          {#each g.avatares as a}
            {@const e = estados[a.id]}
            <button
              class:lx-sel={a.id === perfil.avatar}
              class:lx-bloq={!e.ok && a.id !== perfil.avatar}
              on:click={() => pulsar(a)}
              title={e.ok && !e.pendiente ? a.nombre : `${a.nombre} · ${e.texto}`}
            >
              <img src={img(a.id)} alt={a.nombre} loading="lazy" />
              <span>{a.nombre}</span>
              {#if !e.ok && a.id !== perfil.avatar}<em class="lx-candado">🔒</em>{:else if e.pendiente}<em class="lx-candado lx-pronto" title={es ? 'Su logro llegará pronto' : 'Its achievement is coming soon'}>◌</em>{/if}
            </button>
          {/each}
        </div>
      {/each}
    </section>
  {/if}

  {#if cargando}
    <p class="lx-cargando">{es ? 'Calculando estadísticas…' : 'Crunching stats…'}</p>
  {:else if fallo}
    <p class="lx-cargando">{es ? 'No se pudieron calcular las estadísticas. El detalle queda en Menú → Abrir registro de errores.' : 'Could not compute stats. Details in Menu → Open error log.'}</p>
  {:else if est}
    <section class="lx-stats">
      <div><b>{est.capturas}</b><span>{es ? 'Pokémon capturados' : 'Pokémon caught'}</span></div>
      <div><b>{est.muertos}</b><span>{es ? 'en el cementerio' : 'in the graveyard'}</span></div>
      <div><b>{est.supervivencia}%</b><span>{es ? 'supervivencia' : 'survival rate'}</span></div>
      <div><b>{est.intentos}</b><span>{es ? 'intentos en total' : 'total attempts'}</span></div>
      <div><b>{est.perdidas}</b><span>{es ? 'runs perdidas' : 'runs lost'}</span></div>
      <div class="lx-asesino">
        <b>{est.topAsesino ? est.topAsesino[0] : '—'}</b>
        <span
          >{es ? 'tu peor enemigo' : 'your nemesis'}{est.topAsesino
            ? es
              ? ` · te ha ganado ${est.topAsesino[1]} ${est.topAsesino[1] === 1 ? 'vez' : 'veces'}`
              : ` · beat you ${est.topAsesino[1]} time${est.topAsesino[1] === 1 ? '' : 's'}`
            : ''}</span
        >
      </div>
    </section>

    <section class="lx-panel">
      <h2>{es ? 'Logros' : 'Achievements'}</h2>
      <div class="lx-logros">
        {#each est.logros as l}
          <div class:lx-conseguido={l.ok} title={l.oculto && !l.ok ? (es ? 'Logro oculto' : 'Hidden achievement') : l.ok && l.fecha ? `${l.d} · ${new Date(l.fecha).toLocaleDateString(es ? 'es-ES' : 'en-GB')}` : l.d}>
            {#if l.oculto && !l.ok}
              <img class="lx-logro-sprite" src="/lx/objetos/{l.sprite}.png" alt="" style="filter: brightness(0) opacity(0.35)" />
              <b>???</b>
              <span>{es ? 'Logro oculto' : 'Hidden achievement'}</span>
            {:else}
              <img class="lx-logro-sprite" src="/lx/objetos/{l.sprite}.png" alt="" />
              <b>{es ? l.es : l.en}</b>
              <span>{l.d}</span>
            {/if}
            {#if !l.ok && l.meta > 1}
              <em class="lx-barra"><em style="width:{l.progreso * 100}%"></em></em>
              <small>{l.valor}/{l.meta}</small>
            {/if}
          </div>
        {/each}
      </div>
    </section>

    {#if salon.length}
      <section class="lx-panel">
        <h2>{es ? 'Salón de la Fama' : 'Hall of Fame'}</h2>
        <div class="lx-salon-lista">
          {#each salon as e}
            <div class="lx-salon-fila">
              <div class="lx-run-info">
                <b>{e.nombre || nombreJuego(e.juego, Games[e.juego])}</b>
                <span>{nombreJuego(e.juego, Games[e.juego])} · {es ? 'intento' : 'attempt'} {e.intento} · {new Date(e.fecha).toLocaleDateString(es ? 'es-ES' : 'en-GB')} · ☠ {e.caidos}</span>
              </div>
              <span class="lx-salon-equipo">
                {#each e.equipo as m}<img src={createImgUrl({ imgId: m.imgId }, { ext: 'png' })} alt={m.mote || m.nombre} title={m.mote || m.nombre} use:recorte width="36" height="36" />{/each}
              </span>
              <button class="lx-salon-ficha" on:click={() => verFicha(e)}>{es ? 'Ficha' : 'Card'}</button>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if estJuegos.length}
      <section class="lx-panel">
        <h2>{es ? 'Por juego' : 'By game'}</h2>
        <div class="lx-juegos">
          {#each estJuegos as g}
            <div class="lx-juego">
              {#if Games[g.juego]?.logo}<img class="lx-run-logo" src="/assets/img/logos/{Games[g.juego].logo}-small.png" alt="" />{/if}
              <b>{nombreJuego(g.juego, Games[g.juego]) || g.titulo}</b>
              <span><i>{g.runs}</i>{g.runs === 1 ? 'run' : 'runs'}</span>
              <span><i>{g.intentos}</i>{es ? 'intentos' : 'attempts'}</span>
              <span><i>{g.medallas}{g.total ? '/' + g.total : ''}</i>{es ? 'medallas (mejor run)' : 'badges (best run)'}</span>
              <span><i>{g.capturas}</i>{es ? 'capturas' : 'catches'}</span>
              <span><i>{g.muertos}</i>{es ? 'caídos' : 'fainted'}</span>
              <span><i>{g.ligas}</i>{es ? 'ligas' : 'leagues'}</span>
              <span><i>{g.derrotas || 0}</i>{es ? 'derrotas' : 'defeats'}</span>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    <section class="lx-panel">
      <h2>{es ? 'Tus runs' : 'Your runs'}</h2>
      {#if !runs.length}
        <p>{es ? 'Todavía no tienes ninguna run. ¡Empieza una desde Inicio!' : 'No runs yet. Start one from Home!'}</p>
      {/if}
      <div class="lx-runs">
        {#each runs as r}
          <div class="lx-run">
            {#if Games[r.juego]?.logo}
              <img class="lx-run-logo" src="/assets/img/logos/{Games[r.juego].logo}-small.png" alt="" />
            {/if}
            <div class="lx-run-info">
              <b>{r.nombre || r.info?.titulo}</b>
              <span>{r.info?.titulo || r.juego} · {es ? 'intento' : 'attempt'} {r.intentos}{r.resumen.campeon ? (es ? ' · ¡Campeón!' : ' · Champion!') : ''}</span>
            </div>
            <div class="lx-run-exp">
              <span class="lx-pista"><i style="width:{Math.round(r.resumen.progreso * 100)}%" /></span>
              <small>EXP {Math.round(r.resumen.progreso * 100)}% · {r.resumen.medallas}/{r.resumen.totalMedallas} {es ? 'medallas' : 'badges'} · ☠ {r.resumen.muertos.length}</small>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}
</main>

<style>
  .lx-salon-lista {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .lx-salon-fila {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .lx-salon-fila .lx-run-info {
    flex: 1;
    min-width: 180px;
  }
  .lx-salon-equipo {
    display: inline-flex;
  }
  .lx-salon-equipo img {
    image-rendering: pixelated;
  }
  .lx-salon-ficha {
    padding: 2px 12px;
    border: 2px solid currentColor;
    border-radius: 6px;
  }
  .lx-perfil {
    max-width: 1000px;
    margin: 0 auto;
    padding: 24px 20px 190px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .lx-tarjeta {
    display: flex;
    gap: 22px;
    align-items: center;
    padding: 18px 22px;
    border-radius: 18px;
    border: 4px solid #1b1b1f;
    background: linear-gradient(135deg, #ff3355 0%, #dc0a2d 55%, #a8081f 100%);
    color: #fff;
    box-shadow: 6px 6px 0 rgba(0, 0, 0, 0.25);
    position: relative;
    overflow: hidden;
  }
  .lx-tarjeta::after {
    content: '';
    position: absolute;
    right: -60px;
    top: -60px;
    width: 220px;
    height: 220px;
    border-radius: 50%;
    border: 26px solid rgba(255, 255, 255, 0.08);
  }
  .lx-foto {
    position: relative;
    flex: none;
    width: 150px;
    height: 150px;
    border-radius: 14px;
    background: #cfe9f5;
    background-image: radial-gradient(circle at 50% 120%, #9fd3ea 0 45%, transparent 46%);
    border: 4px solid #1b1b1f;
    box-shadow: inset 0 0 0 4px #fff;
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  .lx-foto img {
    width: 130px;
    height: 130px;
    object-fit: contain;
    image-rendering: pixelated;
  }
  .lx-foto span {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    font-family: 'VT323', monospace;
    font-size: 16px;
    background: rgba(0, 0, 0, 0.6);
    opacity: 0;
    transition: opacity 0.15s;
  }
  .lx-foto:hover span {
    opacity: 1;
  }
  .lx-datos {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
    z-index: 1;
  }
  .lx-datos small {
    font-family: 'VT323', monospace;
    font-size: 18px;
    letter-spacing: 3px;
    opacity: 0.85;
  }
  .lx-nombre,
  .lx-lema {
    background: transparent;
    border: 0;
    color: #fff;
    outline: none;
  }
  .lx-nombre {
    font-family: 'VT323', monospace;
    font-size: 48px;
    line-height: 1;
    text-shadow: 3px 3px 0 #8b0a1e;
  }
  .lx-lema {
    font-size: 15px;
    opacity: 0.9;
  }
  .lx-nombre::placeholder,
  .lx-lema::placeholder {
    color: rgba(255, 255, 255, 0.6);
  }
  .lx-medallero {
    display: flex;
    gap: 10px;
    margin-top: 8px;
  }
  .lx-medallero span {
    background: #1b1b1f;
    border-radius: 8px;
    padding: 4px 12px;
    font-family: 'VT323', monospace;
    font-size: 18px;
    color: #c9c9d1;
  }
  .lx-medallero b {
    color: #ffcb05;
    font-size: 26px;
    margin-right: 6px;
  }
  .lx-panel {
    background: #fff;
    border: 3px solid #1b1b1f;
    border-radius: 14px;
    padding: 16px 18px;
    box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.15);
  }
  :global(.dark) .lx-panel {
    background: #111827;
    border-color: #0b1118;
  }
  h2 {
    font-family: 'VT323', monospace;
    font-size: 30px;
    margin-bottom: 8px;
  }
  h3 {
    font-family: 'VT323', monospace;
    font-size: 20px;
    margin: 10px 0 4px;
    opacity: 0.7;
  }
  .lx-rejilla {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 6px;
  }
  .lx-rejilla button {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    border-radius: 10px;
    border: 2px solid transparent;
    padding: 4px 2px;
  }
  .lx-rejilla button:hover {
    background: rgba(220, 10, 45, 0.08);
  }
  /* Personajes bloqueados: en gris, con candado; al pulsar sale el cartel con lo que hay que hacer */
  .lx-rejilla .lx-bloq img {
    filter: grayscale(1) brightness(0.55);
  }
  .lx-rejilla .lx-bloq span {
    opacity: 0.6;
  }
  .lx-candado {
    position: absolute;
    top: 2px;
    right: 4px;
    font-style: normal;
    font-size: 14px;
    line-height: 1;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
  }
  .lx-pronto {
    font-size: 12px;
    opacity: 0.7;
  }
  .lx-cartel {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 10px;
    padding: 8px 12px;
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    background: var(--lx-panel-2);
  }
  .lx-cartel img {
    width: 56px;
    height: 56px;
    object-fit: contain;
    filter: grayscale(1) brightness(0.55);
  }
  .lx-cartel div {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
  }
  .lx-cartel b {
    font-family: 'VT323', monospace;
    font-size: 22px;
  }
  .lx-rejilla .lx-sel {
    border-color: #dc0a2d;
    background: rgba(220, 10, 45, 0.12);
  }
  .lx-rejilla img {
    width: 80px;
    height: 64px;
    object-fit: contain;
    image-rendering: pixelated;
  }
  .lx-rejilla span {
    font-size: 11px;
    text-align: center;
    line-height: 1.1;
  }
  .lx-cargando {
    opacity: 0.6;
  }
  .lx-stats {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 10px;
  }
  .lx-stats div {
    background: #1b1b1f;
    color: #fff;
    border-radius: 12px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    box-shadow: inset 0 0 0 2px #000;
  }
  .lx-stats b {
    font-family: 'VT323', monospace;
    font-size: 40px;
    line-height: 1;
    color: #ffcb05;
  }
  .lx-stats span {
    font-size: 12px;
    opacity: 0.75;
  }
  .lx-asesino b {
    font-size: 26px !important;
    color: #ff5a6e !important;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lx-logros {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .lx-logros div {
    border: 2px dashed rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    filter: grayscale(1);
    opacity: 0.5;
  }
  .lx-logros .lx-conseguido {
    filter: none;
    opacity: 1;
    border: 2px solid #1b1b1f;
    background: linear-gradient(180deg, #fff7d1, #ffe680);
    color: #1b1b1f;
  }
  .lx-logro-sprite {
    width: 48px;
    height: 48px;
    margin: -6px 0 -4px;
    object-fit: contain;
    image-rendering: pixelated;
    filter: grayscale(1) opacity(0.45);
  }
  .lx-conseguido .lx-logro-sprite {
    filter: none;
  }
  .lx-juegos {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .lx-juego {
    display: grid;
    grid-template-columns: 56px minmax(120px, 1.4fr) repeat(7, minmax(0, 1fr));
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border: 2px solid var(--lx-tinta);
    border-radius: var(--lx-radio-sm);
    background: var(--lx-panel-2);
  }
  .lx-juego span {
    display: flex;
    flex-direction: column;
    font-size: 11px;
    color: var(--lx-texto-suave);
    line-height: 1.2;
  }
  .lx-juego span i {
    font-style: normal;
    font-family: 'VT323', monospace;
    font-size: 22px;
    line-height: 1;
    color: var(--lx-texto);
  }
  @media (max-width: 800px) {
    .lx-juego {
      grid-template-columns: 56px 1fr 1fr 1fr;
    }
  }
  .lx-logros i {
    font-style: normal;
    font-size: 30px;
    line-height: 1;
  }
  .lx-logros b {
    font-family: 'VT323', monospace;
    font-size: 20px;
  }
  .lx-logros span {
    font-size: 11px;
    opacity: 0.75;
  }
  /* Barra de progreso de los logros por conseguir (con em: «.lx-logros div» ya tiene estilo propio) */
  .lx-logros .lx-barra {
    display: block;
    width: 80%;
    height: 6px;
    margin-top: 6px;
    border: 1px solid rgba(0, 0, 0, 0.5);
    border-radius: 4px;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.15);
  }
  .lx-logros .lx-barra em {
    display: block;
    height: 100%;
    background: #1b1b1f;
  }
  .lx-logros small {
    font-size: 10px;
    opacity: 0.8;
  }
  .lx-runs {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .lx-run {
    display: flex;
    gap: 14px;
    align-items: center;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.04);
  }
  .lx-run-logo {
    width: 72px;
    height: 36px;
    object-fit: contain;
  }
  .lx-run-info {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .lx-run-info b {
    font-family: 'VT323', monospace;
    font-size: 24px;
    line-height: 1;
  }
  .lx-run-info span {
    font-size: 12px;
    opacity: 0.7;
  }
  .lx-run-exp {
    width: 300px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .lx-pista {
    height: 10px;
    border-radius: 5px;
    background: #3a3a42;
    border: 2px solid #1b1b1f;
    overflow: hidden;
  }
  .lx-pista i {
    display: block;
    height: 100%;
    background: linear-gradient(180deg, #8ee8ff, #3cc4f0 55%, #1e9ad0);
  }
  .lx-run-exp small {
    font-family: 'VT323', monospace;
    font-size: 16px;
  }
  @media (max-width: 800px) {
    .lx-stats,
    .lx-logros {
      grid-template-columns: repeat(2, 1fr);
    }
    .lx-run-exp {
      width: 160px;
    }
  }
</style>
