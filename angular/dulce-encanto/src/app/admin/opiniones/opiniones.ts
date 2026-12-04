
import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SesionService } from '../../services/sesion.service';

type EstadoOpinion = 'visible' | 'oculta';

interface OpinionAdmin {
  id_opinion: number;
  id_usuario: number;
  nombre_cliente: string;
  correo_cliente: string;
  id_pedido: number | null;
  calificacion: number;
  comentario: string | null;
  fecha_opinion: string | null;
  estado: EstadoOpinion;
}

@Component({
  selector: 'app-opiniones',
  imports: [RouterLink, FormsModule],
  templateUrl: './opiniones.html',
  styleUrl: './opiniones.css'
})
export class OpinionesComponent {

  readonly sesionService = inject(SesionService);

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    'http://localhost:5000/api/admin/opiniones';

  opiniones = signal<OpinionAdmin[]>([]);

  cargando = signal(false);
  guardando = signal<number | null>(null);

  error = signal('');
  mensaje = signal('');

  busqueda = signal('');
  filtroCalificacion = signal(0);
  filtroEstado = signal('todas');

  paginaActual = signal(1);
  registrosPorPagina = signal(10);

  private consultaInicialRealizada = false;

  opinionesFiltradas = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const calificacion = this.filtroCalificacion();
    const estado = this.filtroEstado();

    return this.opiniones().filter(opinion => {

      const coincideTexto =
        !texto ||
        opinion.nombre_cliente.toLowerCase().includes(texto) ||
        opinion.correo_cliente.toLowerCase().includes(texto) ||
        String(opinion.id_opinion).includes(texto) ||
        (
          opinion.id_pedido !== null &&
          String(opinion.id_pedido).includes(texto)
        ) ||
        (opinion.comentario || '').toLowerCase().includes(texto);

      const coincideCalificacion =
        calificacion === 0 ||
        opinion.calificacion === calificacion;

      const coincideEstado =
        estado === 'todas' ||
        opinion.estado === estado;

      return (
        coincideTexto &&
        coincideCalificacion &&
        coincideEstado
      );
    });
  });

  totalPaginas = computed(() => {
    return Math.max(
      1,
      Math.ceil(
        this.opinionesFiltradas().length /
        this.registrosPorPagina()
      )
    );
  });

  opinionesPagina = computed(() => {
    const inicio =
      (this.paginaActual() - 1) *
      this.registrosPorPagina();

    return this.opinionesFiltradas().slice(
      inicio,
      inicio + this.registrosPorPagina()
    );
  });

  totalVisibles = computed(() =>
    this.opiniones().filter(
      opinion => opinion.estado === 'visible'
    ).length
  );

  totalOcultas = computed(() =>
    this.opiniones().filter(
      opinion => opinion.estado === 'oculta'
    ).length
  );

  promedioCalificacion = computed(() => {
    const registros = this.opiniones();

    if (registros.length === 0) {
      return '0.0';
    }

    const suma = registros.reduce(
      (total, opinion) =>
        total + opinion.calificacion,
      0
    );

    return (suma / registros.length).toFixed(1);
  });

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
        this.cargarOpiniones();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol ===
      'administrador';
  }

  cargarOpiniones(): void {
    if (!this.esAdministrador() || this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<OpinionAdmin[]>(
      this.apiUrl,
      { withCredentials: true }
    ).subscribe({

      next: (respuesta) => {
        this.opiniones.set(respuesta);
        this.cargando.set(false);
        this.paginaActual.set(1);
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);

        this.error.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudieron cargar las opiniones.'
          )
        );
      }

    });
  }

  actualizarBusqueda(valor: string): void {
    this.busqueda.set(valor);
    this.paginaActual.set(1);
  }

  actualizarCalificacion(valor: number): void {
    this.filtroCalificacion.set(Number(valor));
    this.paginaActual.set(1);
  }

  actualizarEstado(valor: string): void {
    this.filtroEstado.set(valor);
    this.paginaActual.set(1);
  }

  actualizarRegistros(valor: number): void {
    this.registrosPorPagina.set(Number(valor));
    this.paginaActual.set(1);
  }

  paginaAnterior(): void {
    this.paginaActual.update(
      pagina => Math.max(1, pagina - 1)
    );
  }

  paginaSiguiente(): void {
    this.paginaActual.update(
      pagina => Math.min(this.totalPaginas(), pagina + 1)
    );
  }

  cambiarEstado(opinion: OpinionAdmin): void {
    if (!this.esAdministrador() || this.guardando() !== null) {
      return;
    }

    const nuevoEstado: EstadoOpinion =
      opinion.estado === 'visible'
        ? 'oculta'
        : 'visible';

    const accion =
      nuevoEstado === 'oculta'
        ? 'ocultar'
        : 'mostrar nuevamente';

    const confirmado = window.confirm(
      `¿Deseas ${accion} la opinión #${opinion.id_opinion}?`
    );

    if (!confirmado) {
      return;
    }

    this.guardando.set(opinion.id_opinion);
    this.error.set('');
    this.mensaje.set('');

    this.http.patch(
      `${this.apiUrl}/${opinion.id_opinion}`,
      { estado: nuevoEstado },
      { withCredentials: true }
    ).subscribe({

      next: () => {
        this.guardando.set(null);

        this.mensaje.set(
          nuevoEstado === 'oculta'
            ? 'La opinión se ocultó correctamente.'
            : 'La opinión volvió a quedar visible.'
        );

        this.cargarOpiniones();
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.guardando.set(null);

        this.error.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudo actualizar la opinión.'
          )
        );
      }

    });
  }

  estrellas(calificacion: number): string {
    const valor = Math.max(
      0,
      Math.min(5, Number(calificacion) || 0)
    );

    return '★'.repeat(valor) +
      '☆'.repeat(5 - valor);
  }

  private obtenerMensajeError(
    respuestaError: HttpErrorResponse,
    mensajePredeterminado: string
  ): string {

    if (respuestaError.status === 401) {
      return 'Debes iniciar sesión para consultar las opiniones.';
    }

    if (respuestaError.status === 403) {
      return 'No tienes permisos de administrador.';
    }

    if (respuestaError.status === 0) {
      return 'No se pudo conectar con Flask.';
    }

    const respuesta = respuestaError.error;

    if (respuesta && typeof respuesta === 'object') {
      const texto = respuesta.error || respuesta.mensaje;

      if (typeof texto === 'string') {
        return texto;
      }
    }

    return mensajePredeterminado;
  }
}
