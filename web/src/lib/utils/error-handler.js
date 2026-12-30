import { t } from '$lib/lockedex/idioma.js'

export default function createErrorHandlerModal() {
  const mContainer = document.createElement('div')
  const mModal = document.createElement('div')

  const cImage = document.createElement('img')
  const cHeading = document.createElement('h2')
  const cCopy = document.createElement('p')
  const cConfirm = document.createElement('button')

  cHeading.innerHTML = t('Algo ha fallado', 'Something has gone wrong')
  cImage.src = '/assets/img/pokemon/base-202.png'
  cImage.width = 92
  cImage.height = 92
  cCopy.innerHTML = t(
    'Ha habido un error inesperado. Para no perder datos de tu partida, <b>recarga la app</b> ahora.',
    'An unexpected error has occurred. To avoid losing data from your run, <b>reload the app</b> now.'
  )

  cConfirm.innerText = t('Recargar', 'Reload app')
  cConfirm.addEventListener('click', function () {
    window.location = window.location.pathname + '?force-pass=' + +new Date()
  })

  mModal.appendChild(cImage)
  mModal.appendChild(cHeading)
  mModal.appendChild(cCopy)
  mModal.appendChild(cConfirm)
  mModal.classList.add('error-modal')

  mContainer.appendChild(mModal)
  mContainer.classList.add('error-modal-container')

  document.body.appendChild(mContainer)
}
