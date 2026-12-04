import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';

import { CarritoService } from '../services/carrito.service';
import { SesionService } from '../services/sesion.service';

interface ProductoDisponible {
  id_producto: number;
  stock_listo: number;
  entrega_inmediata_disponible: boolean;
}

type ModalidadEntrega = 'inmediata' | 'bajo_pedido';

interface Promocion {
  id_promocion: number;
  nombre: string;
  descripcion: string | null;
  tipo_descuento: 'porcentaje' | 'cantidad';
  valor_descuento: number;
  fecha_inicio: string;
  fecha_fin: string;
  estado: 'activa' | 'inactiva';
}

interface RespuestaPedido {
  id_pedido: number;
  total: number;
  estado: string;
  estado_abastecimiento?: string;
  dias_adicionales?: number;
  fecha_entrega?: string;
  fecha_entrega_estimada?: string | null;
  monto_pagado?: number;
  saldo_pendiente?: number;
}

@Component({
  selector: 'app-pedido',
  imports: [FormsModule, RouterLink],
  templateUrl: './pedido.html',
  styleUrl: './pedido.css'
})
export class PedidoComponent implements OnInit {
  readonly carritoService = inject(CarritoService);
  private readonly sesionService = inject(SesionService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);

  private readonly llaveSeleccion = 'dulce_encanto_promocion_seleccionada';
  private readonly urlPromociones = 'http://localhost:5000/api/promociones/vigentes';
  private readonly urlPedidos = 'http://localhost:5000/api/pedidos';
  private readonly urlProductos = 'http://localhost:5000/api/productos';
  readonly stockActual = signal<ProductoDisponible[]>([]);
  readonly cargandoStock = signal(true);
  readonly errorStock = signal('');
  modalidadEntrega: ModalidadEntrega = 'bajo_pedido';

  // La disponibilidad se verifica de nuevo en Flask al pagar; el dato de Angular es informativo.
  readonly carritoElegibleInmediato = computed(() => {
    const items = this.carritoService.carrito();
    const productos = this.stockActual();
    return !this.cargandoStock() && !this.errorStock() && items.length > 0 && items.every(item => {
      const producto = productos.find(p => p.id_producto === item.producto.id_producto);
      return !!producto && producto.entrega_inmediata_disponible &&
        Number(producto.stock_listo) >= item.cantidad;
    });
  });

  stockDeProducto(idProducto: number): number {
    return Number(this.stockActual().find(p => p.id_producto === idProducto)?.stock_listo ?? 0);
  }

  cambiarModalidad(valor: string): void {
    if (valor !== 'inmediata' && valor !== 'bajo_pedido') return;
    if (valor === 'inmediata' && !this.carritoElegibleInmediato()) return;
    this.modalidadEntrega = valor;
    this.fechaMinima = this.calcularFechaMinima();
    this.fechaRecoleccion = '';
    this.horaRecoleccion = '';
    if (valor === 'inmediata') this.porcentajePago = 100;
    this.mensaje.set('');
  }

  private consultarStock(): void {
    this.cargandoStock.set(true);
    this.errorStock.set('');
    this.http.get<ProductoDisponible[]>(this.urlProductos).subscribe({
      next: productos => {
        this.stockActual.set(Array.isArray(productos) ? productos : []);
        this.cargandoStock.set(false);
        if (this.carritoElegibleInmediato()) {
          this.modalidadEntrega = 'inmediata';
          this.porcentajePago = 100;
        }
        this.fechaMinima = this.calcularFechaMinima();
      },
      error: () => {
        this.cargandoStock.set(false);
        this.errorStock.set('No fue posible verificar los pasteles listos. Puedes continuar bajo pedido.');
        this.modalidadEntrega = 'bajo_pedido';
      }
    });
  }


  // La versión actual de Flask registra pedido y pago simulado en una misma transacción.
  readonly pagoIntegradoDisponible = true;

  // Horario de la pastelería: 08:00 a 22:00, cada 30 minutos.
  readonly horariosRecoleccion: string[] = Array.from({ length: 29 }, (_, indice) => {
    const minutos = 8 * 60 + indice * 30;
    return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
  });

  // En entrega inmediata, no ofrecer horarios que ya hayan pasado hoy.
  horarioDisponible(hora: string): boolean {
    if (this.modalidadEntrega !== 'inmediata' || !this.fechaRecoleccion) return true;
    if (this.fechaRecoleccion !== this.formatoFechaLocal(new Date())) return true;
    const fechaHora = new Date(`${this.fechaRecoleccion}T${hora}:00`);
    return fechaHora.getTime() > Date.now();
  }

  // Selector compacto: el valor interno sigue siendo HH:mm (24 h) para Flask.
  readonly horasSugeridas = ['09:00', '12:00', '15:00', '18:00', '21:00'];

  mostrarHora12(hora: string): string {
    if (!hora) return 'Elige una hora';
    const [h, m] = hora.split(':').map(Number);
    const hora12 = h % 12 || 12;
    return `${hora12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
  }

  indiceHorarioSeleccionado(): number {
    const indice = this.horariosRecoleccion.indexOf(this.horaRecoleccion);
    return indice >= 0 ? indice : 0;
  }

  indiceMinimoHorario(): number {
    if (!this.fechaRecoleccion) return 0;
    const indice = this.horariosRecoleccion.findIndex(h => this.horarioDisponible(h));
    return indice === -1 ? this.horariosRecoleccion.length : indice;
  }

  seleccionarIndiceHorario(valor: number | string): void {
    if (this.enviando() || !this.fechaRecoleccion) return;
    const indice = Number(valor);
    if (!Number.isInteger(indice) || indice < this.indiceMinimoHorario() ||
        indice >= this.horariosRecoleccion.length) return;
    this.horaRecoleccion = this.horariosRecoleccion[indice];
  }

  moverHorario(pasos: number): void {
    const seleccionado = this.horariosRecoleccion.indexOf(this.horaRecoleccion);
    const nuevo = seleccionado === -1
      ? this.indiceMinimoHorario()
      : seleccionado + pasos;
    this.seleccionarIndiceHorario(nuevo);
  }

  actualizarFechaRecoleccion(fecha: string): void {
    this.fechaRecoleccion = fecha;
    if (!this.horarioDisponible(this.horaRecoleccion)) this.horaRecoleccion = '';
  }

  fechaRecoleccion = '';
  horaRecoleccion = '';
  fechaMinima = this.calcularFechaMinima();

  mensaje = signal('');
  error = signal(false);
  enviando = signal(false);
  pedidoRegistrado = signal(false);

  cargandoPromociones = signal(false);
  errorPromociones = signal('');
  promociones = signal<Promocion[]>([]);
  idPromocionSeleccionada = signal<number | null>(null);

  porcentajePago = 30;
  numeroTarjeta = '';
  titularTarjeta = '';
  vencimiento = '';
  cvv = '';

  readonly subtotal = computed(() => Number(this.carritoService.total()));

  readonly promocionSeleccionada = computed(() => {
    const id = this.idPromocionSeleccionada();
    const hoy = this.fechaLocal();
    return this.promociones().find(p =>
      p.id_promocion === id &&
      p.estado === 'activa' &&
      p.fecha_inicio.slice(0, 10) <= hoy &&
      p.fecha_fin.slice(0, 10) >= hoy &&
      Number(p.valor_descuento) > 0 &&
      (p.tipo_descuento === 'cantidad' ||
        (p.tipo_descuento === 'porcentaje' && Number(p.valor_descuento) <= 100))
    ) ?? null;
  });

  readonly descuento = computed(() => {
    const promocion = this.promocionSeleccionada();
    const subtotal = this.subtotal();
    if (!promocion || subtotal <= 0) return 0;
    const valor = Number(promocion.valor_descuento);
    const importe = promocion.tipo_descuento === 'porcentaje'
      ? subtotal * valor / 100
      : valor;
    return Math.round(Math.max(0, Math.min(subtotal, importe)) * 100) / 100;
  });

  readonly totalEstimado = computed(() =>
    Math.round((this.subtotal() - this.descuento()) * 100) / 100
  );

  // Estos importes son estimaciones visuales; Flask debe recalcular el total definitivo.
  montoPago(): number {
    const porcentaje = Number(this.porcentajePago);
    if (!Number.isFinite(porcentaje) || porcentaje < 30 || porcentaje > 100) return 0;
    return Math.round(this.totalEstimado() * porcentaje) / 100;
  }

  saldoEstimado(): number {
    return Math.round((this.totalEstimado() - this.montoPago()) * 100) / 100;
  }

  ngOnInit(): void {
    if (typeof sessionStorage !== 'undefined') {
      const guardado = sessionStorage.getItem(this.llaveSeleccion);
      const id = guardado === null ? null : Number(guardado);
      if (id !== null && Number.isSafeInteger(id) && id > 0) {
        this.idPromocionSeleccionada.set(id);
      }
    }
    this.consultarPromocion();
    this.consultarStock();
  }

  private consultarPromocion(): void {
    if (this.idPromocionSeleccionada() === null) return;
    this.cargandoPromociones.set(true);
    this.errorPromociones.set('');
    this.http.get<Promocion[]>(this.urlPromociones, {
      withCredentials: true
    }).subscribe({
      next: respuesta => {
        this.promociones.set(Array.isArray(respuesta) ? respuesta : []);
        this.cargandoPromociones.set(false);
        if (!this.promocionSeleccionada()) {
          this.errorPromociones.set(
            'La promoción ya no está disponible. Regresa al carrito para elegir otra.'
          );
        }
      },
      error: () => {
        this.cargandoPromociones.set(false);
        this.errorPromociones.set(
          'No pudimos verificar la promoción. Regresa al carrito e inténtalo nuevamente.'
        );
      }
    });
  }

  private fechaLocal(): string {
    const fecha = new Date();
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  private formatoFechaLocal(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  fechaMaximaInmediata(): string {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + 1);
    return this.formatoFechaLocal(fecha);
  }

  calcularFechaMinima(): string {
    const hoy = new Date();
    const dias = this.modalidadEntrega === 'inmediata' ? 0 : 7;
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias);
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  formatoMoneda(valor: number): string {
    return Number(valor || 0).toLocaleString('es-MX', {
      style: 'currency', currency: 'MXN'
    });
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

  // Solo se aceptan números ficticios para esta demostración académica.
  private tarjetaPruebaValida(): boolean {
    const numero = this.numeroTarjeta.replace(/\s|-/g, '');
    const vencimiento = this.vencimiento.trim();
    const titular = this.titularTarjeta.trim();
    const codigo = this.cvv.trim();
    if (!this.numeroFicticioSeguro(numero)) return false;
    if (titular.length < 3 || titular.length > 100) return false;
    if (!/^\d{2}\/\d{2}$/.test(vencimiento)) return false;
    const [mes, anio] = vencimiento.split('/').map(Number);
    if (mes < 1 || mes > 12) return false;
    const hoy = new Date();
    const anioActual = hoy.getFullYear() % 100;
    const mesActual = hoy.getMonth() + 1;
    if (anio < anioActual || (anio === anioActual && mes < mesActual)) return false;
    return /^\d{3}$/.test(codigo);
  }

  revisarPedido(): void {
    if (this.enviando() || this.pedidoRegistrado()) return;
    this.mensaje.set('');
    this.error.set(false);

    if (this.carritoService.cantidad() === 0) {
      this.mostrarError('Agrega al menos un pastel al carrito.');
      return;
    }
    if (!this.sesionService.usuarioActual()) {
      this.mostrarError('Debes iniciar sesión para realizar tu pedido.');
      return;
    }
    if (!this.fechaRecoleccion || !this.horaRecoleccion) {
      this.mostrarError('Selecciona la fecha y hora de recolección.');
      return;
    }
    if (!this.horariosRecoleccion.includes(this.horaRecoleccion)) {
      this.mostrarError('Selecciona una hora de recolección entre las 8:00 a. m. y las 10:00 p. m., en intervalos de 30 minutos.');
      return;
    }

    this.fechaMinima = this.calcularFechaMinima();
    if (this.fechaRecoleccion < this.fechaMinima) {
      this.mostrarError(this.modalidadEntrega === 'inmediata'
        ? 'Para entrega inmediata selecciona hoy o mañana.'
        : 'Los pedidos requieren al menos 7 días de anticipación.');
      return;
    }
    if (this.modalidadEntrega === 'inmediata') {
      if (!this.carritoElegibleInmediato()) {
        this.mostrarError('No hay existencias suficientes para entrega inmediata. Elige bajo pedido.');
        return;
      }
      const entrega = new Date(`${this.fechaRecoleccion}T${this.horaRecoleccion}:00`);
      const ahora = new Date();
      const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
      if (!Number.isFinite(entrega.getTime()) || entrega <= ahora ||
          this.fechaRecoleccion > this.formatoFechaLocal(manana)) {
        this.mostrarError('Elige una hora futura de hoy o mañana para recoger los pasteles listos.');
        return;
      }
      if (Number(this.porcentajePago) !== 100) {
        this.mostrarError('La entrega inmediata exige el pago completo (100 %).');
        return;
      }
    }
    if (this.idPromocionSeleccionada() !== null &&
        (this.cargandoPromociones() || !this.promocionSeleccionada())) {
      this.mostrarError('No se pudo verificar la promoción. Regresa al carrito.');
      return;
    }
    if (!Number.isInteger(Number(this.porcentajePago)) ||
        this.porcentajePago < 30 || this.porcentajePago > 100) {
      this.mostrarError('Selecciona un pago inicial entre el 30 % y el 100 %.');
      return;
    }
    if (this.totalEstimado() > 0 && !this.tarjetaPruebaValida()) {
      this.mostrarError('Introduce 16 dígitos ficticios que no sean una tarjeta bancaria válida (por ejemplo, 1234 5678 9012 3456), un titular, vencimiento vigente y 3 dígitos de código.');
      return;
    }

    // La versión anterior de Flask no exige un anticipo y podría crear un pedido
    // confirmado sin pago. Hasta actualizarla, no enviamos ninguna solicitud.
    if (!this.pagoIntegradoDisponible) {
      this.mostrarError(
        'El formulario está listo, pero falta activar el pago simulado en Flask. No se registró ningún pedido.'
      );
      return;
    }

    const productos = this.carritoService.carrito().map(item => ({
      id_producto: item.producto.id_producto,
      cantidad: item.cantidad
    }));
    const fecha_entrega = `${this.fechaRecoleccion}T${this.horaRecoleccion}`;
    const id_promocion = this.promocionSeleccionada()?.id_promocion ?? null;

    this.enviando.set(true);
    // Nunca se envían número de tarjeta, titular, fecha de vencimiento ni CVV.
    // El servidor solo recibe el porcentaje seleccionado y vuelve a calcular importes.
    this.http.post<RespuestaPedido>(this.urlPedidos, {
      fecha_entrega,
      productos,
      id_promocion,
      porcentaje_pago: Number(this.porcentajePago),
      metodo_pago: 'tarjeta_simulada',
      modalidad_entrega: this.modalidadEntrega
    }, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.enviando.set(false);
        this.pedidoRegistrado.set(true);
        this.numeroTarjeta = '';
        this.titularTarjeta = '';
        this.vencimiento = '';
        this.cvv = '';
        this.carritoService.vaciarCarrito();
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(this.llaveSeleccion);
        }
        this.router.navigate(['/confirmacion'], {
          state: { pedido: respuesta }
        }).then(navegacionExitosa => {
          if (!navegacionExitosa) {
            this.mensaje.set(`Pedido #${respuesta.id_pedido} registrado correctamente.`);
          }
        });
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.enviando.set(false);
        const mensajeServidor = respuestaError.error?.error;
        this.mostrarError(typeof mensajeServidor === 'string'
          ? mensajeServidor
          : 'No se pudo registrar el pedido y el pago. Inténtalo nuevamente.');
      }
    });
  }

  mostrarError(mensaje: string): void {
    this.error.set(true);
    this.mensaje.set(mensaje);
  }
}
