import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CarritoService } from '../services/carrito.service';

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

@Component({
  selector: 'app-carrito',
  imports: [RouterLink],
  templateUrl: './carrito.html',
  styleUrl: './carrito.css'
})
export class CarritoComponent implements OnInit {
  readonly carritoService = inject(CarritoService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5000/api/promociones/vigentes';
  private readonly llaveSeleccion = 'dulce_encanto_promocion_seleccionada';

  readonly promociones = signal<Promocion[]>([]);
  readonly cargandoPromociones = signal(false);
  readonly errorPromociones = signal('');
  readonly idPromocion = signal<number | null>(null);

  readonly subtotal = computed(() => this.carritoService.total());

  readonly promocionesVigentes = computed(() => {
    const hoy = this.fechaLocal();
    return this.promociones().filter(p =>
      p.estado === 'activa' &&
      p.fecha_inicio.slice(0, 10) <= hoy &&
      p.fecha_fin.slice(0, 10) >= hoy &&
      Number(p.valor_descuento) > 0 &&
      (p.tipo_descuento === 'cantidad' ||
        (p.tipo_descuento === 'porcentaje' && Number(p.valor_descuento) <= 100))
    );
  });

  readonly promocionSeleccionada = computed(() =>
    this.promocionesVigentes().find(p => p.id_promocion === this.idPromocion()) ?? null
  );

  readonly descuento = computed(() => {
    const promo = this.promocionSeleccionada();
    const subtotal = Number(this.subtotal());
    if (!promo || subtotal <= 0) return 0;
    const valor = Number(promo.valor_descuento);
    const bruto = promo.tipo_descuento === 'porcentaje'
      ? subtotal * valor / 100
      : valor;
    return Math.round(Math.min(subtotal, Math.max(0, bruto)) * 100) / 100;
  });

  readonly totalEstimado = computed(() =>
    Math.round((Number(this.subtotal()) - this.descuento()) * 100) / 100
  );

  ngOnInit(): void {
    if (typeof sessionStorage !== 'undefined') {
      const guardado = sessionStorage.getItem(this.llaveSeleccion);
      const id = guardado === null ? null : Number(guardado);
      if (id !== null && Number.isSafeInteger(id) && id > 0) {
        this.idPromocion.set(id);
      }
    }
    this.cargarPromociones();
  }

  private fechaLocal(): string {
    const fecha = new Date();
    const yyyy = fecha.getFullYear();
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const dd = String(fecha.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  cargarPromociones(): void {
    this.cargandoPromociones.set(true);
    this.errorPromociones.set('');
    this.http.get<Promocion[]>(this.apiUrl, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.promociones.set(Array.isArray(respuesta) ? respuesta : []);
        this.cargandoPromociones.set(false);
        if (this.idPromocion() !== null && !this.promocionSeleccionada()) {
          this.guardarSeleccion(null);
        }
      },
      error: (error: HttpErrorResponse) => {
        this.cargandoPromociones.set(false);
        this.promociones.set([]);
        this.guardarSeleccion(null);
        this.errorPromociones.set(error.status === 401 || error.status === 403
          ? 'No se pudo acceder a las promociones para clientes.'
          : 'No fue posible consultar las promociones por ahora.');
      }
    });
  }

  seleccionarPromocion(valor: string): void {
    if (valor === '') {
      this.guardarSeleccion(null);
      return;
    }
    const id = Number(valor);
    this.guardarSeleccion(
      this.promocionesVigentes().some(p => p.id_promocion === id) ? id : null
    );
  }

  private guardarSeleccion(id: number | null): void {
    this.idPromocion.set(id);
    if (typeof sessionStorage === 'undefined') return;
    if (id === null) sessionStorage.removeItem(this.llaveSeleccion);
    else sessionStorage.setItem(this.llaveSeleccion, String(id));
  }

  formatoMoneda(valor: number): string {
    return valor.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  }

  descripcionDescuento(promocion: Promocion): string {
    return promocion.tipo_descuento === 'porcentaje'
      ? `${Number(promocion.valor_descuento)} % de descuento`
      : `${this.formatoMoneda(Number(promocion.valor_descuento))} de descuento`;
  }

  aumentarCantidad(idProducto: number): void {
    this.carritoService.aumentar(idProducto);
  }

  disminuirCantidad(idProducto: number): void {
    this.carritoService.disminuir(idProducto);
  }

  eliminarDelCarrito(idProducto: number): void {
    this.carritoService.eliminar(idProducto);
  }
}
