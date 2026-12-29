// Contrato de /api/manufactura/tiempo-real/hora-a-hora (módulo Tiempo Real). Igual al de la app de Manufactura, pero los valores que allí
// son fijos de ejemplo aquí llegan en null y se muestran como "Sin dato".
export interface CuadroPlantaHoraHora {
  key: "MS" | "FV" | "RTM" | "MBL" | "CEFI" | "RMOLD";
  nombre: string;
  subtitulo: string;
  calidad: number | null;
  metaDia: number;
  realDia: number | null;
  cumplimientoPct: number | null;
  unidad: string;
  puntos: {
    hora: string;
    metaAcum: number;
    realAcum: number | null;
    realHora: number | null;
  }[];
}
