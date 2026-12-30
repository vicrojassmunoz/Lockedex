<script>
  import { page } from '$app/stores'
  import { t } from '$lib/lockedex/idioma.js'

  export let text = '#3294ee',
    img = '/assets/img/pokemon/base-202.png'
</script>

<svelte:head>
  {#if $page.status === 404}
    <title>Lockedex | Not Found</title>
    <meta property="og:title" content="Lockedex | Not Found" />
    <meta name="twitter:title" content="Lockedex | Not Found" />
  {:else}
    <title>Lockedex Error</title>
    <meta property="og:title" content="Lockedex | Error" />
    <meta name="twitter:title" content="Lockedex | Error" />
  {/if}

  <meta name="robots" content="nofollow, noindex" />
</svelte:head>

<div
  style="color: {text};"
  class="mx-auto flex max-w-lg flex-col items-center justify-center text-center font-mono"
>
  <span class="relative z-20 mt-48">
    <span
      class="_centre absolute top-3 -translate-y-full -translate-x-1/2 -rotate-6 text-8xl drop-shadow-text"
      >?</span
    >
    <span
      class="_right absolute top-5 translate-x-8 -translate-y-full rotate-12 text-7xl drop-shadow-text"
      >?</span
    >
    <span
      class="_left absolute top-4 -ml-10 -translate-x-full -translate-y-full -rotate-12 text-6xl drop-shadow-text"
      >?</span
    >
    <span class="">
      <h1
        class="translate-y-56 text-6xl font-bold tracking-wide drop-shadow-text"
      >
        {$page.status}
      </h1>
      <h2
        class="mb-4 translate-y-56 font-sans text-xl font-medium tracking-wide text-gray-800 dark:text-gray-400"
      >
        {#if $page.status === 404}
          {t('Esta página no existe o ya no está.', 'This page could not be found, or no longer exists.')}
        {:else}
          {$page.error.message}
        {/if}
      </h2>

      <p
        class="mx-auto max-w-sm translate-y-56 font-sans text-gray-800 dark:text-gray-400 sm:max-w-md"
      >
        {#if $page.status === 404}
          <a href="/">{t('Volver al inicio', 'Back to home')}</a>.
        {:else if $page.error.action}
          {@html $page.error.action}.
        {:else}
          <a href="{$page.url.pathname}?force-pass={+new Date()}">{t('Recargar la página', 'Reload the page')}</a>.
        {/if}
        {t('Si crees que es un fallo,', 'If you think this is a bug,')}
        <a href="https://github.com/vicrojassmunoz/Lockedex/issues" target="_blank" rel="noreferrer">{t('avísalo aquí', 'report it here')}</a>.
      </p>
    </span>
  </span>
  <img
    src={img}
    alt="wobuffet"
    class="z-0 mx-auto -mt-16 w-96 -translate-y-1/2 drop-shadow-md"
  />
</div>

<style lang="postcss">
  a {
    @apply !underline;
  }
  a:hover {
    @apply text-blue-500;
  }

  img {
    image-rendering: pixelated;
  }
</style>
