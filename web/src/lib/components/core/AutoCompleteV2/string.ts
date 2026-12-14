export const pluralise = (s: string, amt: number) =>
  amt === 1 ? s.replace(/s$/, '') : s.replace(/s?$/, 's')
export const normalise = (s?: string): string => (s || '').toLowerCase().trim()

const escaparHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Resalta lo buscado en una opción de lista. El resultado se pinta con {@html}: el texto se escapa, y lo buscado
// se trata como texto, no como expresión regular (un «(» dejaba las opciones en «undefined»). Se parte el texto
// de una vez para que una palabra no case dentro de las etiquetas que ha puesto otra
export const htmlLabel = (text: string, search?: string): string => {
  const trozos = (search || '').split(' ').filter(Boolean).map(escaparRegex)
  const texto = String(text ?? '')
  if (!trozos.length) return escaparHtml(texto)
  return texto
    .split(new RegExp(`(${trozos.join('|')})`, 'gi'))
    .map((t, i) => (i % 2 ? `<b>${escaparHtml(t)}</b>` : escaparHtml(t)))
    .join('')
}
