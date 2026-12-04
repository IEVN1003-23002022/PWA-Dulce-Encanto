import { Injectable, inject, signal } from '@angular/core';
import { UsuariosService, Usuario } from './usuarios.service';
import { CarritoService } from './carrito.service';
import { Router } from '@angular/router';

@Injectable({
  providedIn: 'root'
})
export class SesionService {
  private readonly usuariosService = inject(UsuariosService);
  private readonly carritoService = inject(CarritoService);
  private readonly router = inject(Router);

  usuarioActual = signal<Usuario | null>(null);
  cargandoSesion = signal(false);

  consultarSesion(): void {
    this.cargandoSesion.set(true);

    this.usuariosService.consultarSesion().subscribe({
      next: (respuesta) => {
        this.actualizarUsuario(respuesta.usuario);
        this.cargandoSesion.set(false);
      },
      error: () => {
        this.usuarioActual.set(null);
        this.carritoService.sincronizarSinSesion();
        this.cargandoSesion.set(false);
      }
    });
  }

  establecerUsuario(usuario: Usuario): void {
    this.actualizarUsuario(usuario);
  }

  private actualizarUsuario(usuario: Usuario): void {
    const usuarioAnterior = this.usuarioActual();

    // Si cambia la cuenta sin pasar por un cierre de sesión,
    // no se deben compartir artículos de la cuenta anterior.
    if (
      usuarioAnterior !== null &&
      usuarioAnterior.id_usuario !== usuario.id_usuario
    ) {
      this.carritoService.limpiarAlCerrarSesion();
    }

    this.carritoService.vincularCarritoAUsuario(usuario.id_usuario);
    this.usuarioActual.set(usuario);
  }

  cerrarSesion(): void {
    this.usuariosService.cerrarSesion().subscribe({
      next: () => {
        this.carritoService.limpiarAlCerrarSesion();
        this.usuarioActual.set(null);
        // El cierre de sesión se completó: volver al catálogo
        // desde cualquier sección y evitar regresar a una pantalla privada.
        void this.router.navigateByUrl('/', { replaceUrl: true });
      },
      error: (error) => {
        console.error('No se pudo cerrar la sesión:', error);
      }
    });
  }
}
