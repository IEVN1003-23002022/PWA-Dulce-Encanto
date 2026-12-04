import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  Producto,
  ProductosService
} from '../services/productos.service';

import { CarritoService } from '../services/carrito.service';

// Los campos adicionales los devuelve Flask al consultar /api/productos.
type ProductoConStock = Producto & {
  stock_listo?: number;
  entrega_inmediata_disponible?: boolean;
};

@Component({
  selector: 'app-inicio',
  imports: [RouterLink],
  templateUrl: './inicio.html',
  styleUrl: './inicio.css'
})
export class InicioComponent implements OnInit, OnDestroy {

  private readonly productosService = inject(ProductosService);

  readonly carritoService = inject(CarritoService);

  productos = signal<ProductoConStock[]>([]);
  cargando = signal(true);
  errorProductos = signal(false);

  // Confirmación visual al agregar un pastel.
  readonly productoAgregado = signal<string | null>(null);
  private temporizadorAviso: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.cargarProductos();
  }

  ngOnDestroy(): void {
    this.limpiarTemporizador();
  }

  cargarProductos(): void {
    this.productosService.obtenerProductos().subscribe({
      next: (datos) => {
        this.productos.set(datos);
        this.cargando.set(false);
      },
      error: (error) => {
        console.error('Error al cargar los productos:', error);
        this.errorProductos.set(true);
        this.cargando.set(false);
      }
    });
  }

  stockListo(producto: ProductoConStock): number {
    const cantidad = Number(producto.stock_listo ?? 0);
    return Number.isFinite(cantidad) ? Math.max(0, Math.floor(cantidad)) : 0;
  }

  tieneEntregaInmediata(producto: ProductoConStock): boolean {
    // El stock manda: si está agotado se anuncia como bajo pedido.
    return this.stockListo(producto) > 0 && producto.entrega_inmediata_disponible === true;
  }

  agregarAlCarrito(producto: Producto): void {
    this.carritoService.agregar(producto);

    this.limpiarTemporizador();
    this.productoAgregado.set(producto.nombre);

    // Cada clic renueva el aviso durante 3.5 segundos.
    this.temporizadorAviso = setTimeout(() => {
      this.productoAgregado.set(null);
      this.temporizadorAviso = null;
    }, 3500);
  }

  cerrarAviso(): void {
    this.limpiarTemporizador();
    this.productoAgregado.set(null);
  }

  private limpiarTemporizador(): void {
    if (this.temporizadorAviso !== null) {
      clearTimeout(this.temporizadorAviso);
      this.temporizadorAviso = null;
    }
  }
}
