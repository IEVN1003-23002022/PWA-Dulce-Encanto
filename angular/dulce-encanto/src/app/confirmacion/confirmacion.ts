import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';

export interface PedidoConfirmado {
  id_pedido: number;
  total: number;
  estado: string;
  estado_abastecimiento?: 'no_evaluado' | 'disponible' | 'pendiente_abastecimiento';
  dias_adicionales?: number;
  fecha_entrega?: string;
  fecha_entrega_estimada?: string | null;
  subtotal_original?: number;
  descuento_aplicado?: number;
  nombre_promocion?: string | null;
}

interface DatosCliente {
  nombre: string;
  correo: string;
  telefono: string | null;
}

interface RespuestaSesion {
  usuario: {
    id_usuario: number;
    nombre: string;
    correo: string;
    telefono?: string | null;
    rol: string;
  };
}

@Component({
  selector: 'app-confirmacion',
  imports: [RouterLink],
  templateUrl: './confirmacion.html',
  styleUrl: './confirmacion.css'
})
export class ConfirmacionComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly urlSesion = 'http://localhost:5000/api/usuarios/sesion';
  private readonly urlPedidos = 'http://localhost:5000/api/pedidos/mis-pedidos';

  pedido = signal<PedidoConfirmado | null>(null);
  cargandoPedido = signal(false);
  errorPedido = signal('');
  cliente = signal<DatosCliente | null>(null);
  cargandoCliente = signal(false);
  errorCliente = signal('');

  constructor() {
    const navegacion = this.router.getCurrentNavigation();
    const datos = navegacion?.extras.state?.['pedido'] ??
      (typeof history !== 'undefined' ? history.state?.pedido : null);

    if (datos && Number.isInteger(Number(datos.id_pedido)) && Number(datos.id_pedido) > 0) {
      this.pedido.set(datos as PedidoConfirmado);
    }
  }

  ngOnInit(): void {
    if (this.pedido()) {
      this.cargarDatosCliente();
      this.cargarDetallesPedido();
    }
  }

  cargarDatosCliente(): void {
    this.cargandoCliente.set(true);
    this.errorCliente.set('');

    this.http.get<RespuestaSesion>(this.urlSesion, { withCredentials: true })
      .subscribe({
        next: respuesta => {
          this.cliente.set({
            nombre: respuesta.usuario.nombre,
            correo: respuesta.usuario.correo,
            telefono: respuesta.usuario.telefono || null
          });
          this.cargandoCliente.set(false);
        },
        error: () => {
          this.cargandoCliente.set(false);
          this.errorCliente.set('No se pudieron consultar los datos del cliente.');
        }
      });
  }

  // Se consulta el pedido guardado porque la navegación antigua solo envía
  // id_pedido, total y estado; las fechas están almacenadas en MySQL.
  cargarDetallesPedido(): void {
    const idPedido = this.pedido()?.id_pedido;
    if (!idPedido) return;

    this.cargandoPedido.set(true);
    this.errorPedido.set('');
    this.http.get<PedidoConfirmado[]>(this.urlPedidos, { withCredentials: true })
      .subscribe({
        next: pedidos => {
          const encontrado = pedidos.find(p => p.id_pedido === idPedido);
          if (encontrado) {
            this.pedido.set(encontrado);
          } else {
            this.errorPedido.set('No fue posible verificar el pedido en tu historial.');
          }
          this.cargandoPedido.set(false);
        },
        error: () => {
          this.cargandoPedido.set(false);
          this.errorPedido.set('No fue posible actualizar las fechas y la disponibilidad. Consulta Mis pedidos para ver los detalles.');
        }
      });
  }

  formatoMoneda(valor: number): string {
    return Number(valor ?? 0).toLocaleString('es-MX', {
      style: 'currency', currency: 'MXN'
    });
  }

  formatoFecha(fecha?: string | null): string {
    if (!fecha) return 'No disponible';
    // Las fechas de MySQL no incluyen zona horaria; se muestran tal cual
    // para no desplazar accidentalmente la fecha de recolección.
    const partes = fecha.replace('T', ' ').split(' ');
    const [anio, mes, dia] = partes[0].split('-');
    if (!anio || !mes || !dia) return fecha;
    return `${dia}/${mes}/${anio}${partes[1] ? ' a las ' + partes[1].slice(0, 5) : ''}`;
  }
}
