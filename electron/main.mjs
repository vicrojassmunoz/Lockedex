// Lockedex — tracker de Nuzlocke para escritorio
// Basado en la app web de nuzlocke-redux (código abierto, BSD-3). Guarda las
// partidas en un archivo en tu ordenador.

import { app, BrowserWindow, Menu, shell, dialog, ipcMain, globalShortcut, session, nativeImage } from 'electron'
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const NOMBRE = 'Lockedex'
const NOMBRE_ANTERIOR = 'Nuzlocke Tracker'
const WEB_ORIGINAL = 'https://nuzlocke-redux.vercel.app/'
const PUERTO_PREFERIDO = 47135
const COPIAS_A_CONSERVAR = 30

app.setName(NOMBRE)

if (!app.requestSingleInstanceLock()) {
  // en la prueba de arranque, salir «bien» sin haber arrancado daría por buena una versión sin probar
  if (process.argv.includes('--prueba-arranque')) {
    console.log('PRUEBA_ARRANQUE_FALLO: ya hay otra Lockedex abierta')
    process.exit(3)
  }
  app.quit()
  process.exit(0)
}

// ---------------------------------------------------------------------------
// Rutas de datos
// ---------------------------------------------------------------------------
const carpetaDatos = () => path.join(app.getPath('documents'), NOMBRE)
const archivoPartidas = () => path.join(carpetaDatos(), 'partidas.json')
const carpetaCopias = () => path.join(carpetaDatos(), 'Copias de seguridad')
const archivoVentana = () => path.join(app.getPath('userData'), 'ventana.json')

const asegurarCarpetas = () => {
  fs.mkdirSync(carpetaDatos(), { recursive: true })
  fs.mkdirSync(carpetaCopias(), { recursive: true })
}

// Trae las partidas de la versión anterior (Documentos\Nuzlocke Tracker)
const migrarDatosAnteriores = () => {
  const antigua = path.join(app.getPath('documents'), NOMBRE_ANTERIOR)
  const archivoAntiguo = path.join(antigua, 'partidas.json')
  if (fs.existsSync(archivoPartidas()) || !fs.existsSync(archivoAntiguo)) return
  asegurarCarpetas()
  fs.copyFileSync(archivoAntiguo, archivoPartidas())
  const copiasAntiguas = path.join(antigua, 'Copias de seguridad')
  if (fs.existsSync(copiasAntiguas)) {
    for (const f of fs.readdirSync(copiasAntiguas)) {
      const destino = path.join(carpetaCopias(), f)
      if (!fs.existsSync(destino)) fs.copyFileSync(path.join(copiasAntiguas, f), destino)
    }
  }
  fs.writeFileSync(
    path.join(antigua, 'LEEME - ahora en Lockedex.txt'),
    'Tus partidas se han copiado a Documentos\\Lockedex. Esta carpeta ya no se usa y puedes borrarla cuando quieras.\r\n'
  )
}

const fecha = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0')
  return {
    dia: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    hora: `${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
  }
}

const esEstadoValido = (texto) => {
  try {
    const datos = JSON.parse(texto)
    return !!datos && typeof datos.claves === 'object' && datos.claves !== null
  } catch {
    return false
  }
}

const copiasOrdenadas = () => {
  try {
    return fs
      .readdirSync(carpetaCopias())
      .filter((f) => f.startsWith('partidas-') && f.endsWith('.json'))
      .map((f) => path.join(carpetaCopias(), f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  } catch {
    return []
  }
}

const limpiarCopias = () => {
  const diarias = copiasOrdenadas().filter((f) =>
    /partidas-\d{4}-\d{2}-\d{2}\.json$/.test(f)
  )
  for (const viejo of diarias.slice(COPIAS_A_CONSERVAR)) {
    try {
      fs.unlinkSync(viejo)
    } catch {}
  }
}

// Una copia al día del archivo tal y como estaba antes del primer cambio del día
const copiaDiaria = () => {
  if (!fs.existsSync(archivoPartidas())) return
  const destino = path.join(carpetaCopias(), `partidas-${fecha().dia}.json`)
  if (fs.existsSync(destino)) return
  fs.copyFileSync(archivoPartidas(), destino)
  limpiarCopias()
}

const copiaManual = () => {
  if (!fs.existsSync(archivoPartidas())) return null
  const { dia, hora } = fecha()
  const destino = path.join(carpetaCopias(), `partidas-${dia}_${hora}.json`)
  fs.copyFileSync(archivoPartidas(), destino)
  return destino
}

const leerEstado = () => {
  const candidatos = [archivoPartidas(), ...copiasOrdenadas()]
  for (const archivo of candidatos) {
    try {
      const texto = fs.readFileSync(archivo, 'utf8')
      if (esEstadoValido(texto)) {
        if (archivo !== archivoPartidas()) {
          console.warn(`[escritorio] partidas.json dañado, usando ${archivo}`)
        }
        return texto
      }
    } catch {}
  }
  return null
}

let colaEscritura = Promise.resolve()
const escribirEstado = (texto) => {
  const escritura = colaEscritura.then(async () => {
    asegurarCarpetas()
    copiaDiaria()
    const tmp = archivoPartidas() + '.tmp'
    await fsp.writeFile(tmp, texto, 'utf8')
    await fsp.rename(tmp, archivoPartidas())
  })
  // la cola sigue aunque una escritura falle (antivirus, OneDrive, disco lleno): si se quedara rechazada, no
  // se volvería a guardar nada hasta reiniciar. Quien la pidió sí recibe el error
  colaEscritura = escritura.catch(() => {})
  return escritura
}

// ---------------------------------------------------------------------------
// Servidor local con la app web
// ---------------------------------------------------------------------------
// El servidor solo escucha en este equipo, pero cualquier web abierta en el navegador puede hacerle
// peticiones. Las partidas solo se entregan y se aceptan con la clave de este arranque, que reciben las
// ventanas de Lockedex por el preload, y si la petición va dirigida a este servidor (Host) y no viene de
// otra página (Origin). Una cabecera propia obliga además al navegador a pedir permiso antes, y no se da
const CLAVE_ESTADO = crypto.randomBytes(24).toString('hex')
const esDeLockedex = (req) => {
  const propio = String(process.env.ORIGIN || '')
  if (!propio || req.headers.host !== propio.replace('http://', '')) return false
  if (req.headers.origin && req.headers.origin !== propio) return false
  return req.headers['x-lockedex-clave'] === CLAVE_ESTADO
}

const manejarEstado = (req, res) => {
  if (!esDeLockedex(req)) {
    res.writeHead(403)
    return res.end()
  }

  if (req.method === 'GET') {
    const texto = leerEstado()
    if (!texto) {
      res.writeHead(204, { 'Cache-Control': 'no-store' })
      return res.end()
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    })
    return res.end(texto)
  }

  if (req.method === 'POST') {
    const trozos = []
    let tam = 0
    req.on('data', (c) => {
      tam += c.length
      if (tam > 200 * 1024 * 1024) req.destroy()
      else trozos.push(c)
    })
    req.on('end', async () => {
      const texto = Buffer.concat(trozos).toString('utf8')
      if (!esEstadoValido(texto)) {
        res.writeHead(400)
        return res.end('Datos no válidos')
      }
      try {
        await escribirEstado(texto)
        res.writeHead(204)
        res.end()
      } catch (e) {
        console.error('[escritorio] Error al guardar', e)
        res.writeHead(500)
        res.end(String(e))
      }
    })
    return
  }

  res.writeHead(405)
  res.end()
}

const escuchar = (servidor, puerto) =>
  new Promise((resolve, reject) => {
    servidor.once('error', reject)
    servidor.listen(puerto, '127.0.0.1', () => {
      servidor.off('error', reject)
      resolve(servidor.address().port)
    })
  })

// Todo se sirve en local, así que no se guarda nada en caché: tras una actualización
// la caché del navegador podía mezclar trozos de la versión anterior con la nueva.
const sinCache = (res) => {
  const poner = res.setHeader.bind(res)
  res.setHeader = (clave, valor) =>
    poner(clave, String(clave).toLowerCase() === 'cache-control' ? 'no-cache' : valor)
  const escribir = res.writeHead.bind(res)
  res.writeHead = (codigo, ...resto) => {
    for (const h of resto) {
      if (!h || typeof h !== 'object' || Array.isArray(h)) continue
      for (const k of Object.keys(h)) if (k.toLowerCase() === 'cache-control') h[k] = 'no-cache'
    }
    return escribir(codigo, ...resto)
  }
}

const limpiarCaches = async () => {
  try {
    await session.defaultSession.clearCache()
    await session.defaultSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] })
  } catch (e) {
    registrar('No se pudo limpiar la caché', e)
  }
}

// Qué puede cargar la app: lo suyo y las imágenes de internet que usa (fakemon de algunos ROM hacks y sprites
// animados de PokeAPI). Ningún script ni conexión de fuera: la ventana puede escribir partidas y ROM. Los scripts
// en línea se permiten porque app.html y SvelteKit los usan
const POLITICA = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://img.nuzlocke.app https://raw.githubusercontent.com",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ')

const arrancarServidor = async () => {
  let manejador = null
  const servidor = http.createServer((req, res) => {
    if (req.url.startsWith('/__escritorio/estado')) return manejarEstado(req, res)
    sinCache(res)
    res.setHeader('Content-Security-Policy', POLITICA)
    if (!manejador) {
      res.writeHead(503)
      return res.end('Cargando…')
    }
    manejador(req, res, () => {
      res.writeHead(404)
      res.end('No encontrado')
    })
  })

  let puerto
  try {
    puerto = await escuchar(servidor, PUERTO_PREFERIDO)
  } catch {
    puerto = await escuchar(servidor, 0)
  }

  const origen = `http://127.0.0.1:${puerto}`
  process.env.ORIGIN = origen
  const { handler } = await import(
    pathToFileURL(path.join(__dirname, 'app', 'handler.js')).href
  )
  manejador = handler
  return origen
}

// ---------------------------------------------------------------------------
// Ventanas
// ---------------------------------------------------------------------------
let ventana = null
let compacto = null
let origen = null

const ROJO = '#dc0a2d'

app.userAgentFallback = `${app.userAgentFallback} Lockedex/${app.getVersion()}`

const archivoConfig = () => path.join(app.getPath('userData'), 'config.json')
const leerConfig = () => {
  try {
    return JSON.parse(fs.readFileSync(archivoConfig(), 'utf8'))
  } catch {
    return {}
  }
}
const guardarConfig = (cambios) => {
  try {
    const c = { ...leerConfig(), ...cambios }
    fs.mkdirSync(path.dirname(archivoConfig()), { recursive: true })
    fs.writeFileSync(archivoConfig(), JSON.stringify(c, null, 2))
  } catch {}
}

const leerEstadoVentana = () => leerConfig().ventana || { width: 1280, height: 860 }

const guardarEstadoVentana = () => {
  if (!ventana || ventana.isDestroyed()) return
  guardarConfig({ ventana: { ...ventana.getNormalBounds(), maximizada: ventana.isMaximized() } })
}

const esInterna = (url) => {
  try {
    return new URL(url).origin === origen
  } catch {
    return false
  }
}

const guardarDesdeVentana = async (v = ventana) => {
  if (!v || v.isDestroyed()) return
  try {
    const r = await Promise.race([
      v.webContents.executeJavaScript('window.__escritorioGuardar ? window.__escritorioGuardar() : true'),
      new Promise((r) => setTimeout(() => r('tiempo agotado'), 3000))
    ])
    await colaEscritura
    if (process.env.NUZ_DEBUG) console.log('[escritorio] guardado al cerrar:', r)
  } catch (e) {
    if (process.env.NUZ_DEBUG) console.log('[escritorio] fallo al guardar al cerrar', e)
  }
}

const opcionesWeb = (extra = []) => ({
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false,
  preload: path.join(__dirname, 'preload.cjs'),
  additionalArguments: [`--lx-version=${app.getVersion()}`, `--lx-clave=${CLAVE_ESTADO}`, ...extra]
})

const protegerNavegacion = (v) => {
  v.webContents.setWindowOpenHandler(({ url }) => {
    if (esInterna(url)) return { action: 'allow' }
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  v.webContents.on('will-navigate', (e, url) => {
    if (esInterna(url)) return
    e.preventDefault()
    if (/^https?:/.test(url)) shell.openExternal(url)
  })
  v.on('page-title-updated', (e) => e.preventDefault())
}

// Botones de ventana propios (minimizar, maximizar y cerrar). Cada aviso actúa sobre la ventana que lo
// manda, sea la principal o la compacta
const estadoDeVentana = (v) => ({
  maximizada: v.isMaximized(),
  pantallaCompleta: v.isFullScreen(),
  maximizable: v.isMaximizable()
})

// El icono tiene que cambiar también cuando se maximiza sin pulsar el botón: doble clic en la barra,
// Win+flechas, arrastrar la ventana o F11
const avisarEstadoVentana = (v) => {
  const avisar = () => {
    if (!v.isDestroyed()) v.webContents.send('lx:ventana-cambio', estadoDeVentana(v))
  }
  for (const suceso of ['maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) v.on(suceso, avisar)
}

const ventanaDe = (e) => BrowserWindow.fromWebContents(e.sender)

ipcMain.handle('lx:ventana-estado', (e) => {
  const v = ventanaDe(e)
  return v ? estadoDeVentana(v) : null
})
ipcMain.on('lx:ventana-minimizar', (e) => ventanaDe(e)?.minimize())
ipcMain.on('lx:ventana-maximizar', (e) => {
  const v = ventanaDe(e)
  if (!v) return
  if (v.isFullScreen()) v.setFullScreen(false)
  else if (v.isMaximized()) v.unmaximize()
  else if (v.isMaximizable()) v.maximize()
})
// close() y no destroy(): así la ventana principal guarda antes de cerrarse, como con el botón de Windows
ipcMain.on('lx:ventana-cerrar', (e) => ventanaDe(e)?.close())

const crearVentana = () => {
  const estado = leerEstadoVentana()
  ventana = new BrowserWindow({
    x: estado.x,
    y: estado.y,
    width: estado.width || 1280,
    height: estado.height || 860,
    minWidth: 520,
    minHeight: 500,
    title: NOMBRE,
    icon: path.join(__dirname, 'icono.png'),
    backgroundColor: ROJO,
    // sin los botones de Windows: los pinta la propia app (BotonesVentana.svelte)
    titleBarStyle: 'hidden',
    show: false,
    webPreferences: opcionesWeb()
  })
  if (estado.maximizada) ventana.maximize()
  if (process.env.NUZ_DEBUG) globalThis.__ventana = ventana

  ventana.once('ready-to-show', () => ventana.show())
  protegerNavegacion(ventana)
  vigilarErrores(ventana, 'ventana')
  avisarEstadoVentana(ventana)

  let cerrando = false
  ventana.on('close', async (e) => {
    guardarEstadoVentana()
    if (cerrando) return
    e.preventDefault()
    await guardarDesdeVentana()
    cerrando = true
    if (compacto && !compacto.isDestroyed()) compacto.destroy()
    ventana.close()
  })

  // Prueba de arranque (la usa la compilación automática en Windows)
  if (process.argv.includes('--prueba-arranque')) {
    const fallo = setTimeout(() => app.exit(2), 60000)
    ventana.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 4000))
      const ok = await ventana.webContents
        .executeJavaScript("!!document.querySelector('.lx-barra') && !!localStorage.getItem('nuzlocke.user')")
        .catch(() => false)
      clearTimeout(fallo)
      console.log(ok ? 'PRUEBA_ARRANQUE_OK' : 'PRUEBA_ARRANQUE_FALLO')
      app.exit(ok ? 0 : 1)
    })
  }

  ventana.loadURL(origen + '/')
}

// Modo compacto: ventanita siempre encima con tu equipo y el próximo jefe
const alternarCompacto = () => {
  if (compacto && !compacto.isDestroyed()) {
    compacto.close()
    return
  }
  const c = leerConfig().compacto || {}
  compacto = new BrowserWindow({
    x: c.x,
    y: c.y,
    width: c.width || 340,
    height: c.height || 600,
    minWidth: 280,
    minHeight: 260,
    title: `${NOMBRE} · compacto`,
    icon: path.join(__dirname, 'icono.png'),
    backgroundColor: ROJO,
    alwaysOnTop: true,
    titleBarStyle: 'hidden',
    skipTaskbar: false,
    webPreferences: opcionesWeb(['--lx-compacto'])
  })
  compacto.setAlwaysOnTop(true, 'floating')
  protegerNavegacion(compacto)
  vigilarErrores(compacto, 'compacto')
  avisarEstadoVentana(compacto)
  compacto.on('close', () => {
    if (!compacto.isDestroyed()) guardarConfig({ compacto: compacto.getBounds() })
  })
  compacto.on('closed', () => (compacto = null))
  compacto.loadURL(origen + '/compacto')
}

const enfocarPrincipal = () => {
  if (!ventana || ventana.isDestroyed()) return
  if (ventana.isMinimized()) ventana.restore()
  ventana.show()
  ventana.focus()
}

// ---------------------------------------------------------------------------
// Copias de seguridad y diálogos
// ---------------------------------------------------------------------------
const restaurarCopia = async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(ventana, {
    title: 'Restaurar copia de seguridad',
    defaultPath: carpetaCopias(),
    filters: [{ name: 'Partidas', extensions: ['json'] }],
    properties: ['openFile']
  })
  if (canceled || !filePaths[0]) return

  const texto = fs.readFileSync(filePaths[0], 'utf8')
  if (!esEstadoValido(texto)) {
    return dialog.showMessageBox(ventana, {
      type: 'error',
      title: 'Archivo no válido',
      message: 'Ese archivo no es una copia de seguridad de Lockedex.'
    })
  }

  const { response } = await dialog.showMessageBox(ventana, {
    type: 'warning',
    buttons: ['Restaurar', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    title: 'Restaurar copia de seguridad',
    message: '¿Sustituir tus partidas actuales por esta copia?',
    detail: 'Antes de restaurar se guardará una copia de tus partidas actuales en la carpeta de copias de seguridad.'
  })
  if (response !== 0) return

  await guardarDesdeVentana()
  copiaManual()
  const datos = JSON.parse(texto)
  datos.claves['__escritorio.rev'] = String(Date.now())
  if (compacto && !compacto.isDestroyed()) compacto.close()
  await ventana.loadURL('about:blank')
  await escribirEstado(JSON.stringify(datos))
  ventana.loadURL(origen + '/')
}

const hacerCopia = async () => {
  await guardarDesdeVentana()
  const destino = copiaManual()
  dialog.showMessageBox(ventana, {
    type: destino ? 'info' : 'warning',
    title: 'Copia de seguridad',
    message: destino ? 'Copia de seguridad guardada.' : 'Todavía no hay partidas que copiar.',
    detail: destino || ''
  })
}

const acercaDe = () =>
  dialog.showMessageBox(ventana, {
    type: 'none',
    icon: nativeImage.createFromPath(path.join(__dirname, 'icono.png')).resize({ width: 64, height: 64 }),
    title: `Acerca de ${NOMBRE}`,
    message: `${NOMBRE} · v${app.getVersion()}`,
    detail: [
      'Tu Pokédex para Nuzlockes.',
      '',
      'Basado en nuzlocke-redux (nuzlocke-redux.vercel.app), creado por domtronn',
      'y mantenido por Bassel-T, con licencia BSD-3. Datos de movimientos y',
      'nombres en español: PokeAPI.',
      '',
      'Tus partidas se guardan en:',
      archivoPartidas(),
      '',
      'Atajos: Ctrl+Alt+L modo compacto · Ctrl+Alt+K traer Lockedex al frente',
      '',
      'Lockedex no envía estadísticas ni usa Google Analytics.',
      'Pokémon y sus nombres son marcas de Nintendo, Creatures Inc. y GAME FREAK inc.'
    ].join('\n')
  })

// ---------------------------------------------------------------------------
// Registro de errores (Documentos\Lockedex\registro-de-errores.txt)
// ---------------------------------------------------------------------------
const archivoRegistro = () => path.join(carpetaDatos(), 'registro-de-errores.txt')
const registrar = (origenTexto, mensaje) => {
  try {
    asegurarCarpetas()
    const linea = `[${new Date().toISOString()}] v${app.getVersion()} ${origenTexto}: ${String(mensaje).slice(0, 2000)}\r\n`
    const ruta = archivoRegistro()
    if (fs.existsSync(ruta) && fs.statSync(ruta).size > 512 * 1024) {
      const texto = fs.readFileSync(ruta, 'utf8')
      fs.writeFileSync(ruta, texto.slice(texto.length / 2))
    }
    fs.appendFileSync(ruta, linea)
  } catch {}
}
process.on('uncaughtException', (e) => registrar('principal', e?.stack || e))
process.on('unhandledRejection', (e) => registrar('principal', e?.stack || e))

const vigilarErrores = (v, nombre) => {
  v.webContents.on('console-message', (e, nivel, mensaje, linea, fuente) => {
    const lvl = e?.level ?? nivel
    const msg = e?.message ?? mensaje
    if (lvl === 'error' || lvl === 3) registrar(nombre, `${msg} (${e?.sourceId ?? fuente ?? ''}:${e?.lineNumber ?? linea ?? ''})`)
  })
  v.webContents.on('render-process-gone', (_e, d) => registrar(nombre, `la ventana se cerró de golpe: ${d?.reason}`))
  v.webContents.on('did-fail-load', (_e, codigo, desc, url) => registrar(nombre, `no cargó ${url}: ${codigo} ${desc}`))
}

// ---------------------------------------------------------------------------
// Partida del emulador (.sav)
// ---------------------------------------------------------------------------
let savVigilado = null
const EXT_SAV = ['sav', 'srm', 'sa1', 'sa2', 'dsv', 'fla']

// Lo que la ventana puede leer y escribir como partida: solo archivos con extensión de partida de emulador
const esPartida = (ruta) => typeof ruta === 'string' && path.isAbsolute(ruta) && EXT_SAV.includes(path.extname(ruta).slice(1).toLowerCase())

const igualQue = (a, b) => a.mtimeMs === b.mtimeMs && a.size === b.size
// El emulador puede estar escribiendo: se mira el archivo antes y después de leerlo y, si ha cambiado, se lee otra
// vez. La fecha que se devuelve es la de antes, así que con unos datos viejos «lx:escribir-sav» se niega
const leerSav = (ruta) => {
  for (let intento = 1; ; intento++) {
    const antes = fs.statSync(ruta)
    const datos = fs.readFileSync(ruta)
    if (intento === 3 || (igualQue(antes, fs.statSync(ruta)) && datos.length === antes.size)) return { ruta, nombre: path.basename(ruta), fecha: antes.mtimeMs, datos: new Uint8Array(datos) }
  }
}

ipcMain.handle('lx:elegir-sav', async (e) => {
  const v = BrowserWindow.fromWebContents(e.sender)
  const { canceled, filePaths } = await dialog.showOpenDialog(v, {
    title: 'Elige la partida de tu emulador',
    defaultPath: leerConfig().carpetaSav || app.getPath('documents'),
    filters: [{ name: 'Partidas de emulador', extensions: EXT_SAV }],
    properties: ['openFile']
  })
  if (canceled || !filePaths[0] || !esPartida(filePaths[0])) return null
  guardarConfig({ carpetaSav: path.dirname(filePaths[0]) })
  return leerSav(filePaths[0])
})

ipcMain.handle('lx:leer-sav', (_e, ruta) => {
  try {
    return esPartida(ruta) ? leerSav(ruta) : null
  } catch {
    return null
  }
})

// Escribir una partida modificada (huevos del Egglocke). Antes, una copia de seguridad al lado del
// original. Si el archivo ha cambiado desde que se leyó (el emulador guardó mientras tanto), no se toca.
ipcMain.handle('lx:escribir-sav', async (_e, { ruta, datos, fechaLeida }) => {
  const temporal = ruta + '.lockedex-tmp'
  try {
    if (!esPartida(ruta) || !fs.existsSync(ruta)) return { ok: false, motivo: 'no-existe' }
    const actual = fs.statSync(ruta)
    if (fechaLeida && Math.abs(actual.mtimeMs - fechaLeida) > 1) return { ok: false, motivo: 'cambiado' }
    const sello = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
    const copia = path.join(path.dirname(ruta), `${path.basename(ruta)}.antes-de-lockedex-${sello}.bak`)
    await fsp.copyFile(ruta, copia)
    await fsp.writeFile(temporal, Buffer.from(datos))
    // el emulador puede haber guardado mientras se hacían la copia y el temporal: se mira otra vez justo antes
    if (!igualQue(actual, fs.statSync(ruta))) {
      await fsp.rm(temporal, { force: true })
      return { ok: false, motivo: 'cambiado' }
    }
    await fsp.rename(temporal, ruta)
    return { ok: true, copia, nombreCopia: path.basename(copia), fecha: fs.statSync(ruta).mtimeMs }
  } catch (e) {
    // (con el emulador sujetando la partida, el cambio de nombre falla: que no quede el temporal al lado)
    await fsp.rm(temporal, { force: true }).catch(() => {})
    return { ok: false, motivo: 'error', detalle: String(e?.message || e) }
  }
})

// ---------------------------------------------------------------------------
// Randomizer: la ROM del usuario (.gba) se lee y la aleatorizada se guarda AL LADO, con otro nombre.
// La original no se toca nunca.
// ---------------------------------------------------------------------------
let colaRomsPrueba = null
ipcMain.handle('lx:elegir-rom', async (e) => {
  // Solo para las pruebas automáticas (con NUZ_DEBUG): varias ROM por turno (LOCKEDEX_ROMS_PRUEBA, separadas por «|»)
  if (process.env.NUZ_DEBUG && process.env.LOCKEDEX_ROMS_PRUEBA) {
    colaRomsPrueba ||= process.env.LOCKEDEX_ROMS_PRUEBA.split('|')
    const r = colaRomsPrueba.shift()
    colaRomsPrueba.push(r)
    if (r && fs.existsSync(r)) return { ruta: r, nombre: path.basename(r), tamano: fs.statSync(r).size, datos: new Uint8Array(fs.readFileSync(r)) }
  }
  // Solo para las pruebas automáticas (con NUZ_DEBUG): una ROM fija en vez del diálogo
  if (process.env.NUZ_DEBUG && process.env.LOCKEDEX_ROM_PRUEBA && fs.existsSync(process.env.LOCKEDEX_ROM_PRUEBA)) {
    const r = process.env.LOCKEDEX_ROM_PRUEBA
    return { ruta: r, nombre: path.basename(r), tamano: fs.statSync(r).size, datos: new Uint8Array(fs.readFileSync(r)) }
  }
  const v = BrowserWindow.fromWebContents(e.sender)
  const { canceled, filePaths } = await dialog.showOpenDialog(v, {
    title: 'Elige tu ROM (GBA, o Diamante, Perla o Platino de DS)',
    defaultPath: leerConfig().carpetaRom || leerConfig().carpetaSav || app.getPath('documents'),
    filters: [
      { name: 'ROM de GBA o de DS', extensions: ['gba', 'nds'] },
      { name: 'Todos los archivos', extensions: ['*'] }
    ],
    properties: ['openFile']
  })
  if (canceled || !filePaths[0]) return null
  const ruta = filePaths[0]
  const st = fs.statSync(ruta)
  // GBA: 32 MB como mucho; DS: 512 MB (Diamante y Perla ocupan 64)
  if (st.size > (/\.nds$/i.test(ruta) ? 512 : 32) * 1024 * 1024) return { ruta, nombre: path.basename(ruta), error: 'grande' }
  guardarConfig({ carpetaRom: path.dirname(ruta) })
  return { ruta, nombre: path.basename(ruta), tamano: st.size, datos: new Uint8Array(fs.readFileSync(ruta)) }
})

ipcMain.handle('lx:guardar-rom-aleatoria', async (_e, { rutaOriginal, datos, sufijo, registroTexto, nombre }) => {
  try {
    if (!rutaOriginal || !fs.existsSync(rutaOriginal)) return { ok: false, motivo: 'no-existe' }
    const dir = path.dirname(rutaOriginal)
    const base = path.basename(rutaOriginal, path.extname(rutaOriginal))
    const limpio = String(sufijo || 'aleatoria').replace(/[\\/:*?"<>|]/g, '').slice(0, 40)
    // el nombre que elija el usuario (sin carpetas ni caracteres prohibidos), o «<original> (Lockedex SEMILLA)»
    const ext = /\.nds$/i.test(rutaOriginal) ? '.nds' : '.gba'
    const propio = String(nombre || '').replace(/\.(gba|nds)$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120)
    const raiz = propio || `${base} (Lockedex ${limpio})`
    let destino = path.join(dir, `${raiz}${ext}`)
    for (let n = 2; fs.existsSync(destino) && n < 100; n++) destino = path.join(dir, `${raiz} ${n}${ext}`)
    if (path.resolve(destino) === path.resolve(rutaOriginal)) return { ok: false, motivo: 'misma' }
    await fsp.writeFile(destino, Buffer.from(datos))
    let registro = null
    if (registroTexto) {
      registro = destino.replace(/\.(gba|nds)$/i, '.log.txt')
      await fsp.writeFile(registro, registroTexto, 'utf8')
    }
    return { ok: true, ruta: destino, nombre: path.basename(destino), registro: registro && path.basename(registro) }
  } catch (e) {
    return { ok: false, motivo: 'error', detalle: String(e?.message || e) }
  }
})

// Arreglo de una ROM aleatoria ya hecha (el Randomizer comprueba antes que es la de la run): se reescribe en su
// sitio, para que el emulador siga encontrando el .sav, con una copia de seguridad al lado (.gba.bak)
ipcMain.handle('lx:arreglar-rom', async (_e, { ruta, datos }) => {
  try {
    if (!ruta || !/\.gba$/i.test(ruta) || !fs.existsSync(ruta)) return { ok: false, motivo: 'no-existe' }
    if (!datos || fs.statSync(ruta).size !== datos.length) return { ok: false, motivo: 'tamano' }
    let copia = `${ruta}.bak`
    for (let n = 2; fs.existsSync(copia) && n < 100; n++) copia = `${ruta}.${n}.bak`
    await fsp.copyFile(ruta, copia)
    await fsp.writeFile(ruta, Buffer.from(datos))
    return { ok: true, copia: path.basename(copia) }
  } catch (e) {
    // en Windows falla si el emulador tiene la ROM abierta y bloqueada
    return { ok: false, motivo: e?.code === 'EBUSY' || e?.code === 'EPERM' ? 'abierta' : 'error', detalle: String(e?.message || e) }
  }
})

// Copia de la partida del emulador con el nombre de una ROM nueva, en su misma carpeta («Usar su semilla»: el
// emulador busca la partida con el nombre de la ROM). Nunca pisa un archivo, ni mueve ni borra nada
ipcMain.handle('lx:copiar-sav', async (_e, { origen, nombreBase } = {}) => {
  try {
    if (typeof origen !== 'string' || !path.isAbsolute(origen) || !/\.(sav|dsv)$/i.test(origen) || !fs.existsSync(origen) || !fs.statSync(origen).isFile()) return { ok: false, motivo: 'no-existe' }
    if (typeof nombreBase !== 'string' || !nombreBase.trim() || /[\\/:*?"<>|\x00-\x1f]/.test(nombreBase) || /^\.+$/.test(nombreBase) || nombreBase.length > 200) return { ok: false, motivo: 'nombre' }
    const destino = path.join(path.dirname(origen), nombreBase + path.extname(origen))
    if (path.dirname(path.resolve(destino)) !== path.dirname(path.resolve(origen))) return { ok: false, motivo: 'nombre' }
    await fsp.copyFile(origen, destino, fs.constants.COPYFILE_EXCL)
    return { ok: true, ruta: destino, nombre: path.basename(destino) }
  } catch (e) {
    return { ok: false, motivo: e?.code === 'EEXIST' ? 'existe' : 'error', detalle: String(e?.message || e) }
  }
})

// Diagnóstico de una ROM aleatoria (texto, sin la ROM) en Documentos\Lockedex, para mandarlo
ipcMain.handle('lx:guardar-diagnostico', async (_e, texto) => {
  try {
    asegurarCarpetas()
    const sello = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13)
    const ruta = path.join(carpetaDatos(), `diagnostico-rom-${sello}.txt`)
    await fsp.writeFile(ruta, String(texto), 'utf8')
    return { ok: true, ruta }
  } catch (e) {
    return { ok: false, detalle: String(e?.message || e) }
  }
})

ipcMain.handle('lx:mostrar-archivo', (_e, ruta) => {
  if (ruta && fs.existsSync(ruta)) shell.showItemInFolder(ruta)
  return true
})

ipcMain.handle('lx:vigilar-sav', (_e, ruta) => {
  if (savVigilado) fs.unwatchFile(savVigilado)
  savVigilado = null
  if (!ruta || !fs.existsSync(ruta)) return false
  savVigilado = ruta
  fs.watchFile(ruta, { interval: 1500 }, (actual, anterior) => {
    if (actual.mtimeMs === anterior.mtimeMs) return
    for (const v of BrowserWindow.getAllWindows()) v.webContents.send('lx:sav-cambiado', ruta)
  })
  return true
})

// ---------------------------------------------------------------------------
// Actualizaciones automáticas (GitHub Releases)
// ---------------------------------------------------------------------------
let estadoActualizacion = null
let actualizador = null
let busquedaManual = false

const avisarActualizacion = (estado) => {
  estadoActualizacion = { ...estado, manual: busquedaManual }
  for (const v of BrowserWindow.getAllWindows()) v.webContents.send('lx:actualizacion', estadoActualizacion)
  if (['al-dia', 'error', 'lista'].includes(estado.estado)) busquedaManual = false
}

const mb = (bytes) => `${(bytes / 1048576).toFixed(0)} MB`

const prepararActualizaciones = async () => {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return
  try {
    const { default: eu } = await import('electron-updater')
    actualizador = eu.autoUpdater
    actualizador.autoDownload = true
    // Registro del actualizador: ahí se ve si la descarga es diferencial («Download block maps»,
    // «Full: … To download: …») o si ha tenido que bajar el instalador entero
    actualizador.logger = {
      info: (m) => registrar('actualizaciones', m),
      warn: (m) => registrar('actualizaciones', m),
      error: (m) => registrar('actualizaciones', m),
      debug: () => {}
    }
    actualizador.autoInstallOnAppQuit = true
    actualizador.on('checking-for-update', () => avisarActualizacion({ estado: 'buscando' }))
    actualizador.on('update-available', (i) => avisarActualizacion({ estado: 'descargando', version: i.version, progreso: 0 }))
    actualizador.on('update-not-available', () => avisarActualizacion({ estado: 'al-dia' }))
    actualizador.on('download-progress', (p) =>
      avisarActualizacion({
        estado: 'descargando',
        version: estadoActualizacion?.version,
        progreso: Math.round(p.percent),
        mb: `${mb(p.transferred)} de ${mb(p.total)}`,
        velocidad: `${(p.bytesPerSecond / 1048576).toFixed(1)} MB/s`
      })
    )
    actualizador.on('update-downloaded', (i) => avisarActualizacion({ estado: 'lista', version: i.version }))
    actualizador.on('error', (e) => {
      registrar('actualizaciones', e?.stack || e)
      avisarActualizacion({ estado: 'error', mensaje: String(e?.message || e) })
    })
    setTimeout(() => actualizador.checkForUpdates().catch(() => {}), 8000)
    setInterval(() => actualizador.checkForUpdates().catch(() => {}), 4 * 60 * 60 * 1000)
  } catch (e) {
    registrar('actualizaciones', e?.stack || e)
  }
}

ipcMain.handle('lx:estado-actualizacion', () => estadoActualizacion)
if (process.env.NUZ_DEBUG) globalThis.__avisar = avisarActualizacion

const buscarActualizacion = async () => {
  busquedaManual = true
  if (!actualizador) return avisarActualizacion({ estado: 'no-disponible' })
  // Si ya está descargando o lista, se vuelve a enseñar ese estado
  if (['descargando', 'lista'].includes(estadoActualizacion?.estado)) return avisarActualizacion(estadoActualizacion)
  try {
    await actualizador.checkForUpdates()
  } catch (e) {
    avisarActualizacion({ estado: 'error', mensaje: String(e?.message || e) })
  }
}

const instalarActualizacion = async () => {
  if (!actualizador) return
  avisarActualizacion({ estado: 'instalando', version: estadoActualizacion?.version })
  await guardarDesdeVentana()
  if (compacto && !compacto.isDestroyed()) await guardarDesdeVentana(compacto)
  // Instalador visible (con su barra de progreso) y Lockedex se vuelve a abrir al terminar
  setTimeout(() => actualizador.quitAndInstall(false, true), 600)
}

// ---------------------------------------------------------------------------
// Acciones pedidas desde la ventana
// ---------------------------------------------------------------------------
// El modo compacto no escribe la partida directamente: la ventana principal tiene los datos
// en memoria y los sobrescribiría. Le reenviamos la acción para que la aplique ella.
ipcMain.handle('lx:accion-partida', async (_e, datos) => {
  if (!ventana || ventana.isDestroyed()) return { ok: false, motivo: 'sin-ventana' }
  ventana.webContents.send('lx:accion-partida', datos)
  return { ok: true }
})

ipcMain.handle('lx:accion', async (_e, nombre) => {
  switch (nombre) {
    case 'copia':
      return hacerCopia()
    case 'restaurar':
      return restaurarCopia()
    case 'carpeta':
      asegurarCarpetas()
      return shell.openPath(carpetaDatos())
    case 'acerca':
      return acercaDe()
    case 'compacto':
      return alternarCompacto()
    case 'principal':
      return enfocarPrincipal()
    case 'buscar-actualizacion':
      return buscarActualizacion()
    case 'instalar-actualizacion':
      return instalarActualizacion()
    case 'web-original':
      return shell.openExternal(WEB_ORIGINAL)
    case 'registro':
      if (!fs.existsSync(archivoRegistro())) registrar('info', 'registro creado (todavía no hay errores)')
      return shell.openPath(archivoRegistro())
    case 'devtools':
      return ventana?.webContents.toggleDevTools()
  }
})

// Menú oculto: solo mantiene los atajos de teclado habituales
const construirMenu = () => {
  const plantilla = [
    {
      label: 'Lockedex',
      submenu: [
        { label: 'Copia de seguridad', accelerator: 'CmdOrCtrl+S', click: hacerCopia },
        { label: 'Recargar', role: 'reload' },
        { label: 'Atrás', accelerator: 'Alt+Left', click: () => ventana?.webContents.navigationHistory.goBack() },
        { label: 'Aumentar zoom', role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
        { label: 'Reducir zoom', role: 'zoomOut' },
        { label: 'Tamaño original', role: 'resetZoom' },
        { label: 'Pantalla completa', role: 'togglefullscreen' },
        { label: 'Herramientas de desarrollo', role: 'toggleDevTools' },
        { label: 'Salir', role: 'quit' }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(plantilla))
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------
app.on('second-instance', enfocarPrincipal)
app.on('window-all-closed', () => app.quit())
app.on('will-quit', () => globalShortcut.unregisterAll())

app.whenReady().then(async () => {
  try {
    migrarDatosAnteriores()
    asegurarCarpetas()
    await limpiarCaches()
    origen = await arrancarServidor()
    construirMenu()
    crearVentana()
    globalShortcut.register('CommandOrControl+Alt+L', alternarCompacto)
    globalShortcut.register('CommandOrControl+Alt+K', enfocarPrincipal)
    prepararActualizaciones()
  } catch (e) {
    dialog.showErrorBox(NOMBRE, `No se pudo arrancar Lockedex:\n\n${e?.stack || e}`)
    app.quit()
  }
})
