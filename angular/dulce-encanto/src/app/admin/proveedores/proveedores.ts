
import { Component, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { SesionService } from '../../services/sesion.service';

interface IngredienteProveedor {
  id_inventario: number;
  nombre: string;
  unidad_medida: string;
}

interface ProveedorAdmin {
  id_proveedor: number;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  direccion: string | null;
  tipo_suministro: string | null;
  estado: 'activo' | 'inactivo';
  ingredientes: IngredienteProveedor[];
}

interface FormularioProveedor {
  nombre: string;
  contacto: string;
  telefono: string;
  correo: string;
  direccion: string;
  tipo_suministro: string;
  estado: 'activo' | 'inactivo';
}

@Component({
  selector: 'app-proveedores',
  imports: [RouterLink, FormsModule],
  templateUrl: './proveedores.html',
  styleUrl: './proveedores.css'
})
export class ProveedoresComponent {

  readonly sesionService = inject(SesionService);
  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    'http://localhost:5000/api/admin/proveedores';

  proveedores = signal<ProveedorAdmin[]>([]);
  cargando = signal(false);
  guardando = signal(false);

  error = signal('');
  errorFormulario = signal('');
  mensajeExito = signal('');

  formularioVisible = signal(false);
  proveedorEditando = signal<number | null>(null);

  formulario: FormularioProveedor = this.formularioVacio();

  private consultaInicialRealizada = false;

  constructor() {
    effect(() => {
      const cargandoSesion =
        this.sesionService.cargandoSesion();

      const usuario =
        this.sesionService.usuarioActual();

      if (
        !cargandoSesion &&
        usuario?.rol === 'administrador' &&
        !this.consultaInicialRealizada
      ) {
        this.consultaInicialRealizada = true;
        this.cargarProveedores();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol ===
      'administrador';
  }

  private formularioVacio(): FormularioProveedor {
    return {
      nombre: '',
      contacto: '',
      telefono: '',
      correo: '',
      direccion: '',
      tipo_suministro: '',
      estado: 'activo'
    };
  }

  cargarProveedores(): void {
    if (!this.esAdministrador() || this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<ProveedorAdmin[]>(
      this.apiUrl,
      { withCredentials: true }
    ).subscribe({
      next: (respuesta) => {
        this.proveedores.set(respuesta);
        this.cargando.set(false);
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudieron cargar los proveedores.'
          )
        );
      }
    });
  }

  abrirNuevoProveedor(): void {
    this.formulario = this.formularioVacio();
    this.proveedorEditando.set(null);
    this.errorFormulario.set('');
    this.mensajeExito.set('');
    this.formularioVisible.set(true);
  }

  editarProveedor(proveedor: ProveedorAdmin): void {
    this.formulario = {
      nombre: proveedor.nombre,
      contacto: proveedor.contacto || '',
      telefono: proveedor.telefono || '',
      correo: proveedor.correo || '',
      direccion: proveedor.direccion || '',
      tipo_suministro: proveedor.tipo_suministro || '',
      estado: proveedor.estado
    };

    this.proveedorEditando.set(proveedor.id_proveedor);
    this.errorFormulario.set('');
    this.mensajeExito.set('');
    this.formularioVisible.set(true);
  }

  cancelarFormulario(): void {
    if (this.guardando()) {
      return;
    }

    this.formularioVisible.set(false);
    this.proveedorEditando.set(null);
    this.errorFormulario.set('');
    this.formulario = this.formularioVacio();
  }

  guardarProveedor(): void {
    if (!this.esAdministrador() || this.guardando()) {
      return;
    }

    const datos: FormularioProveedor = {
      nombre: this.formulario.nombre.trim(),
      contacto: this.formulario.contacto.trim(),
      telefono: this.formulario.telefono.trim(),
      correo: this.formulario.correo.trim(),
      direccion: this.formulario.direccion.trim(),
      tipo_suministro:
        this.formulario.tipo_suministro.trim(),
      estado: this.formulario.estado
    };

    if (!datos.nombre) {
      this.errorFormulario.set(
        'El nombre del proveedor es obligatorio.'
      );
      return;
    }

    if (datos.nombre.length > 150) {
      this.errorFormulario.set(
        'El nombre no puede superar 150 caracteres.'
      );
      return;
    }

    if (
      datos.correo &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo)
    ) {
      this.errorFormulario.set(
        'Ingresa un correo electrónico válido.'
      );
      return;
    }

    if (
      datos.telefono &&
      !/^[0-9+\s()-]{7,20}$/.test(datos.telefono)
    ) {
      this.errorFormulario.set(
        'Ingresa un teléfono válido de hasta 20 caracteres.'
      );
      return;
    }

    this.guardando.set(true);
    this.errorFormulario.set('');
    this.mensajeExito.set('');

    const id = this.proveedorEditando();
    const esEdicion = id !== null;

    const solicitud = esEdicion
      ? this.http.put(
          `${this.apiUrl}/${id}`,
          datos,
          { withCredentials: true }
        )
      : this.http.post(
          this.apiUrl,
          datos,
          { withCredentials: true }
        );

    solicitud.subscribe({
      next: () => {
        this.guardando.set(false);
        this.formularioVisible.set(false);
        this.proveedorEditando.set(null);
        this.formulario = this.formularioVacio();

        this.mensajeExito.set(
          esEdicion
            ? 'Proveedor actualizado correctamente.'
            : 'Proveedor registrado correctamente.'
        );

        this.cargarProveedores();
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.guardando.set(false);
        this.errorFormulario.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudo guardar el proveedor.'
          )
        );
      }
    });
  }

  private obtenerMensajeError(
    error: HttpErrorResponse,
    mensajePredeterminado: string
  ): string {
    if (error.status === 401) {
      return 'Debes iniciar sesión nuevamente.';
    }

    if (error.status === 403) {
      return 'No tienes permisos de administrador.';
    }

    if (error.status === 0) {
      return 'No se pudo conectar con Flask.';
    }

    if (
      error.error &&
      typeof error.error === 'object'
    ) {
      const mensaje =
        error.error.error || error.error.mensaje;

      if (typeof mensaje === 'string') {
        return mensaje;
      }
    }

    return mensajePredeterminado;
  }

  proveedoresActivos(): number {
    return this.proveedores().filter(
      proveedor => proveedor.estado === 'activo'
    ).length;
  }

  totalIngredientesAsignados(): number {
    return this.proveedores().reduce(
      (total, proveedor) =>
        total + proveedor.ingredientes.length,
      0
    );
  }
}
