
import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';

import { UsuariosService } from '../services/usuarios.service';

@Component({
  selector: 'app-registro',
  imports: [FormsModule, RouterLink],
  templateUrl: './registro.html',
  styleUrl: './registro.css'
})
export class RegistroComponent {

  private usuariosService = inject(UsuariosService);

  nombre = '';
  correo = '';
  telefono = '';
  contrasena = '';
  confirmarContrasena = '';

  cargando = signal(false);
  mensaje = signal('');
  error = signal(false);

  registrarUsuario(): void {

    this.mensaje.set('');
    this.error.set(false);

    const nombre = this.nombre.trim();
    const correo = this.correo.trim().toLowerCase();
    const telefono = this.telefono.trim();

    // VALIDAR CAMPOS OBLIGATORIOS
    if (!nombre || !correo || !this.contrasena ||
        !this.confirmarContrasena) {
      this.mostrarError('Completa todos los campos obligatorios.');
      return;
    }

    // VALIDAR CORREO
    const formatoCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!formatoCorreo.test(correo)) {
      this.mostrarError('Escribe un correo electrónico válido.');
      return;
    }

    // VALIDAR TELÉFONO OPCIONAL
    if (telefono && !/^\d{10}$/.test(telefono)) {
      this.mostrarError('El teléfono debe contener 10 dígitos.');
      return;
    }

    // VALIDAR CONTRASEÑA
    if (this.contrasena.length < 8) {
      this.mostrarError(
        'La contraseña debe tener al menos 8 caracteres.'
      );
      return;
    }

    // COMPROBAR LAS DOS CONTRASEÑAS
    if (this.contrasena !== this.confirmarContrasena) {
      this.mostrarError('Las contraseñas no coinciden.');
      return;
    }

    this.cargando.set(true);

    // ENVIAR REGISTRO A FLASK
    this.usuariosService.registrar({
      nombre,
      correo,
      telefono,
      contrasena: this.contrasena
    }).subscribe({

      next: (respuesta) => {
        this.cargando.set(false);
        this.error.set(false);

        this.mensaje.set(
          '¡Cuenta creada correctamente! Ya puedes iniciar sesión.'
        );

        // LIMPIAR FORMULARIO
        this.nombre = '';
        this.correo = '';
        this.telefono = '';
        this.contrasena = '';
        this.confirmarContrasena = '';

        console.log('Registro completado:', respuesta.mensaje);
      },

      error: (error: HttpErrorResponse) => {
        this.cargando.set(false);

        const mensajeServidor = error.error?.error;

        this.mostrarError(
          typeof mensajeServidor === 'string'
            ? mensajeServidor
            : 'No se pudo crear la cuenta. Inténtalo nuevamente.'
        );
      }

    });
  }

  mostrarError(mensaje: string): void {
    this.error.set(true);
    this.mensaje.set(mensaje);
  }
}
