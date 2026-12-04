import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

export interface DetallePedido {
  id_producto: number;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

export interface OpinionPedido {
  id_opinion: number;
  calificacion: number;
  comentario: string | null;
  fecha_opinion: string | null;
  estado: 'visible' | 'oculta';
}

export interface PagoPedido {
  id_pago: number;
  fecha_pago: string | null;
  monto: number;
  metodo: string;
  tipo: string;
  estado: 'pendiente' | 'confirmado' | 'rechazado';
  referencia: string | null;
}

export interface PedidoCliente {
  id_pedido: number;
  fecha_pedido: string;
  fecha_entrega: string;
  fecha_entrega_estimada?: string | null;
  estado_abastecimiento?: 'no_evaluado' | 'disponible' | 'pendiente_abastecimiento';
  dias_adicionales?: number;
  estado: string;
  total: number;
  nombre_cliente: string;
  correo_cliente: string;
  telefono_cliente: string | null;
  id_promocion: number | null;
  nombre_promocion: string | null;
  tipo_descuento: 'porcentaje' | 'cantidad' | null;
  valor_descuento: number | null;
  subtotal_original: number;
  descuento_aplicado: number;
  observaciones: string | null;
  productos: DetallePedido[];
  pagos: PagoPedido[];
  total_pagado: number;
  saldo_pendiente: number;
  anticipo_requerido: number;
  estado_pago: 'sin_pagos' | 'parcial' | 'liquidado';
  // La posibilidad de calificar se valida siempre en Flask.
  puede_opinar?: boolean;
  opinion?: OpinionPedido | null;
}

@Component({
  selector: 'app-mis-pedidos',
  imports: [RouterLink, FormsModule],
  templateUrl: './mis-pedidos.html',
  styleUrl: './mis-pedidos.css'
})
export class MisPedidosComponent {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5000/api/pedidos';

  pedidos = signal<PedidoCliente[]>([]);
  cargando = signal(true);
  error = signal('');
  mensaje = signal('');
  errorOpinion = signal('');
  guardandoOpinion = signal(false);
  pedidoCalificando = signal<number | null>(null);

  // Datos de tarjeta ficticia solo en memoria de esta pantalla.
  pedidoLiquidando = signal<number | null>(null);
  procesandoLiquidacion = signal(false);
  errorLiquidacion = signal('');
  titularPrueba = '';
  numeroPrueba = '';
  vencimientoPrueba = '';
  cvvPrueba = '';


  calificacion = 0;
  comentario = '';

  constructor() {
    this.cargarPedidos();
  }

  cargarPedidos(): void {
    this.cargando.set(true);
    this.error.set('');
    this.http.get<PedidoCliente[]>(
      `${this.apiUrl}/mis-pedidos`,
      { withCredentials: true }
    ).subscribe({
      next: respuesta => {
        this.pedidos.set(respuesta);
        this.cargando.set(false);
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(
          respuestaError.status === 401
            ? 'Debes iniciar sesión para consultar tus pedidos.'
            : 'No se pudieron cargar tus pedidos. Inténtalo nuevamente.'
        );
      }
    });
  }

  puedeLiquidar(pedido: PedidoCliente): boolean {
    return pedido.estado === 'confirmado' &&
      Number(pedido.saldo_pendiente) > 0 &&
      !pedido.pagos.some(pago => pago.estado === 'pendiente');
  }

  abrirLiquidacion(pedido: PedidoCliente): void {
    if (!this.puedeLiquidar(pedido) || this.procesandoLiquidacion()) return;
    this.pedidoLiquidando.set(pedido.id_pedido);
    this.errorLiquidacion.set('');
    this.mensaje.set('');
    this.limpiarTarjetaPrueba();
  }

  cerrarLiquidacion(): void {
    if (this.procesandoLiquidacion()) return;
    this.pedidoLiquidando.set(null);
    this.errorLiquidacion.set('');
    this.limpiarTarjetaPrueba();
  }

  private limpiarTarjetaPrueba(): void {
    this.titularPrueba = '';
    this.numeroPrueba = '';
    this.vencimientoPrueba = '';
    this.cvvPrueba = '';
  }

  // Rechazamos números que pasan Luhn: podrían pertenecer a tarjetas bancarias.
  // La validación es solo de demostración, no autentica ni procesa una tarjeta.
  private numeroFicticioSeguro(valor: string): boolean {
    const numero = valor.replace(/[\s-]/g, '');
    if (!/^\d{16}$/.test(numero) || /^(\d)\1{15}$/.test(numero)) return false;
    let suma = 0;
    for (let i = numero.length - 1; i >= 0; i--) {
      let digito = Number(numero[i]);
      if ((numero.length - i) % 2 === 0) {
        digito *= 2;
        if (digito > 9) digito -= 9;
      }
      suma += digito;
    }
    return suma % 10 !== 0;
  }

  private validarTarjetaPrueba(): string | null {
    if (!this.titularPrueba.trim() || this.titularPrueba.trim().length < 3) {
      return 'Ingresa un nombre de prueba para el titular.';
    }
    if (!this.numeroFicticioSeguro(this.numeroPrueba)) {
      return 'Escribe 16 dígitos ficticios que no correspondan a una tarjeta bancaria válida. Ejemplo: 1234 5678 9012 3456.';
    }
    const coincidencia = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(this.vencimientoPrueba.trim());
    if (!coincidencia) return 'Escribe el vencimiento en formato MM/AA (por ejemplo, 12/30).';
    const mes = Number(coincidencia[1]);
    const anio = 2000 + Number(coincidencia[2]);
    const hoy = new Date();
    if (anio < hoy.getFullYear() || (anio === hoy.getFullYear() && mes < hoy.getMonth() + 1)) {
      return 'El vencimiento de la tarjeta ficticia debe ser posterior al mes actual.';
    }
    if (!/^\d{3}$/.test(this.cvvPrueba.trim())) {
      return 'Escribe tres dígitos ficticios para el código.';
    }
    return null;
  }

  liquidarSaldo(pedido: PedidoCliente): void {
    if (this.procesandoLiquidacion() || this.pedidoLiquidando() !== pedido.id_pedido ||
        !this.puedeLiquidar(pedido)) return;

    this.errorLiquidacion.set('');
    const problema = this.validarTarjetaPrueba();
    if (problema) {
      this.errorLiquidacion.set(problema);
      return;
    }

    // Nunca enviar datos de la tarjeta, ni el importe, al backend.
    // Flask calcula y bloquea el saldo real en la base de datos.
    this.procesandoLiquidacion.set(true);
    this.http.post<{ id_pago: number; monto_pagado: number }>(
      `${this.apiUrl}/${pedido.id_pedido}/pagar-saldo`,
      { metodo_pago: 'tarjeta_simulada' },
      { withCredentials: true }
    ).subscribe({
      next: respuesta => {
        this.procesandoLiquidacion.set(false);
        this.pedidoLiquidando.set(null);
        this.limpiarTarjetaPrueba();
        this.mensaje.set(
          `Pedido #${pedido.id_pedido} liquidado correctamente. Pago simulado de ${this.formatoMoneda(respuesta.monto_pagado)} registrado.`
        );
        this.cargarPedidos();
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.procesandoLiquidacion.set(false);
        const texto = respuestaError.error?.error || respuestaError.error?.mensaje;
        this.errorLiquidacion.set(typeof texto === 'string' ? texto :
          'No se pudo liquidar el saldo. Inténtalo nuevamente.');
        // En caso de conflicto refrescar los saldos antes de volver a pagar.
        if (respuestaError.status === 409) this.cargarPedidos();
      }
    });
  }

  abrirOpinion(pedido: PedidoCliente): void {
    if (!pedido.puede_opinar || pedido.opinion || this.guardandoOpinion()) {
      return;
    }
    this.pedidoCalificando.set(pedido.id_pedido);
    this.calificacion = 0;
    this.comentario = '';
    this.errorOpinion.set('');
    this.mensaje.set('');
  }

  cancelarOpinion(): void {
    if (this.guardandoOpinion()) return;
    this.pedidoCalificando.set(null);
    this.errorOpinion.set('');
    this.calificacion = 0;
    this.comentario = '';
  }

  seleccionarCalificacion(valor: number): void {
    this.calificacion = valor;
  }

  guardarOpinion(pedido: PedidoCliente): void {
    if (this.guardandoOpinion() || this.pedidoCalificando() !== pedido.id_pedido ||
        !pedido.puede_opinar || pedido.opinion) return;

    const comentario = this.comentario.trim();
    if (!Number.isInteger(this.calificacion) || this.calificacion < 1 || this.calificacion > 5) {
      this.errorOpinion.set('Selecciona una calificación de 1 a 5 estrellas.');
      return;
    }
    if (!comentario || comentario.length > 1000) {
      this.errorOpinion.set('Escribe un comentario de entre 1 y 1000 caracteres.');
      return;
    }

    this.guardandoOpinion.set(true);
    this.errorOpinion.set('');
    this.mensaje.set('');

    this.http.post(
      `${this.apiUrl}/${pedido.id_pedido}/opinion`,
      { calificacion: this.calificacion, comentario },
      { withCredentials: true }
    ).subscribe({
      next: () => {
        this.guardandoOpinion.set(false);
        this.pedidoCalificando.set(null);
        this.calificacion = 0;
        this.comentario = '';
        this.mensaje.set(`Tu opinión del pedido #${pedido.id_pedido} se registró correctamente.`);
        this.cargarPedidos();
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.guardandoOpinion.set(false);
        const texto = respuestaError.error?.error || respuestaError.error?.mensaje;
        this.errorOpinion.set(typeof texto === 'string' ? texto :
          'No se pudo registrar tu opinión. Inténtalo nuevamente.');
      }
    });
  }

  formatoMoneda(valor: number): string {
    return Number(valor ?? 0).toLocaleString('es-MX', {
      style: 'currency', currency: 'MXN'
    });
  }

  textoDescuento(pedido: PedidoCliente): string {
    if (pedido.tipo_descuento === 'porcentaje') {
      return `${Number(pedido.valor_descuento ?? 0)} % de descuento`;
    }
    if (pedido.tipo_descuento === 'cantidad') {
      return `${this.formatoMoneda(Number(pedido.valor_descuento ?? 0))} de descuento fijo`;
    }
    return 'Descuento aplicado';
  }

  tipoPago(tipo: string): string {
    switch (tipo) {
      case 'anticipo': return 'Anticipo';
      case 'abono': return 'Abono';
      case 'liquidacion': return 'Liquidación';
      default: return tipo;
    }
  }

  estadoPago(estado: string): string {
    switch (estado) {
      case 'confirmado': return 'Confirmado';
      case 'pendiente': return 'Pendiente';
      case 'rechazado': return 'Rechazado';
      default: return estado;
    }
  }

  metodoPago(metodo: string): string {
    switch (metodo) {
      case 'transferencia': return 'Transferencia';
      case 'efectivo': return 'Efectivo';
      case 'tarjeta': return 'Tarjeta';
      default: return metodo;
    }
  }

  porcentajePagado(pedido: PedidoCliente): number {
    if (pedido.total <= 0) return 100;
    return Math.max(0, Math.min(100, Math.round(
      pedido.total_pagado / pedido.total * 100
    )));
  }

  estrellas(calificacion: number): string {
    const valor = Math.max(0, Math.min(5, Number(calificacion) || 0));
    return '★'.repeat(valor) + '☆'.repeat(5 - valor);
  }
}
