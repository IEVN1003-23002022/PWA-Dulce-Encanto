import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SesionService } from '../../services/sesion.service';

interface ResumenReportes {
  pedidos_total: number;
  pedidos_pendientes: number;
  pedidos_confirmados: number;
  pedidos_cancelados: number;
  importe_confirmado: number;
  descuentos_aplicados: number;
  clientes_total: number;
  calificacion_promedio: number | null;
  opiniones_total: number;
}
interface VentaPeriodo { periodo: string; importe: number; pedidos: number; }
interface ProductoReporte { id_producto: number; nombre: string; unidades: number; importe: number; }
interface PromocionReporte { id_promocion: number; nombre: string; usos: number; descuento_total: number; }
interface CobrosResumen { movimientos: number; total_confirmado: number; }
interface CobroMes { periodo: string; movimientos: number; importe: number; }
interface CobroMetodo { metodo: string; movimientos: number; importe: number; }
interface EstadoProduccionReporte { estado: string; producciones: number; pasteles: number; }
interface DashboardApi {
  cobros_resumen: CobrosResumen;
  cobros_por_mes: CobroMes[];
  cobros_por_metodo: CobroMetodo[];
  produccion_estados: EstadoProduccionReporte[];
}
interface ReporteApi {
  resumen: ResumenReportes;
  ventas_por_mes: VentaPeriodo[];
  productos: ProductoReporte[];
  promociones: PromocionReporte[];
  dashboard?: DashboardApi;
}

@Component({
  selector: 'app-reportes',
  imports: [RouterLink, FormsModule],
  templateUrl: './reportes.html',
  styleUrl: './reportes.css'
})
export class ReportesComponent {
  readonly sesionService = inject(SesionService);
  private readonly http = inject(HttpClient);
  private readonly url = 'http://localhost:5000/api/admin/reportes';
  private consultaInicial = false;

  readonly fechaHoy = this.fechaLocal(new Date());
  fechaInicio = this.fechaLocal(new Date(new Date().getFullYear(), 0, 1));
  fechaFin = this.fechaHoy;

  reporte = signal<ReporteApi | null>(null);
  cargando = signal(false);
  error = signal('');

  readonly ventas = computed(() => this.reporte()?.ventas_por_mes ?? []);
  readonly productos = computed(() => this.reporte()?.productos ?? []);
  readonly promociones = computed(() => this.reporte()?.promociones ?? []);
  readonly escalaVentas = computed(() => Math.max(1, ...this.ventas().map(dato => dato.importe)));
  readonly escalaProductos = computed(() => Math.max(1, ...this.productos().map(dato => dato.unidades)));

  // Indicadores calculados exclusivamente a partir de las mismas filas del reporte.
  readonly resumen = computed(() => this.reporte()?.resumen ?? null);
  readonly dashboard = computed(() => this.reporte()?.dashboard ?? null);
  readonly cobrosMes = computed(() => this.dashboard()?.cobros_por_mes ?? []);
  readonly cobrosMetodo = computed(() => this.dashboard()?.cobros_por_metodo ?? []);
  readonly estadosProduccion = computed(() => this.dashboard()?.produccion_estados ?? []);
  readonly maxCobro = computed(() => Math.max(1, ...this.cobrosMes().map(x => Number(x.importe))));
  readonly maxMetodo = computed(() => Math.max(1, ...this.cobrosMetodo().map(x => Number(x.importe))));
  readonly maxProductoValor = computed(() => Math.max(1, ...this.productos().map(x => Number(x.importe))));
  readonly unidadesVendidas = computed(() => this.productos().reduce((s, x) => s + Number(x.unidades), 0));
  readonly valorBrutoProductos = computed(() => this.redondear(this.productos().reduce((s, x) => s + Number(x.importe), 0)));
  readonly descuentosTotal = computed(() => Number(this.resumen()?.descuentos_aplicados ?? 0));
  readonly conciliacionCorrecta = computed(() =>
    Math.abs(this.redondear(this.valorBrutoProductos() - this.descuentosTotal()) -
      Number(this.resumen()?.importe_confirmado ?? 0)) < 0.011
  );
  readonly valorConfirmado = computed(() => Number(this.resumen()?.importe_confirmado ?? 0));
  readonly ticketPromedio = computed(() => {
    const n = Number(this.resumen()?.pedidos_confirmados ?? 0);
    return n ? this.redondear(this.valorConfirmado() / n) : 0;
  });
  readonly porcentajeConfirmados = computed(() => {
    const r = this.resumen();
    return r?.pedidos_total ? (r.pedidos_confirmados / r.pedidos_total) * 100 : 0;
  });
  readonly totalProducciones = computed(() => this.estadosProduccion().reduce((s, x) => s + x.producciones, 0));
  readonly totalPastelesProduccion = computed(() => this.estadosProduccion().reduce((s, x) => s + x.pasteles, 0));
  readonly maxProduccion = computed(() => Math.max(1, ...this.estadosProduccion().map(x => Number(x.producciones))));
  readonly maxVenta = computed(() => Math.max(1, ...this.ventas().map(x => Number(x.importe))));
  readonly ventaMayor = computed(() => this.ventas().reduce<VentaPeriodo | null>((mayor, x) =>
    !mayor || Number(x.importe) > Number(mayor.importe) ? x : mayor, null));

  readonly estadoDistribucion = computed(() => {
    const r = this.resumen();
    const total = r?.pedidos_total ?? 0;
    const elementos = [
      { nombre: 'Confirmados', cantidad: r?.pedidos_confirmados ?? 0, color: '#679d86' },
      { nombre: 'Pendientes', cantidad: r?.pedidos_pendientes ?? 0, color: '#caa06f' },
      { nombre: 'Cancelados', cantidad: r?.pedidos_cancelados ?? 0, color: '#c17f86' }
    ];
    let acumulado = 0;
    return elementos.map(item => {
      const porcentaje = total ? item.cantidad * 100 / total : 0;
      const segmento = { ...item, porcentaje, inicio: acumulado };
      acumulado += porcentaje;
      return segmento;
    });
  });

  private redondear(numero: number): number {
    return Math.round((numero + Number.EPSILON) * 100) / 100;
  }

  porcentaje(valor: number, decimales = 1): string {
    return Number(valor || 0).toLocaleString('es-MX', {
      minimumFractionDigits: decimales, maximumFractionDigits: decimales
    }) + ' %';
  }

  numero(valor: number): string { return Number(valor || 0).toLocaleString('es-MX'); }

  mesLegible(periodo: string): string {
    const partes = /^(\d{4})-(\d{2})$/.exec(periodo);
    if (!partes) return periodo;
    const mes = Number(partes[2]);
    const nombres = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return mes >= 1 && mes <= 12 ? `${nombres[mes - 1]} ${partes[1]}` : periodo;
  }

  metodoLegible(metodo: string): string {
    return ({ tarjeta: 'Tarjeta', transferencia: 'Transferencia', efectivo: 'Efectivo' } as Record<string,string>)[metodo] ?? metodo;
  }

  produccionLegible(estado: string): string {
    return ({ pendiente: 'Pendientes', en_preparacion: 'En preparación', terminado: 'Terminadas' } as Record<string,string>)[estado] ?? estado;
  }

  constructor() {
    effect(() => {
      if (!this.sesionService.cargandoSesion() &&
          this.sesionService.usuarioActual()?.rol === 'administrador' &&
          !this.consultaInicial) {
        this.consultaInicial = true;
        this.cargarReporte();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }

  private fechaLocal(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  cargarReporte(): void {
    if (!this.esAdministrador() || this.cargando()) return;
    this.error.set('');
    if (!this.fechaInicio || !this.fechaFin || this.fechaInicio > this.fechaFin) {
      this.error.set('Selecciona un rango de fechas válido.');
      return;
    }
    this.cargando.set(true);
    let params = new HttpParams()
      .set('fecha_inicio', this.fechaInicio)
      .set('fecha_fin', this.fechaFin);

    this.http.get<ReporteApi>(this.url, {
      params,
      withCredentials: true
    }).subscribe({
      next: respuesta => {
        if (!respuesta?.resumen || !Array.isArray(respuesta.ventas_por_mes) ||
            !Array.isArray(respuesta.productos) || !Array.isArray(respuesta.promociones)) {
          this.error.set('La respuesta de Reportes no tiene el formato esperado.');
          this.reporte.set(null);
        } else if (!respuesta.dashboard ||
                   !respuesta.dashboard.cobros_resumen ||
                   !Array.isArray(respuesta.dashboard.cobros_por_mes) ||
                   !Array.isArray(respuesta.dashboard.cobros_por_metodo) ||
                   !Array.isArray(respuesta.dashboard.produccion_estados)) {
          this.error.set('El backend de Flask todavía no incluye los datos del dashboard. Instala el app.py del paquete.');
          this.reporte.set(null);
        } else {
          this.reporte.set(respuesta);
        }
        this.cargando.set(false);
      },
      error: (fallo: HttpErrorResponse) => {
        this.cargando.set(false);
        this.reporte.set(null);
        if (fallo.status === 401) {
          this.error.set('Inicia sesión nuevamente para consultar los reportes.');
        } else if (fallo.status === 403) {
          this.error.set('No tienes permisos de administrador.');
        } else if (fallo.status === 404) {
          this.error.set('Falta conectar el módulo de Reportes con Flask.');
        } else if (fallo.status === 0) {
          this.error.set('No se pudo conectar con Flask.');
        } else {
          this.error.set('No se pudieron cargar los reportes.');
        }
      }
    });
  }

  moneda(valor: number | null | undefined): string {
    return Number(valor ?? 0).toLocaleString('es-MX', {
      style: 'currency', currency: 'MXN'
    });
  }

  anchoBarra(valor: number, maximo: number): number {
    if (!Number.isFinite(valor) || valor <= 0) return 0;
    return Math.max(0, Math.min(100, (valor / Math.max(maximo, 1)) * 100));
  }
}
