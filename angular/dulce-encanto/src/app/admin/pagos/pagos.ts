import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SesionService } from '../../services/sesion.service';

type MetodoPago = 'efectivo' | 'transferencia' | 'tarjeta';
type TipoPago = 'anticipo' | 'abono' | 'liquidacion';
type EstadoPago = 'pendiente' | 'confirmado' | 'rechazado';

interface Pago {
  id_pago: number;
  id_pedido: number;
  fecha_pago: string | null;
  monto: number;
  metodo: MetodoPago;
  tipo: TipoPago;
  estado: EstadoPago;
  referencia: string | null;
}

interface PedidoPagos {
  id_pedido: number;
  id_usuario: number;
  nombre_cliente: string;
  correo_cliente: string;
  fecha_pedido: string;
  fecha_entrega: string;
  estado: string;
  total: number;
  pagos: Pago[];
}

interface RespuestaPagos {
  pedidos: PedidoPagos[];
}

@Component({
  selector: 'app-pagos',
  imports: [RouterLink, FormsModule],
  templateUrl: './pagos.html',
  styleUrl: './pagos.css'
})
export class PagosComponent {
  readonly sesionService = inject(SesionService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5000/api/admin/pagos';

  readonly pedidos = signal<PedidoPagos[]>([]);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly busqueda = signal('');
  readonly filtroSaldo = signal<'todos' | 'pendiente' | 'liquidado'>('todos');
  readonly paginaActual = signal(1);
  readonly porPagina = 5;

  private consultaInicial = false;

  readonly pedidosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLocaleLowerCase('es-MX');
    return this.pedidos().filter(pedido => {
      const coincideBusqueda = !texto ||
        String(pedido.id_pedido).includes(texto) ||
        pedido.nombre_cliente.toLocaleLowerCase('es-MX').includes(texto) ||
        pedido.correo_cliente.toLocaleLowerCase('es-MX').includes(texto);
      const saldo = this.saldoPendiente(pedido);
      const coincideSaldo = this.filtroSaldo() === 'todos' ||
        (this.filtroSaldo() === 'pendiente' ? saldo > 0 : saldo === 0);
      return coincideBusqueda && coincideSaldo;
    });
  });

  readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.pedidosFiltrados().length / this.porPagina))
  );

  readonly pedidosPagina = computed(() => {
    const inicio = (this.paginaActual() - 1) * this.porPagina;
    return this.pedidosFiltrados().slice(inicio, inicio + this.porPagina);
  });

  readonly pedidosPendientesPago = computed(() =>
    this.pedidos().filter(p => this.saldoPendiente(p) > 0).length
  );

  readonly pedidosLiquidados = computed(() =>
    this.pedidos().filter(p => this.saldoPendiente(p) === 0).length
  );

  readonly totalConfirmado = computed(() =>
    this.redondear(this.pedidos().reduce((suma, pedido) =>
      suma + this.pagadoConfirmado(pedido), 0))
  );

  readonly saldoGlobal = computed(() =>
    this.redondear(this.pedidos().reduce((suma, pedido) =>
      suma + this.saldoPendiente(pedido), 0))
  );

  constructor() {
    effect(() => {
      const cargandoSesion = this.sesionService.cargandoSesion();
      const usuario = this.sesionService.usuarioActual();
      if (!cargandoSesion && usuario?.rol === 'administrador' && !this.consultaInicial) {
        this.consultaInicial = true;
        this.cargarPagos();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }

  private redondear(valor: number): number {
    return Math.round((valor + Number.EPSILON) * 100) / 100;
  }

  formatoMoneda(valor: number): string {
    return Number(valor || 0).toLocaleString('es-MX', {
      style: 'currency', currency: 'MXN'
    });
  }

  pagadoConfirmado(pedido: PedidoPagos): number {
    return this.redondear(pedido.pagos
      .filter(pago => pago.estado === 'confirmado')
      .reduce((suma, pago) => suma + Number(pago.monto), 0));
  }

  pagosEnRevision(pedido: PedidoPagos): number {
    return this.redondear(pedido.pagos
      .filter(pago => pago.estado === 'pendiente')
      .reduce((suma, pago) => suma + Number(pago.monto), 0));
  }

  saldoPendiente(pedido: PedidoPagos): number {
    return Math.max(0, this.redondear(Number(pedido.total) - this.pagadoConfirmado(pedido)));
  }

  anticipoRequerido(pedido: PedidoPagos): number {
    return this.redondear(Number(pedido.total) * 0.3);
  }

  porcentajePagado(pedido: PedidoPagos): number {
    if (Number(pedido.total) <= 0) return 100;
    return Math.max(0, Math.min(100,
      Math.round((this.pagadoConfirmado(pedido) / Number(pedido.total)) * 100)
    ));
  }

  textoMetodo(metodo: MetodoPago): string {
    return { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' }[metodo];
  }

  textoTipo(tipo: TipoPago): string {
    return { anticipo: 'Anticipo', abono: 'Abono', liquidacion: 'Liquidación' }[tipo];
  }

  textoEstado(estado: EstadoPago): string {
    return { pendiente: 'Pendiente', confirmado: 'Confirmado', rechazado: 'Rechazado' }[estado];
  }

  cargarPagos(): void {
    if (!this.esAdministrador() || this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');

    this.http.get<RespuestaPagos>(this.apiUrl, { withCredentials: true }).subscribe({
      next: respuesta => {
        const pedidos = respuesta?.pedidos;
        if (!Array.isArray(pedidos)) {
          this.error.set('Flask devolvió un formato de pagos inesperado.');
          this.cargando.set(false);
          return;
        }
        this.pedidos.set(pedidos.map(pedido => ({
          ...pedido,
          total: Number(pedido.total),
          pagos: (pedido.pagos ?? []).map(pago => ({ ...pago, monto: Number(pago.monto) }))
        })));
        this.paginaActual.set(1);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(this.mensajeError(err, 'No se pudo cargar Gestión de Pagos.'));
      }
    });
  }

  actualizarBusqueda(valor: string): void {
    this.busqueda.set(valor);
    this.paginaActual.set(1);
  }

  actualizarFiltro(valor: 'todos' | 'pendiente' | 'liquidado'): void {
    this.filtroSaldo.set(valor);
    this.paginaActual.set(1);
  }

  paginaAnterior(): void {
    this.paginaActual.update(actual => Math.max(1, actual - 1));
  }

  paginaSiguiente(): void {
    this.paginaActual.update(actual => Math.min(this.totalPaginas(), actual + 1));
  }

  private mensajeError(err: HttpErrorResponse, predeterminado: string): string {
    if (err.status === 0) return 'No se pudo conectar con Flask.';
    if (err.status === 401) return 'Tu sesión terminó. Inicia sesión nuevamente.';
    if (err.status === 403) return 'No tienes permisos de administrador.';
    const texto = err.error?.error ?? err.error?.mensaje;
    return typeof texto === 'string' ? texto : predeterminado;
  }
}
