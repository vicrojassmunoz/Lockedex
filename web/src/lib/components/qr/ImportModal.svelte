<script>
  import { getContext } from 'svelte'

  import { fly } from 'svelte/transition'

  import { updateGame, savedGames, IDS } from '$lib/store'
  import { t } from '$lib/lockedex/idioma'

  import { Icon, IconButton, Loader } from '$c/core'
  import { X, Error, Floppy } from '$icons'

  // Un .nzsav conserva el id de su run: si esa run sigue aquí, importarlo la sustituye y se pierde lo jugado
  // después de descargarlo. Por eso se pregunta antes
  const importsave = (save, data) => {
    const clave = IDS.game(save.id)
    if (
      window.localStorage.getItem(clave) !== null &&
      !window.confirm(
        t(
          `Ya tienes la partida «${save.name}». Si la importas, se sustituye por la del archivo y se pierde lo que hayas jugado desde que lo descargaste. ¿Sustituirla?`,
          `You already have the run “${save.name}”. Importing replaces it with the file, and anything played since you downloaded it is lost. Replace it?`
        )
      )
    )
      return close()
    window.localStorage.setItem(clave, JSON.stringify(data))
    savedGames.update(updateGame(save))
    close()
    loading = false
  }

  const flasherror = () => {
    error = true
    loading = false
    setTimeout(() => (error = false), 3500)
  }

  const { close } = getContext('simple-modal')
  let loading = false
  let files, error

  $: if (files) {
    loading = true
    let reader = new FileReader()
    reader.onload = function (e) {
      try {
        const { __meta, ...gameData } = JSON.parse(e.currentTarget.result)
        importsave(__meta, gameData)
      } catch (e) {
        flasherror()
      }
    }
    reader.readAsText(files[0])
  }
</script>

<section class="lx-panel">
  <IconButton
    rounded
    borderless
    color="orange"
    containerClassName="absolute top-4 right-4"
    src={X}
    on:click={close}
    tabIndex="3"
    title={t('Cerrar', 'Close')}
  />

  <h1>
    <Icon inline={true} icon={Floppy} class="-ml-4 mr-2 fill-current md:-ml-6" />
    {t('Importar partida', 'Import a save')}
  </h1>

  {#if !loading}
    <p>
      {t('Elige un archivo .nzsav, el que sale al pulsar «Descargar partida».', 'Choose a .nzsav file, the one you get from “Download save”.')}
    </p>

    <label
      class="mx-4 -mb-4 block w-full cursor-pointer rounded-lg bg-gray-900 px-4 py-2 text-center text-sm font-medium text-gray-400 hover:text-yellow-500 hover:ring-2 hover:ring-yellow-500"
      for="file"
      >{t('Elegir archivo', 'Choose file')} <code class="pr-0.5 text-lg">.nzsav</code>
      <input
        bind:files
        class="hidden"
        accept=".nzsav"
        id="file"
        name="file"
        type="file"
      />
    </label>
  {:else}
    <div class="mt-8 h-32">
      <Loader class="!relative" />
      <i
        class="absolute bottom-10 left-1/2 -translate-x-1/2 text-lg opacity-50"
      >
        {t('Importando…', 'Importing...')}
      </i>
    </div>
  {/if}
</section>

{#if error}
  <div
    transition:fly|local={{ y: 50 }}
    class="fixed bottom-0 left-0 z-50 w-full px-4 md:left-1/2 md:w-auto md:-translate-x-1/2"
  >
    <div
      class="inline-flex w-full max-w-sm justify-center rounded-t-lg bg-red-100 px-6 py-2 font-bold text-red-600"
    >
      <b class="pr-2">Error:</b> {t('No se ha podido importar el archivo', 'Unable to import saved data')}
      <Icon inline icon={Error} height="1.4em" class="ml-2 fill-current" />
    </div>
  </div>
{/if}

<style lang="postcss">
  h1 {
    @apply -mb-2 inline-flex items-center text-2xl font-bold md:text-4xl;
  }
  p {
    @apply w-full text-center text-sm leading-5;
  }
  section {
    @apply mx-auto flex max-w-md flex-col items-center gap-y-4 py-10 px-6 md:px-12;
  }

</style>
