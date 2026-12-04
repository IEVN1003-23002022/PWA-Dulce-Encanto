import { Component, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SesionService } from '../../services/sesion.service';

type EstadoProduccion = 'pendiente' | 'en_preparacion' | 'terminado';

interface IngredienteReceta {
  id_inventario: number;
  nombre: string;
  cantidad_necesaria: number;
  unidad_medida: string;
  cantidad_actual: number;
}
interface RecetaProduccion {
  id_receta: number;
  id_producto: number;
  nombre: string;
  rendimiento: number;
  instrucciones: string | null;
  ingredientes: IngredienteReceta[];
}
interface PedidoParaProduccion {
  id_detalle: number;
  id_pedido: number;
  id_producto: number;
  producto: string;
  cantidad: number;
  id_receta: number;
  cliente: string;
}
interface Produccion {
  id_produccion: number;
  id_detalle: number;
  id_pedido: number;
  id_receta: number;
  receta: string;
  cliente: string;
  cantidad: number;
  estado: EstadoProduccion;
  inventario_descontado: number;
  fecha_inicio: string | null;
  fecha_finalizacion: string | null;
}
interface IngredienteDisponible {
  id_inventario: number;
  nombre: string;
  unidad_medida: string;
}
interface StockListo {
  id_producto: number;
  nombre: string;
  cantidad_disponible: number;
}
interface LoteListo {
  id_lote: number;
  id_producto: number;
  producto: string;
  id_receta: number;
  cantidad: number;
  estado: EstadoProduccion;
  inventario_descontado: number;
  fecha_registro: string | null;
  fecha_inicio: string | null;
  fecha_finalizacion: string | null;
}
interface ResumenLotes {
  stock: StockListo[];
  lotes: LoteListo[];
}
interface ResumenProduccion {
  recetas: RecetaProduccion[];
  ingredientes_disponibles: IngredienteDisponible[];
  pedidos_disponibles: PedidoParaProduccion[];
  producciones: Produccion[];
}
@Component({
  selector: 'app-produccion',
  imports: [RouterLink, FormsModule],
  templateUrl: './produccion.html',
  styleUrl: './produccion.css'
})
export class ProduccionComponent {
  readonly sesionService = inject(SesionService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5000/api/admin/produccion';

  readonly stockListo = signal<StockListo[]>([]);
  readonly lotesListos = signal<LoteListo[]>([]);
  readonly procesandoLote = signal(false);
  productoNuevoLote = 1;
  cantidadNuevoLote = 1;
  recetas = signal<RecetaProduccion[]>([]);
  ingredientesDisponibles = signal<IngredienteDisponible[]>([]);
  editandoReceta = signal<number | null>(null);
  guardandoIngrediente = signal(false);
  ingredienteNuevo: number | null = null;
  cantidadNueva: number | null = null;
  pedidosDisponibles = signal<PedidoParaProduccion[]>([]);
  producciones = signal<Produccion[]>([]);
  cargando = signal(false);
  procesando = signal(false);
  error = signal('');
  mensajeExito = signal('');
  recetaAbierta = signal<number | null>(null);

  private consultaInicialRealizada = false;

  constructor() {
    effect(() => {
      const cargandoSesion = this.sesionService.cargandoSesion();
      const usuario = this.sesionService.usuarioActual();
      if (!cargandoSesion && usuario?.rol === 'administrador' && !this.consultaInicialRealizada) {
        this.consultaInicialRealizada = true;
        this.cargarDatos();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }

  cargarDatos(): void {
    if (!this.esAdministrador() || this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');
    this.http.get<ResumenProduccion>(this.apiUrl, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.recetas.set(respuesta.recetas || []);
        this.ingredientesDisponibles.set(respuesta.ingredientes_disponibles || []);
        this.pedidosDisponibles.set(respuesta.pedidos_disponibles || []);
        this.producciones.set(respuesta.producciones || []);
        this.cargando.set(false);
        this.cargarLotesListos();
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(this.obtenerMensajeError(
          respuestaError, 'No se pudo cargar la información de producción.'
        ));
      }
    });
  }

  cargarLotesListos(): void {
    if (!this.esAdministrador()) return;
    this.http.get<ResumenLotes>(`${this.apiUrl}/stock-listo`, {
      withCredentials: true
    }).subscribe({
      next: respuesta => {
        this.stockListo.set(respuesta.stock ?? []);
        this.lotesListos.set(respuesta.lotes ?? []);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.obtenerMensajeError(err, 'No se pudieron cargar los lotes de mostrador.'));
      }
    });
  }

  stockActual(idProducto: number): number {
    return Number(this.stockListo().find(s => s.id_producto === idProducto)?.cantidad_disponible ?? 0);
  }

  crearLoteListo(): void {
    if (!this.esAdministrador() || this.procesandoLote()) return;
    const id_producto = Number(this.productoNuevoLote);
    const cantidad = Number(this.cantidadNuevoLote);
    if (![1, 2].includes(id_producto) || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) {
      this.error.set('Selecciona chocolate o vainilla e indica entre 1 y 50 pasteles.');
      return;
    }
    this.procesandoLote.set(true);
    this.error.set('');
    this.http.post<{mensaje: string}>(`${this.apiUrl}/stock-listo`, {
      id_producto, cantidad
    }, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.procesandoLote.set(false);
        this.mensajeExito.set(respuesta.mensaje);
        this.cargarLotesListos();
      },
      error: (err: HttpErrorResponse) => {
        this.procesandoLote.set(false);
        this.error.set(this.obtenerMensajeError(err, 'No se pudo registrar el lote.'));
      }
    });
  }

  cambiarEstadoLote(lote: LoteListo, estado: 'en_preparacion' | 'terminado'): void {
    if (!this.esAdministrador() || this.procesandoLote()) return;
    const advertencia = estado === 'en_preparacion'
      ? `¿Iniciar ${lote.cantidad} pastel(es) de ${lote.producto}? Se descontarán los ingredientes de MySQL.`
      : `¿Terminar ${lote.cantidad} pastel(es) de ${lote.producto}? Se sumarán al stock de venta inmediata.`;
    if (!window.confirm(advertencia)) return;
    this.procesandoLote.set(true);
    this.error.set('');
    this.http.patch<{mensaje: string}>(`${this.apiUrl}/stock-listo/${lote.id_lote}`, {
      estado
    }, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.procesandoLote.set(false);
        this.mensajeExito.set(respuesta.mensaje);
        this.cargarLotesListos();
        this.cargarDatos();
      },
      error: (err: HttpErrorResponse) => {
        this.procesandoLote.set(false);
        this.error.set(this.obtenerMensajeError(err, 'No se pudo actualizar el lote.'));
      }
    });
  }

  // Las imágenes están en angular/dulce-encanto/public/imagenes/.
  // Angular sirve esos archivos directamente bajo /imagenes/.
  // No se necesita consultar el catálogo ni modificar Flask o MySQL.
  imagenReceta(receta: RecetaProduccion): string | null {
    const archivos: Record<number, string> = {
      1: 'chocolate.jpg',
      2: 'vainilla-fresas.jpg',
      3: 'tres-leches.jpg',
      4: 'red-velvet.jpg',
      5: 'zanahoria.jpg'
    };

    let archivo = archivos[receta.id_producto];
    if (!archivo) {
      const nombre = receta.nombre.toLocaleLowerCase('es-MX');
      if (nombre.includes('chocolate')) archivo = 'chocolate.jpg';
      else if (nombre.includes('vainilla') || nombre.includes('fresas')) archivo = 'vainilla-fresas.jpg';
      else if (nombre.includes('tres leches')) archivo = 'tres-leches.jpg';
      else if (nombre.includes('red velvet')) archivo = 'red-velvet.jpg';
      else if (nombre.includes('zanahoria')) archivo = 'zanahoria.jpg';
    }
    return archivo ? `/imagenes/${archivo}` : null;
  }

  alternarReceta(idReceta: number): void {
    this.recetaAbierta.update(actual => actual === idReceta ? null : idReceta);
  }

  ingredientesParaAgregar(receta: RecetaProduccion): IngredienteDisponible[] {
    const existentes = new Set(receta.ingredientes.map(i => i.id_inventario));
    return this.ingredientesDisponibles().filter(i => !existentes.has(i.id_inventario));
  }

  alternarEdicion(receta: RecetaProduccion): void {
    if (this.guardandoIngrediente()) return;
    const abrir = this.editandoReceta() !== receta.id_receta;
    this.editandoReceta.set(abrir ? receta.id_receta : null);
    this.ingredienteNuevo = null;
    this.cantidadNueva = null;
  }

  agregarIngrediente(receta: RecetaProduccion): void {
    if (this.guardandoIngrediente() || !this.esAdministrador()) return;
    const id = Number(this.ingredienteNuevo);
    const cantidad = Number(this.cantidadNueva);
    if (!Number.isSafeInteger(id) || id <= 0 ||
        !this.ingredientesParaAgregar(receta).some(i => i.id_inventario === id)) {
      this.error.set('Selecciona un ingrediente que no esté en la receta.');
      return;
    }
    if (!Number.isFinite(cantidad) || cantidad <= 0 ||
        cantidad > 999999.999 || Math.round(cantidad * 1000) !== cantidad * 1000) {
      this.error.set('Introduce una cantidad positiva con máximo tres decimales.');
      return;
    }
    this.guardandoIngrediente.set(true);
    this.error.set('');
    this.mensajeExito.set('');
    this.http.post<{ mensaje: string }>(
      `${this.apiUrl}/recetas/${receta.id_receta}/ingredientes`,
      { id_inventario: id, cantidad_necesaria: cantidad },
      { withCredentials: true }
    ).subscribe({
      next: () => {
        this.guardandoIngrediente.set(false);
        this.mensajeExito.set('Ingrediente agregado a la receta correctamente.');
        this.ingredienteNuevo = null;
        this.cantidadNueva = null;
        this.cargarDatos();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoIngrediente.set(false);
        this.error.set(this.obtenerMensajeError(err, 'No se pudo agregar el ingrediente.'));
      }
    });
  }

  eliminarIngrediente(receta: RecetaProduccion, ingrediente: IngredienteReceta): void {
    if (this.guardandoIngrediente() || !this.esAdministrador()) return;
    if (!window.confirm(`¿Eliminar "${ingrediente.nombre}" de la receta "${receta.nombre}"?\n\nEsto no elimina el ingrediente del inventario.`)) return;
    this.guardandoIngrediente.set(true);
    this.error.set('');
    this.mensajeExito.set('');
    this.http.delete(
      `${this.apiUrl}/recetas/${receta.id_receta}/ingredientes/${ingrediente.id_inventario}`,
      { withCredentials: true }
    ).subscribe({
      next: () => {
        this.guardandoIngrediente.set(false);
        this.mensajeExito.set('Ingrediente eliminado de la receta correctamente.');
        this.cargarDatos();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoIngrediente.set(false);
        this.error.set(this.obtenerMensajeError(err, 'No se pudo eliminar el ingrediente.'));
      }
    });
  }

  ingredientesSuficientes(receta: RecetaProduccion): boolean {
    return receta.ingredientes.every(ingrediente =>
      Number(ingrediente.cantidad_actual) >= Number(ingrediente.cantidad_necesaria)
    );
  }

  registrarProduccion(pedido: PedidoParaProduccion): void {
    if (this.procesando() || !this.esAdministrador()) return;
    const confirmado = window.confirm(
      `¿Registrar una producción pendiente para el pedido #${pedido.id_pedido}?\n\n` +
      `Pastel: ${pedido.producto}\nCantidad: ${pedido.cantidad}\n\n` +
      'Todavía no se descontarán ingredientes.'
    );
    if (!confirmado) return;
    this.procesando.set(true);
    this.error.set('');
    this.mensajeExito.set('');
    this.http.post(this.apiUrl, { id_detalle: pedido.id_detalle }, { withCredentials: true }).subscribe({
      next: () => {
        this.procesando.set(false);
        this.mensajeExito.set(`Producción del pedido #${pedido.id_pedido} registrada correctamente.`);
        this.cargarDatos();
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.procesando.set(false);
        this.error.set(this.obtenerMensajeError(
          respuestaError, 'No se pudo registrar la producción.'
        ));
      }
    });
  }

  cambiarEstado(produccion: Produccion, nuevoEstado: EstadoProduccion): void {
    if (this.procesando() || !this.esAdministrador()) return;
    if (produccion.estado === 'terminado' || produccion.estado === nuevoEstado) return;
    const cambioPermitido =
      (produccion.estado === 'pendiente' && nuevoEstado === 'en_preparacion') ||
      (produccion.estado === 'en_preparacion' && nuevoEstado === 'terminado');
    if (!cambioPermitido) return;
    const descripcion = nuevoEstado === 'en_preparacion'
      ? 'iniciar la preparación y descontar los ingredientes necesarios, si todavía no se han descontado'
      : 'marcar la producción como terminada';
    const confirmado = window.confirm(
      `¿Deseas ${descripcion}?\n\nProducción #${produccion.id_produccion}\nPastel: ${produccion.receta}`
    );
    if (!confirmado) return;
    this.procesando.set(true);
    this.error.set('');
    this.mensajeExito.set('');
    this.http.patch(
      `${this.apiUrl}/${produccion.id_produccion}`,
      { estado: nuevoEstado },
      { withCredentials: true }
    ).subscribe({
      next: () => {
        this.procesando.set(false);
        this.mensajeExito.set(nuevoEstado === 'terminado'
          ? 'Producción terminada correctamente.'
          : 'Producción iniciada correctamente.');
        this.cargarDatos();
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.procesando.set(false);
        this.error.set(this.obtenerMensajeError(
          respuestaError, 'No se pudo actualizar la producción.'
        ));
      }
    });
  }

  totalPendientes(): number {
    return this.producciones().filter(p => p.estado === 'pendiente').length;
  }
  totalEnPreparacion(): number {
    return this.producciones().filter(p => p.estado === 'en_preparacion').length;
  }
  totalTerminadas(): number {
    return this.producciones().filter(p => p.estado === 'terminado').length;
  }

  private obtenerMensajeError(
    respuestaError: HttpErrorResponse,
    mensajePredeterminado: string
  ): string {
    if (respuestaError.status === 401) return 'Debes iniciar sesión nuevamente.';
    if (respuestaError.status === 403) return 'No tienes permisos de administrador.';
    if (respuestaError.status === 0) return 'No se pudo conectar con Flask.';
    if (respuestaError.error && typeof respuestaError.error === 'object') {
      const mensaje = respuestaError.error.error || respuestaError.error.mensaje;
      if (typeof mensaje === 'string') return mensaje;
    }
    return mensajePredeterminado;
  }
}
