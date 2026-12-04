// La web no se compila: la versión, el instalador y las novedades se piden a GitHub al abrirla. Así no hay que
// tocarla al publicar (las releases que crea publicar.yml con GITHUB_TOKEN no pueden lanzar otro workflow).
// Si GitHub no contesta, el botón sigue llevando a la última release.
const RELEASE = 'https://api.github.com/repos/vicrojassmunoz/Lockedex/releases/latest'
const VERSIONES = 3

let idioma = 'es'
let version = null

const pintarVersion = () => {
  if (!version) return
  const { numero, megas } = version
  document.getElementById('version').textContent =
    idioma === 'es' ? `Versión ${numero} · ${megas} MB · Windows 10 y 11` : `Version ${numero} · ${megas} MB · Windows 10 and 11`
}

// cada texto lleva el inglés en data-en; el español es el que viene en la página
const cambiarIdioma = (nuevo) => {
  idioma = nuevo
  document.documentElement.lang = nuevo
  for (const e of document.querySelectorAll('[data-en]')) {
    if (e.dataset.es === undefined) e.dataset.es = e.innerHTML
    if (nuevo === 'en') e.textContent = e.dataset.en
    else e.innerHTML = e.dataset.es
  }
  for (const e of document.querySelectorAll('[data-alt-en]')) {
    if (e.dataset.altEs === undefined) e.dataset.altEs = e.alt
    e.alt = nuevo === 'en' ? e.dataset.altEn : e.dataset.altEs
  }
  for (const e of document.querySelectorAll('.solo-en')) e.hidden = nuevo !== 'en'
  const b = document.getElementById('idioma')
  b.textContent = nuevo === 'es' ? 'EN' : 'ES'
  b.setAttribute('aria-label', nuevo === 'es' ? 'Switch to English' : 'Cambiar a español')
  pintarVersion()
}

// NOVEDADES.md solo usa «## título», listas y negritas. Se monta con nodos de texto: nada se interpreta como HTML
const conNegritas = (elemento, texto) => {
  texto.split('**').forEach((trozo, i) => {
    if (!trozo) return
    const nodo = i % 2 ? document.createElement('b') : document.createTextNode(trozo)
    if (i % 2) nodo.textContent = trozo
    elemento.append(nodo)
  })
  return elemento
}

const pintarNotas = (texto) => {
  const caja = document.createDocumentFragment()
  let lista = null
  let titulos = 0
  for (const linea of texto.split(/\r?\n/)) {
    if (linea.startsWith('## ')) {
      if (++titulos > VERSIONES) break
      lista = null
      caja.append(conNegritas(document.createElement('h3'), linea.slice(3)))
    } else if (/^\s*- /.test(linea)) {
      if (!lista) caja.append((lista = document.createElement('ul')))
      lista.append(conNegritas(document.createElement('li'), linea.replace(/^\s*- /, '')))
    } else if (linea.trim()) {
      lista = null
      caja.append(conNegritas(document.createElement('p'), linea.trim()))
    }
  }
  if (titulos) document.getElementById('notas').replaceChildren(caja)
}

const cargar = async () => {
  const r = await fetch(RELEASE, { headers: { Accept: 'application/vnd.github+json' } })
  if (!r.ok) return
  const datos = await r.json()
  const exe = datos.assets?.find((a) => a.name.endsWith('.exe'))
  if (exe) {
    document.getElementById('descargar').href = exe.browser_download_url
    version = { numero: datos.tag_name.replace(/^v/, ''), megas: Math.round(exe.size / 1048576) }
    pintarVersion()
  }
  if (datos.body) pintarNotas(datos.body)
}

document.getElementById('idioma').addEventListener('click', () => cambiarIdioma(idioma === 'es' ? 'en' : 'es'))
if (!navigator.language.startsWith('es')) cambiarIdioma('en')
cargar().catch(() => {})
