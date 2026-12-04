<script>
  // Ficha del .sav → «Evolución por intercambio» (regla «Evoluciones por intercambio desde el .sav»):
  // si el Pokémon evoluciona por intercambio y cumple la regla (nivel u objeto equipado), Lockedex lo
  // evoluciona en el .sav vinculado. Antes hay que guardar y cerrar el juego: si sigue abierto, al volver
  // a guardar machaca el cambio.
  import { onMount, getContext } from 'svelte'
  import { t, idioma } from './idioma.js'
  import { cargar } from './datos.js'
  import { leerReglas } from './reglas.js'
  import { cargarObjetosJuego } from './objetosJuego.js'
  import { nivelDeRegla, evolucionesPorIntercambio, opcionesDe, evolucionarEnElSav } from './evoIntercambio.js'
  import { leerSavGuardado } from './equipo.js'

  export let s = null
  export let gen = 3

  const es = idioma() === 'es'
  const partidaId = typeof localStorage !== 'undefined' ? localStorage.getItem('nuzlocke') : null
  // La regla se vuelve a mirar al cambiar de Pokémon y al guardar las reglas (si se activa con la Caja abierta)
  const leerNivel = () => (partidaId ? nivelDeRegla(leerReglas(partidaId)) : null)
  let nivelMin = leerNivel()
  let lista = []
  let especies = {}
  let objs = null
  onMount(() => {
    if (gen === 3 || gen === 4) Promise.all([evolucionesPorIntercambio(partidaId, gen), cargar('especies.json'), cargarObjetosJuego()]).then((r) => ([lista, especies, objs] = r))
    const alGuardar = () => (nivelMin = leerNivel())
    window.addEventListener('lx:reglas', alGuardar)
    window.addEventListener('focus', alGuardar)
    return () => {
      window.removeEventListener('lx:reglas', alGuardar)
      window.removeEventListener('focus', alGuardar)
    }
  })
  // Con la regla apagada se avisa de que existe, con un botón a las reglas
  const modal = getContext('simple-modal')
  const abrirReglas = () => import('$lib/components/Settings').then((m) => modal?.open(m.Modal))

  const nombre = (alias) => (es ? especies?.[alias]?.es : especies?.[alias]?.en) || alias
  // 3.ª gen: número del objeto; 4.ª: su clave
  const objeto = (id) => {
    const o = typeof id === 'string' ? objs?.deSav({ objetoClave: id }) : objs?.deGen3(id)
    return o ? (es ? o.es : o.en) : `#${id}`
  }
  const escritorio = typeof window !== 'undefined' && !!window.lockedex?.escribirSav
  // En Platino todavía no se escribe la evolución (sav/evolucionGen4.js solo conoce Diamante y Perla)
  const platino = gen === 4 && !!partidaId && leerSavGuardado(partidaId)?.juego === 'pt'

  // Al cambiar de Pokémon, se cierra lo que estuviera abierto
  let clave = null
  let abierta = null
  let ocupado = false
  let error = ''
  let hecho = null
  $: if (s && clave !== `${s.pv}-${s.especie}`) {
    clave = `${s.pv}-${s.especie}`
    nivelMin = leerNivel()
    abierta = null
    error = ''
    if (hecho && hecho.pv !== s.pv) hecho = null
  }
  $: opciones = s && lista.length ? opcionesDe(s, lista, nivelMin || 0) : []
  $: apagada = nivelMin === null

  const evolucionar = async (o) => {
    error = ''
    ocupado = true
    try {
      const r = await evolucionarEnElSav(partidaId, s, o)
      hecho = { ...r, pv: s.pv, de: o.de, a: o.a, objeto: o.objeto }
      abierta = null
    } catch (e) {
      error = String(e?.message || e)
    } finally {
      ocupado = false
    }
  }
</script>

{#if hecho && hecho.pv === s?.pv}
  <div class="lx-ei lx-ei-hecho" role="status">
    <b>{t(`¡${nombre(hecho.de)} ha evolucionado en ${nombre(hecho.a)} en tu .sav!`, `${nombre(hecho.de)} evolved into ${nombre(hecho.a)} in your .sav!`)}</b>
    <small>{t('Abre el juego y carga la partida.', 'Open the game and load your save.')}</small>
    {#if hecho.estadisticas === 'pendientes'}
      <small>{t('Sus estadísticas se ponen al día al dejarlo y sacarlo del PC, o al subir de nivel.', 'Its stats update when you deposit and withdraw it from the PC, or when it levels up.')}</small>
    {/if}
    {#if hecho.objetoGastado}<small>{t(`Se ha gastado ${objeto(hecho.objeto)}.`, `${objeto(hecho.objeto)} was used up.`)}</small>{/if}
    {#if hecho.nombreCopia}<small class="lx-ei-copia">{t('Copia de seguridad: ', 'Backup: ')}{hecho.nombreCopia}</small>{/if}
  </div>
{:else if opciones.length && platino}
  <div class="lx-ei">
    <span class="lx-ei-etq">{t('Evolución por intercambio', 'Trade evolution')}</span>
    <small>{t(`${opciones.map((o) => nombre(o.a)).join(' o ')}: en Platino todavía no puedo evolucionarlo desde el .sav.`, `${opciones.map((o) => nombre(o.a)).join(' or ')}: I cannot evolve it from the .sav in Platinum yet.`)}</small>
  </div>
{:else if opciones.length && apagada}
  <div class="lx-ei">
    <span class="lx-ei-etq">{t('Evolución por intercambio', 'Trade evolution')}</span>
    <small>
      {t(
        `${opciones.map((o) => nombre(o.a)).join(' o ')}: para evolucionarlo desde aquí sin intercambiarlo, activa la regla «Evoluciones por intercambio desde el .sav».`,
        `${opciones.map((o) => nombre(o.a)).join(' or ')}: to evolve it from here without trading, turn on the «Trade evolutions from the .sav» rule.`
      )}
    </small>
    {#if modal}<button class="lx-ei-boton lx-ei-reglas" on:click={abrirReglas}>{t('Abrir las reglas', 'Open the rules')}</button>{/if}
  </div>
{:else if opciones.length}
  <div class="lx-ei">
    <span class="lx-ei-etq">{t('Evolución por intercambio', 'Trade evolution')}</span>
    {#each opciones as o (o.a)}
      <div class="lx-ei-fila">
        <b>{nombre(o.a)}</b>
        {#if o.puede}
          <small class="lx-ei-ok">{o.objeto ? t(`lleva ${objeto(o.objeto)}`, `holding ${objeto(o.objeto)}`) : nivelMin ? t(`Nv. ${s.nivel} (desde el ${nivelMin})`, `Lv. ${s.nivel} (from ${nivelMin})`) : t('cuando quieras', 'any time')}</small>
          {#if escritorio}
            <button class="lx-ei-boton" disabled={ocupado} aria-expanded={abierta === o.a} on:click={() => (abierta = abierta === o.a ? null : o.a)}>{t('Evolucionar en el .sav', 'Evolve in the .sav')}</button>
          {:else}
            <small>{t('(en la aplicación de escritorio)', '(in the desktop app)')}</small>
          {/if}
        {:else if o.objeto}
          <small>{t(`tiene que llevar equipado ${objeto(o.objeto)}`, `must hold ${objeto(o.objeto)}`)}</small>
        {:else}
          <small>{t(`desde el Nv. ${nivelMin} (le faltan ${o.faltaNivel})`, `from Lv. ${nivelMin} (${o.faltaNivel} to go)`)}</small>
        {/if}
      </div>
      {#if abierta === o.a}
        <div class="lx-ei-aviso">
          <b>{t('Antes de evolucionar:', 'Before evolving:')}</b>
          <ol>
            <li>{t('Guarda la partida en el juego.', 'Save your game in-game.')}</li>
            <li>{t('Cierra el juego del todo (el emulador). Si sigue abierto y vuelves a guardar, el cambio se pierde.', 'Close the game completely (the emulator). If it stays open and you save again, the change is lost.')}</li>
          </ol>
          <small>
            {t('Lockedex hace una copia del .sav antes de tocarlo.', 'Lockedex backs up the .sav before touching it.')}
            {#if o.objeto}{t(` ${objeto(o.objeto)} se gasta.`, ` ${objeto(o.objeto)} is used up.`)}{/if}
            {t('Si al evolucionar en ese nivel aprendiera un ataque, no lo aprende: te lo puede enseñar el Recordador de movimientos.', 'If it would learn a move on evolving at this level, it does not: the Move Reminder can teach it.')}
          </small>
          <div class="lx-ei-botones">
            <button class="lx-ei-boton lx-ei-si" disabled={ocupado} on:click={() => evolucionar(o)}>{ocupado ? t('Evolucionando…', 'Evolving…') : t(`Ya lo he cerrado: evolucionar a ${nombre(o.a)}`, `It is closed: evolve into ${nombre(o.a)}`)}</button>
            <button class="lx-ei-boton" disabled={ocupado} on:click={() => (abierta = null)}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </div>
      {/if}
    {/each}
    {#if error}<small class="lx-ei-error" role="alert">{error}</small>{/if}
  </div>
{/if}

<style>
  .lx-ei {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
    border-top: 2px dashed color-mix(in srgb, var(--lx-tinta) 35%, transparent);
  }
  .lx-ei-etq {
    font-size: 0.8em;
    opacity: 0.7;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .lx-ei-fila {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .lx-ei-ok {
    color: #2f9e44;
  }
  .lx-ei-boton {
    margin-left: auto;
    padding: 2px 10px;
    border: 2px solid var(--lx-tinta);
    border-radius: 6px;
    background: #f8f0d0;
    color: #1b1b1f;
    font-size: 0.9em;
    box-shadow: 0 2px 0 var(--lx-tinta);
  }
  .lx-ei-boton:active:not(:disabled) {
    transform: translateY(2px);
    box-shadow: none;
  }
  .lx-ei-boton:disabled {
    opacity: 0.6;
  }
  .lx-ei-boton:focus-visible {
    outline: 3px solid #3868c0;
    outline-offset: 2px;
  }
  .lx-ei-aviso {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border: 2px solid #c08a20;
    border-radius: 6px;
    background: rgba(248, 208, 96, 0.22);
  }
  .lx-ei-aviso ol {
    margin: 0;
    padding-left: 1.4em;
    list-style: decimal;
  }
  .lx-ei-botones {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
  }
  .lx-ei-botones .lx-ei-boton {
    margin-left: 0;
  }
  .lx-ei-si {
    background: #dc0a2d;
    color: #fff;
  }
  .lx-ei-reglas {
    align-self: flex-start;
    margin-left: 0;
  }
  .lx-ei-error {
    color: #c03028;
  }
  .lx-ei-hecho {
    padding: 6px 8px;
    border: 2px solid #2f9e44;
    border-radius: 6px;
    background: rgba(47, 158, 68, 0.12);
  }
  .lx-ei-copia {
    opacity: 0.7;
    word-break: break-all;
  }
  :global(html.dark) .lx-ei-error {
    color: #f07a72;
  }
  :global(html.dark) .lx-ei-ok {
    color: #69db7c;
  }
</style>
