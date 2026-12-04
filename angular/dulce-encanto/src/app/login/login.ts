
import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';

import { UsuariosService } from '../services/usuarios.service';
import { SesionService } from '../services/sesion.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginComponent {

  private usuariosService = inject(UsuariosService);
  private sesionService = inject(SesionService);
  private router = inject(Router);

  correo = '';
  contrasena = '';

  cargando = signal(false);
  mensaje = signal('');
  error = signal(false);

  iniciarSesion(): void {

    if (this.cargando()) {
      return;
    }

    this.mensaje.set('');
    this.error.set(false);

    const correo = this.correo.trim().toLowerCase();

    // VALIDAR CAMPOS OBLIGATORIOS
    if (!correo || !this.contrasena) {
      this.mostrarError('Ingresa tu correo y contraseña.');
      return;
    }

    // VALIDAR CORREO
    const formatoCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!formatoCorreo.test(correo)) {
      this.mostrarError('Escribe un correo electrónico válido.');
      return;
    }

    this.cargando.set(true);

    // VERIFICAR CREDENCIALES CON FLASK
    this.usuariosService.iniciarSesion({
      correo,
      contrasena: this.contrasena
    }).subscribe({

      next: (respuesta) => {

        this.cargando.set(false);

        // ACTUALIZAR USUARIO EN TODA LA APLICACIÓN
        this.sesionService.establecerUsuario(respuesta.usuario);

        // LIMPIAR CONTRASEÑA
        this.contrasena = '';

        // IR A LA PÁGINA PRINCIPAL
        this.router.navigate(['/']);

      },

      error: (error: HttpErrorResponse) => {

        this.cargando.set(false);

        const mensajeServidor = error.error?.error;

        this.mostrarError(
          typeof mensajeServidor === 'string'
            ? mensajeServidor
            : 'No se pudo iniciar sesión. Inténtalo nuevamente.'
        );

      }

    });
  }

  mostrarError(mensaje: string): void {
    this.error.set(true);
    this.mensaje.set(mensaje);
  }
}
