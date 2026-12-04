import { Component, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';

import { SesionService } from '../../services/sesion.service';

interface ProductoPedidoAdmin {
  id_producto: number;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

interface PedidoAdmin {
  id_pedido: number;
  id_usuario: number;
  nombre_cliente: string;
  correo_cliente: string;
  fecha_pedido: string;
  fecha_entrega: string;
  estado: string;
  total: number;
  observaciones: string | null;
  estado_abastecimiento: 'no_evaluado' | 'disponible' | 'pendiente_abastecimiento';
  dias_adicionales: number;
  fecha_entrega_estimada: string | null;
  productos: ProductoPedidoAdmin[];
  id_promocion: number | null;
  nombre_promocion: string | null;
  tipo_descuento: 'porcentaje' | 'cantidad' | null;
  valor_descuento: number | null;
  subtotal_original: number;
  descuento_aplicado: number;
}

interface RespuestaEstado {
  mensaje: string;
  id_pedido: number;
  estado: string;
}

@Component({
  selector: 'app-gestion-pedidos',
  imports: [RouterLink],
  templateUrl: './gestion-pedidos.html',
  styleUrl: './gestion-pedidos.css'
})
export class GestionPedidosComponent {
  readonly sesionService = inject(SesionService);
  private http = inject(HttpClient);

  private readonly apiUrl = 'http://localhost:5000/api/admin/pedidos';

  pedidos = signal<PedidoAdmin[]>([]);
  cargando = signal(false);
  error = signal('');
  mensaje = signal('');
  procesandoId = signal<number | null>(null);

  private sesionRevisada = false;

  constructor() {
    effect(() => {
      const cargandoSesion = this.sesionService.cargandoSesion();
      const usuario = this.sesionService.usuarioActual();

      if (!cargandoSesion && usuario?.rol === 'administrador') {
        if (!this.sesionRevisada) {
          this.sesionRevisada = true;
          this.cargarPedidos();
        }
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }

  cargarPedidos(): void {
    if (!this.esAdministrador() || this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<PedidoAdmin[]>(this.apiUrl, { withCredentials: true }).subscribe({
      next: (respuesta) => {
        this.pedidos.set(respuesta);
        this.cargando.set(false);
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);
        if (respuestaError.status === 401) {
          this.error.set('Inicia sesión para continuar.');
        } else if (respuestaError.status === 403) {
          this.error.set('No tienes permisos para consultar estos pedidos.');
        } else {
          this.error.set('No se pudieron cargar los pedidos. Revisa la conexión con Flask.');
        }
      }
    });
  }

  cancelarPedidoAnterior(pedido: PedidoAdmin): void {
    if (!this.esAdministrador() ||
        pedido.estado !== 'pendiente' ||
        this.procesandoId() !== null) {
      return;
    }

    // Los pedidos nuevos se confirman en Flask. Esta opción solo conserva
    // la cancelación de pedidos antiguos que sigan pendientes.
    const aceptado = window.confirm(
      `¿Cancelar el pedido anterior #${pedido.id_pedido}?`
    );

    if (!aceptado) {
      return;
    }

    this.error.set('');
    this.mensaje.set('');
    this.procesandoId.set(pedido.id_pedido);

    this.http.patch<RespuestaEstado>(
      `${this.apiUrl}/${pedido.id_pedido}/estado`,
      { estado: 'cancelado' },
      { withCredentials: true }
    ).subscribe({
      next: (respuesta) => {
        this.pedidos.update(lista =>
          lista.map(item =>
            item.id_pedido === respuesta.id_pedido
              ? { ...item, estado: respuesta.estado }
              : item
          )
        );
        this.procesandoId.set(null);
        this.mensaje.set(
          `El pedido #${respuesta.id_pedido} ahora está ${respuesta.estado}.`
        );
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.procesandoId.set(null);
        const mensajeServidor = respuestaError.error?.error;
        this.error.set(
          typeof mensajeServidor === 'string'
            ? mensajeServidor
            : 'No se pudo actualizar el pedido.'
        );
        if (respuestaError.status === 409) {
          this.cargarPedidos();
        }
      }
    });
  }

  cantidadConfirmados(): number {
    return this.pedidos().filter(pedido => pedido.estado === 'confirmado').length;
  }

  cantidadConFaltantes(): number {
    return this.pedidos().filter(
      pedido => pedido.estado_abastecimiento === 'pendiente_abastecimiento'
    ).length;
  }

  esPedidoAnterior(pedido: PedidoAdmin): boolean {
    return pedido.estado_abastecimiento === 'no_evaluado';
  }

  obtenerEstado(estado: string): string {
    switch (estado) {
      case 'pendiente': return 'Pendiente';
      case 'confirmado': return 'Confirmado';
      case 'en_preparacion': return 'En preparación';
      case 'listo': return 'Listo';
      case 'entregado': return 'Entregado';
      case 'cancelado': return 'Cancelado';
      default: return estado;
    }
  }

  descripcionDescuento(pedido: PedidoAdmin): string {
    if (pedido.tipo_descuento === 'porcentaje' && pedido.valor_descuento !== null) {
      return `${Number(pedido.valor_descuento).toLocaleString('es-MX')} % de descuento`;
    }
    if (pedido.tipo_descuento === 'cantidad' && pedido.valor_descuento !== null) {
      return `${this.formatoMoneda(pedido.valor_descuento)} de descuento fijo`;
    }
    return 'Descuento aplicado al realizar el pedido';
  }

  formatoMoneda(valor: number): string {
    return Number(valor).toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN'
    });
  }
}
