// Puente seguro entre la ventana de Lockedex y el programa (proceso principal)
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('lockedex', {
  version: process.argv.find((a) => a.startsWith('--lx-version='))?.split('=')[1] || '',
  compacto: process.argv.includes('--lx-compacto'),
  // clave de este arranque para leer y guardar las partidas (la usa el guardado de app.html)
  claveEstado: process.argv.find((a) => a.startsWith('--lx-clave='))?.split('=')[1] || '',

  // Botones de ventana propios: actúan sobre la ventana que los pulsa
  ventana: {
    minimizar: () => ipcRenderer.send('lx:ventana-minimizar'),
    alternarMaximizar: () => ipcRenderer.send('lx:ventana-maximizar'),
    cerrar: () => ipcRenderer.send('lx:ventana-cerrar'),
    estado: () => ipcRenderer.invoke('lx:ventana-estado'),
    alCambiar: (cb) => {
      const f = (_e, estado) => cb(estado)
      ipcRenderer.on('lx:ventana-cambio', f)
      return () => ipcRenderer.removeListener('lx:ventana-cambio', f)
    }
  },

  // Acciones del menú: copia, restaurar, carpeta, acerca, compacto, ...
  accion: (nombre, datos) => ipcRenderer.invoke('lx:accion', nombre, datos),

  // Partida del emulador (.sav)
  elegirSav: () => ipcRenderer.invoke('lx:elegir-sav'),
  leerSav: (ruta) => ipcRenderer.invoke('lx:leer-sav', ruta),
  escribirSav: (datos) => ipcRenderer.invoke('lx:escribir-sav', datos),
  copiarSav: (datos) => ipcRenderer.invoke('lx:copiar-sav', datos),
  vigilarSav: (ruta) => ipcRenderer.invoke('lx:vigilar-sav', ruta),

  // Randomizer: ROM de la 3.ª gen (la aleatorizada se guarda al lado, la original no se toca)
  elegirRom: () => ipcRenderer.invoke('lx:elegir-rom'),
  guardarRomAleatoria: (datos) => ipcRenderer.invoke('lx:guardar-rom-aleatoria', datos),
  arreglarRom: (datos) => ipcRenderer.invoke('lx:arreglar-rom', datos),
  mostrarArchivo: (ruta) => ipcRenderer.invoke('lx:mostrar-archivo', ruta),
  guardarDiagnostico: (texto) => ipcRenderer.invoke('lx:guardar-diagnostico', texto),
  alCambiarSav: (cb) => {
    const f = (_e, ruta) => cb(ruta)
    ipcRenderer.on('lx:sav-cambiado', f)
    return () => ipcRenderer.removeListener('lx:sav-cambiado', f)
  },

  // Acciones rápidas del modo compacto: se envían a la ventana principal, que es la que guarda
  accionPartida: (datos) => ipcRenderer.invoke('lx:accion-partida', datos),
  alAccionPartida: (cb) => {
    const f = (_e, datos) => cb(datos)
    ipcRenderer.on('lx:accion-partida', f)
    return () => ipcRenderer.removeListener('lx:accion-partida', f)
  },

  // Actualizaciones
  alActualizar: (cb) => {
    const f = (_e, estado) => cb(estado)
    ipcRenderer.on('lx:actualizacion', f)
    ipcRenderer.invoke('lx:estado-actualizacion').then((e) => e && cb(e))
    return () => ipcRenderer.removeListener('lx:actualizacion', f)
  }
})
