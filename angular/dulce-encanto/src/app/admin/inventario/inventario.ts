import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SesionService } from '../../services/sesion.service';

interface IngredienteInventario {
  id_inventario: number;
  nombre: string;
  cantidad_actual: number;
  unidad_medida: string;
}

interface MovimientoInventario {
  id_movimiento: number;
  id_inventario: number;
  nombre_ingrediente: string;
  unidad_medida: string;
  tipo_movimiento: string;
  cantidad: number;
  motivo: string | null;
  fecha_movimiento: string;
}

interface RespuestaMovimiento {
  mensaje: string;
  id_movimiento: number;
}

interface Presentacion {
  codigo: string;
  descripcion: string;
  factor: number;
}

@Component({
  selector: 'app-inventario',
  imports: [RouterLink, FormsModule],
  templateUrl: './inventario.html',
  styleUrl: './inventario.css'
})
export class InventarioComponent {
  readonly sesionService = inject(SesionService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5000/api/admin/inventario';

  ingredientes = signal<IngredienteInventario[]>([]);
  movimientos = signal<MovimientoInventario[]>([]);
  cargando = signal(false);
  cargandoMovimientos = signal(false);
  guardando = signal(false);
  error = signal('');
  errorMovimientos = signal('');
  mensaje = signal('');

  idIngrediente = 0;
  tipoMovimiento: 'entrada' | 'salida' = 'entrada';
  cantidad: number | null = null;
  presentacionCodigo = '';
  motivo = '';
  private consultaInicialRealizada = false;

  // Filtros y paginación independientes para cada tabla.
  busquedaExistencias = signal('');
  filtroExistencias = signal('todos');
  paginaExistencias = signal(1);
  filasExistencias = signal(10);

  busquedaMovimientos = signal('');
  filtroTipoMovimiento = signal('todos');
  filtroFechaMovimiento = signal('');
  paginaMovimientos = signal(1);
  filasMovimientos = signal(10);

  existenciasFiltradas = computed(() => {
    const texto = this.normalizarTexto(this.busquedaExistencias());
    const estado = this.filtroExistencias();
    return this.ingredientes().filter(ingrediente => {
      const coincideNombre = this.normalizarTexto(ingrediente.nombre).includes(texto);
      const coincideEstado = estado === 'todos' ||
        (estado === 'disponibles' && Number(ingrediente.cantidad_actual) > 0) ||
        (estado === 'agotados' && Number(ingrediente.cantidad_actual) <= 0);
      return coincideNombre && coincideEstado;
    });
  });

  totalPaginasExistencias = computed(() =>
    Math.max(1, Math.ceil(this.existenciasFiltradas().length / this.filasExistencias()))
  );

  existenciasPagina = computed(() => {
    const pagina = Math.min(this.paginaExistencias(), this.totalPaginasExistencias());
    const inicio = (pagina - 1) * this.filasExistencias();
    return this.existenciasFiltradas().slice(inicio, inicio + this.filasExistencias());
  });

  movimientosFiltrados = computed(() => {
    const texto = this.normalizarTexto(this.busquedaMovimientos());
    const tipo = this.filtroTipoMovimiento();
    const fecha = this.filtroFechaMovimiento();
    return this.movimientos().filter(movimiento => {
      const coincideNombre = this.normalizarTexto(movimiento.nombre_ingrediente).includes(texto);
      const coincideTipo = tipo === 'todos' || movimiento.tipo_movimiento === tipo;
      const coincideFecha = !fecha || (movimiento.fecha_movimiento || '').startsWith(fecha);
      return coincideNombre && coincideTipo && coincideFecha;
    });
  });

  totalPaginasMovimientos = computed(() =>
    Math.max(1, Math.ceil(this.movimientosFiltrados().length / this.filasMovimientos()))
  );

  movimientosPagina = computed(() => {
    const pagina = Math.min(this.paginaMovimientos(), this.totalPaginasMovimientos());
    const inicio = (pagina - 1) * this.filasMovimientos();
    return this.movimientosFiltrados().slice(inicio, inicio + this.filasMovimientos());
  });

  private normalizarTexto(valor: string): string {
    return (valor || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  cambiarBusquedaExistencias(valor: string): void {
    this.busquedaExistencias.set(valor);
    this.paginaExistencias.set(1);
  }

  cambiarFiltroExistencias(valor: string): void {
    this.filtroExistencias.set(valor);
    this.paginaExistencias.set(1);
  }

  cambiarFilasExistencias(valor: number | string): void {
    this.filasExistencias.set(Number(valor));
    this.paginaExistencias.set(1);
  }

  moverPaginaExistencias(cambio: number): void {
    const nueva = this.paginaExistencias() + cambio;
    if (nueva >= 1 && nueva <= this.totalPaginasExistencias()) {
      this.paginaExistencias.set(nueva);
    }
  }

  cambiarBusquedaMovimientos(valor: string): void {
    this.busquedaMovimientos.set(valor);
    this.paginaMovimientos.set(1);
  }

  cambiarTipoFiltro(valor: string): void {
    this.filtroTipoMovimiento.set(valor);
    this.paginaMovimientos.set(1);
  }

  cambiarFechaFiltro(valor: string): void {
    this.filtroFechaMovimiento.set(valor);
    this.paginaMovimientos.set(1);
  }

  cambiarFilasMovimientos(valor: number | string): void {
    this.filasMovimientos.set(Number(valor));
    this.paginaMovimientos.set(1);
  }

  moverPaginaMovimientos(cambio: number): void {
    const nueva = this.paginaMovimientos() + cambio;
    if (nueva >= 1 && nueva <= this.totalPaginasMovimientos()) {
      this.paginaMovimientos.set(nueva);
    }
  }

  limpiarFiltrosExistencias(): void {
    this.busquedaExistencias.set('');
    this.filtroExistencias.set('todos');
    this.paginaExistencias.set(1);
  }

  limpiarFiltrosMovimientos(): void {
    this.busquedaMovimientos.set('');
    this.filtroTipoMovimiento.set('todos');
    this.filtroFechaMovimiento.set('');
    this.paginaMovimientos.set(1);
  }


  // Las cantidades del inventario permanecen en g, ml o pzas.
  // Los factores convierten UNA presentación comercial a la unidad base.
  private readonly presentacionesPorIngrediente: Record<number, Presentacion[]> = {
    1: [{ codigo: 'costal50', descripcion: 'Costal de 50 kg', factor: 50000 }, { codigo: 'bolsa5', descripcion: 'Bolsa de 5 kg', factor: 5000 }],
    2: [{ codigo: 'costal50', descripcion: 'Costal de 50 kg', factor: 50000 }, { codigo: 'bolsa5', descripcion: 'Bolsa de 5 kg', factor: 5000 }],
    3: [{ codigo: 'bolsa5', descripcion: 'Bolsa de 5 kg', factor: 5000 }, { codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }],
    4: [{ codigo: 'caja200', descripcion: 'Caja de 200 huevos', factor: 200 }, { codigo: 'charola30', descripcion: 'Charola de 30 huevos', factor: 30 }],
    5: [{ codigo: 'caja12', descripcion: 'Caja de 12 envases de 1 L', factor: 12000 }, { codigo: 'envase1', descripcion: 'Envase de 1 L', factor: 1000 }],
    6: [{ codigo: 'caja12', descripcion: 'Caja de 12 latas de 360 ml', factor: 4320 }, { codigo: 'lata360', descripcion: 'Lata de 360 ml', factor: 360 }],
    7: [{ codigo: 'caja12', descripcion: 'Caja de 12 latas de 397 g', factor: 4764 }, { codigo: 'lata397', descripcion: 'Lata de 397 g', factor: 397 }],
    8: [{ codigo: 'caja10', descripcion: 'Caja de 10 kg', factor: 10000 }, { codigo: 'barra1', descripcion: 'Barra de 1 kg', factor: 1000 }],
    9: [{ codigo: 'garrafa5', descripcion: 'Garrafa de 5 L', factor: 5000 }, { codigo: 'envase1', descripcion: 'Envase de 1 L', factor: 1000 }],
    10: [{ codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }, { codigo: 'bolsa500', descripcion: 'Bolsa de 500 g', factor: 500 }],
    11: [{ codigo: 'caja5', descripcion: 'Caja de 5 kg', factor: 5000 }, { codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }],
    12: [{ codigo: 'caja12', descripcion: 'Caja de 12 envases de 1 L', factor: 12000 }, { codigo: 'envase1', descripcion: 'Envase de 1 L', factor: 1000 }],
    13: [{ codigo: 'caja5', descripcion: 'Caja de 5 kg', factor: 5000 }, { codigo: 'caja1', descripcion: 'Caja de 1 kg', factor: 1000 }],
    14: [{ codigo: 'botella1', descripcion: 'Botella de 1 L', factor: 1000 }, { codigo: 'botella250', descripcion: 'Botella de 250 ml', factor: 250 }],
    15: [{ codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }, { codigo: 'bolsa500', descripcion: 'Bolsa de 500 g', factor: 500 }],
    16: [{ codigo: 'caja5', descripcion: 'Caja de 5 kg', factor: 5000 }, { codigo: 'tarrina1', descripcion: 'Tarrina de 1 kg', factor: 1000 }],
    17: [{ codigo: 'botella1', descripcion: 'Botella de 1 L', factor: 1000 }, { codigo: 'botella100', descripcion: 'Botella de 100 ml', factor: 100 }],
    18: [{ codigo: 'garrafa5', descripcion: 'Garrafa de 5 L', factor: 5000 }, { codigo: 'botella1', descripcion: 'Botella de 1 L', factor: 1000 }],
    19: [{ codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }, { codigo: 'bolsa500', descripcion: 'Bolsa de 500 g', factor: 500 }],
    20: [{ codigo: 'costal20', descripcion: 'Costal de 20 kg', factor: 20000 }, { codigo: 'caja5', descripcion: 'Caja de 5 kg', factor: 5000 }],
    21: [{ codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }, { codigo: 'bolsa500', descripcion: 'Bolsa de 500 g', factor: 500 }],
    22: [{ codigo: 'bolsa1', descripcion: 'Bolsa de 1 kg', factor: 1000 }, { codigo: 'bolsa100', descripcion: 'Bolsa de 100 g', factor: 100 }]
  };

  constructor() {
    effect(() => {
      const cargandoSesion = this.sesionService.cargandoSesion();
      const usuario = this.sesionService.usuarioActual();
      if (!cargandoSesion && usuario?.rol === 'administrador' && !this.consultaInicialRealizada) {
        this.consultaInicialRealizada = true;
        this.actualizarDatos();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }

  ingredienteSeleccionado(): IngredienteInventario | undefined {
    return this.ingredientes().find(x => x.id_inventario === Number(this.idIngrediente));
  }

  presentacionesDisponibles(): Presentacion[] {
    const ingrediente = this.ingredienteSeleccionado();
    if (!ingrediente) return [];
    return this.presentacionesPorIngrediente[ingrediente.id_inventario] ?? [];
  }

  presentacionSeleccionada(): Presentacion | undefined {
    return this.presentacionesDisponibles().find(p => p.codigo === this.presentacionCodigo);
  }

  cambiarIngrediente(): void {
    this.cantidad = null;
    this.presentacionCodigo = this.presentacionesDisponibles()[0]?.codigo ?? '';
  }

  cambiarTipo(): void {
    this.cantidad = null;
    this.presentacionCodigo = this.presentacionesDisponibles()[0]?.codigo ?? '';
  }

  // Preview en las mismas unidades de las recetas y de MySQL.
  cantidadConvertida(): number | null {
    if (this.cantidad === null || this.cantidad === undefined) return null;
    const numero = Number(this.cantidad);
    if (!Number.isFinite(numero) || numero <= 0) return null;
    if (this.tipoMovimiento === 'salida') return numero;
    const presentacion = this.presentacionSeleccionada();
    return presentacion ? numero * presentacion.factor : null;
  }

  actualizarDatos(): void {
    this.cargarInventario();
    this.cargarMovimientos();
  }

  cargarInventario(): void {
    if (!this.esAdministrador() || this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');
    this.http.get<IngredienteInventario[]>(this.apiUrl, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.ingredientes.set(respuesta);
        this.paginaExistencias.set(1);
        this.cargando.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(e.status === 401 ? 'Debes iniciar sesión.' : e.status === 403
          ? 'No tienes permisos para consultar el inventario.' : 'No se pudo cargar el inventario.');
      }
    });
  }

  cargarMovimientos(): void {
    if (!this.esAdministrador() || this.cargandoMovimientos()) return;
    this.cargandoMovimientos.set(true);
    this.errorMovimientos.set('');
    this.http.get<MovimientoInventario[]>(`${this.apiUrl}/movimientos`, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.movimientos.set(respuesta);
        this.paginaMovimientos.set(1);
        this.cargandoMovimientos.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.cargandoMovimientos.set(false);
        this.errorMovimientos.set(e.status === 403
          ? 'No tienes permisos para consultar los movimientos.' : 'No se pudo cargar el historial de movimientos.');
      }
    });
  }

  registrarMovimiento(): void {
    if (!this.esAdministrador() || this.guardando()) return;
    this.error.set('');
    this.mensaje.set('');

    const ingrediente = this.ingredienteSeleccionado();
    if (!ingrediente) {
      this.error.set('Selecciona un ingrediente válido.');
      return;
    }

    const cantidadIngresada = Number(this.cantidad);
    const presentacion = this.tipoMovimiento === 'entrada' ? this.presentacionSeleccionada() : undefined;
    if (this.tipoMovimiento === 'entrada' && !presentacion) {
      this.error.set('Selecciona una presentación de compra válida.');
      return;
    }

    if (this.cantidad === null || !Number.isFinite(cantidadIngresada) || cantidadIngresada <= 0 ||
      (this.tipoMovimiento === 'entrada' && !Number.isInteger(cantidadIngresada))) {
      this.error.set(this.tipoMovimiento === 'entrada'
        ? 'Ingresa un número entero de cajas, costales o envases.'
        : 'Ingresa una cantidad de salida mayor que cero.');
      return;
    }

    const cantidadBase = this.cantidadConvertida();
    if (cantidadBase === null || !Number.isFinite(cantidadBase) || cantidadBase <= 0 ||
      cantidadBase > 99999999.99 || Math.abs(cantidadBase * 100 - Math.round(cantidadBase * 100)) > 0.000001 ||
      (ingrediente.unidad_medida === 'pzas' && !Number.isInteger(cantidadBase))) {
      this.error.set('La cantidad convertida no es válida o excede el límite permitido.');
      return;
    }

    const motivoOriginal = this.motivo.trim();
    if (!motivoOriginal) {
      this.error.set('Escribe el motivo del movimiento.');
      return;
    }

    // El motivo conserva la presentación original para identificarla en el historial existente.
    const motivoFinal = this.tipoMovimiento === 'entrada'
      ? `${motivoOriginal} | Compra: ${cantidadIngresada} x ${presentacion!.descripcion}`
      : motivoOriginal;
    if (motivoFinal.length > 255) {
      this.error.set('El motivo, incluyendo la presentación, no debe superar 255 caracteres.');
      return;
    }

    if (this.tipoMovimiento === 'salida' && cantidadBase > Number(ingrediente.cantidad_actual)) {
      this.error.set('La cantidad de salida supera las existencias disponibles.');
      return;
    }

    const detalle = this.tipoMovimiento === 'entrada'
      ? `${cantidadIngresada} x ${presentacion!.descripcion} = ${this.formatoCantidad(cantidadBase)} ${ingrediente.unidad_medida}`
      : `${this.formatoCantidad(cantidadBase)} ${ingrediente.unidad_medida}`;
    if (!window.confirm(`¿Deseas ${this.tipoMovimiento === 'entrada' ? 'agregar' : 'retirar'} ${detalle} de ${ingrediente.nombre}?`)) return;

    this.guardando.set(true);
    this.http.post<RespuestaMovimiento>(`${this.apiUrl}/movimientos`, {
      id_inventario: ingrediente.id_inventario,
      tipo_movimiento: this.tipoMovimiento,
      cantidad: Number(cantidadBase.toFixed(2)),
      motivo: motivoFinal
    }, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.guardando.set(false);
        this.mensaje.set(respuesta.mensaje || 'Movimiento registrado correctamente.');
        this.limpiarFormulario();
        this.actualizarDatos();
      },
      error: (e: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(typeof e.error?.error === 'string' ? e.error.error : 'No se pudo registrar el movimiento.');
        if (e.status === 409) this.cargarInventario();
      }
    });
  }

  limpiarFormulario(): void {
    this.idIngrediente = 0;
    this.tipoMovimiento = 'entrada';
    this.cantidad = null;
    this.presentacionCodigo = '';
    this.motivo = '';
  }

  totalIngredientes(): number { return this.ingredientes().length; }
  ingredientesAgotados(): number { return this.ingredientes().filter(x => Number(x.cantidad_actual) <= 0).length; }
  formatoCantidad(cantidad: number): string {
    return Number(cantidad).toLocaleString('es-MX', { maximumFractionDigits: 2 });
  }
}
