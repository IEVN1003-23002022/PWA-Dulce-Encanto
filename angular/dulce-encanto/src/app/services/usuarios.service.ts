
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface DatosRegistro {
  nombre: string;
  correo: string;
  telefono: string;
  contrasena: string;
}

export interface RespuestaRegistro {
  mensaje: string;
  id_usuario: number;
  nombre: string;
  correo: string;
  rol: string;
}

export interface DatosLogin {
  correo: string;
  contrasena: string;
}

export interface Usuario {
  id_usuario: number;
  nombre: string;
  correo: string;
  rol: string;
}

export interface RespuestaLogin {
  mensaje: string;
  usuario: Usuario;
}

@Injectable({
  providedIn: 'root'
})
export class UsuariosService {

  private http = inject(HttpClient);

  private apiUrl = 'http://localhost:5000/api/usuarios';

  // REGISTRAR NUEVO CLIENTE
  registrar(datos: DatosRegistro): Observable<RespuestaRegistro> {
    return this.http.post<RespuestaRegistro>(
      `${this.apiUrl}/registro`,
      datos,
      { withCredentials: true }
    );
  }

  // INICIAR SESIÓN
  iniciarSesion(datos: DatosLogin): Observable<RespuestaLogin> {
    return this.http.post<RespuestaLogin>(
      `${this.apiUrl}/login`,
      datos,
      { withCredentials: true }
    );
  }

  // CONSULTAR LA SESIÓN ACTUAL
  consultarSesion(): Observable<RespuestaLogin> {
    return this.http.get<RespuestaLogin>(
      `${this.apiUrl}/sesion`,
      { withCredentials: true }
    );
  }

  // CERRAR SESIÓN
  cerrarSesion(): Observable<{ mensaje: string }> {
    return this.http.post<{ mensaje: string }>(
      `${this.apiUrl}/logout`,
      {},
      { withCredentials: true }
    );
  }

}
