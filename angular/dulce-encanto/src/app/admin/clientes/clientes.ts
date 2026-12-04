
import { Component, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';

import { SesionService } from '../../services/sesion.service';

interface ClienteAdmin {
  id_usuario: number;
  nombre: string;
  correo: string;
  telefono: string | null;
  fecha_registro: string;
  cantidad_pedidos: number;
  total_compras: number;
}

@Component({
  selector: 'app-clientes',
  imports: [RouterLink],
  templateUrl: './clientes.html',
  styleUrl: './clientes.css'
})
export class ClientesComponent {

  readonly sesionService = inject(SesionService);

  private http = inject(HttpClient);

  private readonly apiUrl =
    'http://localhost:5000/api/admin/clientes';

  clientes = signal<ClienteAdmin[]>([]);
  cargando = signal(false);
  error = signal('');

  private consultaInicialRealizada = false;

  constructor() {
    effect(() => {
      const cargandoSesion = this.sesionService.cargandoSesion();
      const usuario = this.sesionService.usuarioActual();

      if (
        !cargandoSesion &&
        usuario?.rol === 'administrador' &&
        !this.consultaInicialRealizada
      ) {
        this.consultaInicialRealizada = true;
        this.cargarClientes();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }

  cargarClientes(): void {
    if (!this.esAdministrador() || this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<ClienteAdmin[]>(
      this.apiUrl,
      { withCredentials: true }
    ).subscribe({
      next: (respuesta) => {
        this.clientes.set(respuesta);
        this.cargando.set(false);
      },
      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);

        if (respuestaError.status === 401) {
          this.error.set('Debes iniciar sesión para continuar.');
        } else if (respuestaError.status === 403) {
          this.error.set(
            'No tienes permisos para consultar los clientes.'
          );
        } else {
          this.error.set(
            'No se pudo cargar la lista de clientes. Revisa la conexión con Flask.'
          );
        }
      }
    });
  }

  totalPedidos(): number {
    return this.clientes().reduce(
      (acumulado, cliente) =>
        acumulado + cliente.cantidad_pedidos,
      0
    );
  }

  formatoMoneda(valor: number): string {
    return Number(valor).toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN'
    });
  }
}
