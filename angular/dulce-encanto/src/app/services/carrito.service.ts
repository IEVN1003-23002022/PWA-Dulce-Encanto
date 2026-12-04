import { Injectable, computed, signal } from '@angular/core';
import { Producto } from './productos.service';

export interface ItemCarrito {
  producto: Producto;
  cantidad: number;
}

@Injectable({
  providedIn: 'root'
})
export class CarritoService {
  private readonly clave = 'carritoDulceEncanto';
  private readonly clavePropietario = 'carritoDulceEncantoUsuario';

  private readonly items = signal<ItemCarrito[]>([]);

  readonly carrito = this.items.asReadonly();

  readonly cantidad = computed(() =>
    this.items().reduce((total, item) => total + item.cantidad, 0)
  );

  readonly total = computed(() =>
    this.items().reduce(
      (total, item) => total + Number(item.producto.precio) * item.cantidad,
      0
    )
  );

  constructor() {
    this.cargarCarrito();
  }

  /**
   * Se llama después de verificar una sesión o iniciar sesión.
   * El carrito anónimo se conserva al entrar por primera vez.
   * Si pertenecía a otra cuenta, se borra para no mezclar compras.
   */
  vincularCarritoAUsuario(idUsuario: number): void {
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) {
      return;
    }

    const anterior = this.obtenerPropietario();
    if (anterior !== null && anterior !== idUsuario) {
      this.vaciarCarrito();
      this.limpiarPromocionSeleccionada();
    }

    this.guardarPropietario(idUsuario);
  }

  /**
   * Se llama cuando se verifica que NO hay sesión activa.
   * Solo borra el carrito si antes pertenecía a una cuenta;
   * conserva el carrito de un visitante sin iniciar sesión.
   */
  sincronizarSinSesion(): void {
    if (this.obtenerPropietario() !== null) {
      this.vaciarCarrito();
      this.limpiarPromocionSeleccionada();
      this.eliminarPropietario();
    }
  }

  /** Cerrar sesión siempre elimina los datos de compra de esa cuenta. */
  limpiarAlCerrarSesion(): void {
    this.vaciarCarrito();
    this.limpiarPromocionSeleccionada();
    this.eliminarPropietario();
  }

  agregar(producto: Producto): void {
    this.items.update(carrito => {
      const existente = carrito.find(
        item => item.producto.id_producto === producto.id_producto
      );

      if (existente) {
        return carrito.map(item =>
          item.producto.id_producto === producto.id_producto
            ? { ...item, cantidad: item.cantidad + 1 }
            : item
        );
      }

      return [...carrito, { producto, cantidad: 1 }];
    });
    this.guardarCarrito();
  }

  eliminar(idProducto: number): void {
    this.items.update(carrito =>
      carrito.filter(item => item.producto.id_producto !== idProducto)
    );
    this.guardarCarrito();
  }

  vaciarCarrito(): void {
    this.items.set([]);
    this.guardarCarrito();
  }

  aumentar(idProducto: number): void {
    this.items.update(carrito =>
      carrito.map(item =>
        item.producto.id_producto === idProducto
          ? { ...item, cantidad: item.cantidad + 1 }
          : item
      )
    );
    this.guardarCarrito();
  }

  disminuir(idProducto: number): void {
    this.items.update(carrito =>
      carrito
        .map(item =>
          item.producto.id_producto === idProducto
            ? { ...item, cantidad: item.cantidad - 1 }
            : item
        )
        .filter(item => item.cantidad > 0)
    );
    this.guardarCarrito();
  }

  private guardarCarrito(): void {
    if (typeof localStorage === 'undefined') return;

    try {
      localStorage.setItem(this.clave, JSON.stringify(this.items()));
    } catch (error) {
      console.error('No se pudo guardar el carrito:', error);
    }
  }

  private cargarCarrito(): void {
    if (typeof localStorage === 'undefined') return;

    try {
      const guardado = localStorage.getItem(this.clave);
      if (!guardado) return;

      const datos: unknown = JSON.parse(guardado);
      if (!Array.isArray(datos)) return;

      const carritoValido = datos.filter(
        (item): item is ItemCarrito =>
          item !== null &&
          typeof item === 'object' &&
          item.producto !== null &&
          typeof item.producto === 'object' &&
          typeof item.producto.id_producto === 'number' &&
          Number.isInteger(item.cantidad) &&
          item.cantidad > 0
      );

      this.items.set(carritoValido);
    } catch (error) {
      console.error('Error al cargar el carrito:', error);
      this.items.set([]);
    }
  }

  private obtenerPropietario(): number | null {
    if (typeof localStorage === 'undefined') return null;

    try {
      const guardado = localStorage.getItem(this.clavePropietario);
      if (guardado === null) return null;
      const id = Number(guardado);
      return Number.isInteger(id) && id > 0 ? id : null;
    } catch {
      return null;
    }
  }

  private guardarPropietario(idUsuario: number): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.clavePropietario, String(idUsuario));
    } catch (error) {
      console.error('No se pudo asociar el carrito a la sesión:', error);
    }
  }

  private eliminarPropietario(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(this.clavePropietario);
    } catch (error) {
      console.error('No se pudo limpiar el propietario del carrito:', error);
    }
  }

  private limpiarPromocionSeleccionada(): void {
    // El selector de promociones utiliza su propia persistencia.
    // No se borra aquí una clave desconocida, para no afectar otros datos.
    // Si esa selección permanece tras cerrar sesión, debe limpiarse también
    // desde el componente o servicio que la administra.
  }
}
