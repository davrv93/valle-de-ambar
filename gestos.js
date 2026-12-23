// Transiciones faciales en segundos; independientes de la frecuencia de dibujo.
export function avanzarGesto(canal, objetivo, dt) {
  objetivo = Math.min(1, Math.max(0, objetivo));
  if (canal.objetivo !== objetivo) {
    canal.desde = canal.valor;
    canal.objetivo = objetivo;
    canal.tiempo = 0;
    canal.duracion = objetivo > canal.valor ? 5 / 30 : 16 / 30;
  }
  canal.tiempo = Math.min(canal.duracion, canal.tiempo + Math.max(0, dt));
  const t = canal.duracion ? canal.tiempo / canal.duracion : 1;
  const curva = t * t * (3 - 2 * t);
  canal.valor = canal.desde + (objetivo - canal.desde) * curva;
  return canal.valor;
}
export const canalGesto = () => ({ valor: 0, desde: 0, objetivo: 0, tiempo: 0, duracion: 0 });
