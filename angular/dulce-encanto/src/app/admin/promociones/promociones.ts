
import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SesionService } from '../../services/sesion.service';

type EstadoPromocion = 'activa' | 'inactiva';
type TipoDescuento = 'porcentaje' | 'cantidad';

interface Promocion {
  id_promocion: number;
  nombre: string;
  descripcion: string | null;
  tipo_descuento: TipoDescuento;
  valor_descuento: number;
  fecha_inicio: string;
  fecha_fin: string;
  estado: EstadoPromocion;
}

interface FormularioPromocion {
  nombre: string;
  descripcion: string;
  tipo_descuento: TipoDescuento;
  valor_descuento: number | null;
  fecha_inicio: string;
  fecha_fin: string;
  estado: EstadoPromocion;
}

@Component({
  selector: 'app-promociones',
  imports: [RouterLink, FormsModule],
  templateUrl: './promociones.html',
  styleUrl: './promociones.css'
})
export class PromocionesComponent {

  readonly sesionService = inject(SesionService);
  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    'http://localhost:5000/api/admin/promociones';

  promociones = signal<Promocion[]>([]);

  cargando = signal(false);
  guardando = signal(false);

  error = signal('');
  errorFormulario = signal('');
  mensaje = signal('');

  formularioVisible = signal(false);
  promocionEditando = signal<number | null>(null);

  busqueda = signal('');
  filtroEstado = signal('todas');
  filtroVigencia = signal('todas');

  paginaActual = signal(1);
  registrosPorPagina = signal(10);

  formulario: FormularioPromocion = this.formularioVacio();

  private consultaInicialRealizada = false;

  readonly fechaHoy = this.obtenerFechaLocal();

  promocionesFiltradas = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const estado = this.filtroEstado();
    const vigencia = this.filtroVigencia();

    return this.promociones().filter(promocion => {

      const coincideTexto =
        !texto ||
        promocion.nombre.toLowerCase().includes(texto) ||
        (promocion.descripcion || '')
          .toLowerCase()
          .includes(texto);

      const coincideEstado =
        estado === 'todas' ||
        promocion.estado === estado;

      const situacion = this.obtenerVigencia(promocion);

      const coincideVigencia =
        vigencia === 'todas' ||
        situacion === vigencia;

      return (
        coincideTexto &&
        coincideEstado &&
        coincideVigencia
      );
    });
  });

  totalPaginas = computed(() => {
    return Math.max(
      1,
      Math.ceil(
        this.promocionesFiltradas().length /
        this.registrosPorPagina()
      )
    );
  });

  promocionesPagina = computed(() => {
    const inicio =
      (this.paginaActual() - 1) *
      this.registrosPorPagina();

    return this.promocionesFiltradas().slice(
      inicio,
      inicio + this.registrosPorPagina()
    );
  });

  totalActivas = computed(() =>
    this.promociones().filter(
      promocion => promocion.estado === 'activa'
    ).length
  );

  totalVigentes = computed(() =>
    this.promociones().filter(
      promocion =>
        this.obtenerVigencia(promocion) === 'vigente'
    ).length
  );

  totalInactivas = computed(() =>
    this.promociones().filter(
      promocion => promocion.estado === 'inactiva'
    ).length
  );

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
        this.cargarPromociones();
      }
    });
  }

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol ===
      'administrador';
  }

  private obtenerFechaLocal(): string {
    const fecha = new Date();
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');

    return `${anio}-${mes}-${dia}`;
  }

  private formularioVacio(): FormularioPromocion {
    return {
      nombre: '',
      descripcion: '',
      tipo_descuento: 'porcentaje',
      valor_descuento: null,
      fecha_inicio: '',
      fecha_fin: '',
      estado: 'activa'
    };
  }

  cargarPromociones(): void {
    if (!this.esAdministrador() || this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<Promocion[]>(
      this.apiUrl,
      { withCredentials: true }
    ).subscribe({

      next: (respuesta) => {
        this.promociones.set(respuesta || []);
        this.cargando.set(false);
        this.paginaActual.set(1);
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.cargando.set(false);

        this.error.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudieron cargar las promociones.'
          )
        );
      }
    });
  }

  abrirNuevaPromocion(): void {
    this.formulario = this.formularioVacio();
    this.promocionEditando.set(null);
    this.formularioVisible.set(true);
    this.errorFormulario.set('');
    this.mensaje.set('');
  }

  editarPromocion(promocion: Promocion): void {
    this.formulario = {
      nombre: promocion.nombre,
      descripcion: promocion.descripcion || '',
      tipo_descuento: promocion.tipo_descuento,
      valor_descuento: promocion.valor_descuento,
      fecha_inicio: promocion.fecha_inicio,
      fecha_fin: promocion.fecha_fin,
      estado: promocion.estado
    };

    this.promocionEditando.set(promocion.id_promocion);
    this.formularioVisible.set(true);
    this.errorFormulario.set('');
    this.mensaje.set('');
  }

  cancelarFormulario(): void {
    if (this.guardando()) {
      return;
    }

    this.formularioVisible.set(false);
    this.promocionEditando.set(null);
    this.formulario = this.formularioVacio();
    this.errorFormulario.set('');
  }

  guardarPromocion(): void {
    if (!this.esAdministrador() || this.guardando()) {
      return;
    }

    const datos = {
      nombre: this.formulario.nombre.trim(),
      descripcion: this.formulario.descripcion.trim(),
      tipo_descuento: this.formulario.tipo_descuento,
      valor_descuento: Number(this.formulario.valor_descuento),
      fecha_inicio: this.formulario.fecha_inicio,
      fecha_fin: this.formulario.fecha_fin,
      estado: this.formulario.estado
    };

    this.errorFormulario.set('');

    if (!datos.nombre || datos.nombre.length > 150) {
      this.errorFormulario.set(
        'El nombre debe tener entre 1 y 150 caracteres.'
      );
      return;
    }

    if (
      this.formulario.valor_descuento === null ||
      !Number.isFinite(datos.valor_descuento) ||
      datos.valor_descuento <= 0 ||
      datos.valor_descuento > 99999999.99 ||
      !Number.isInteger(
        Math.round(datos.valor_descuento * 1000000) % 10000
      ) ||
      Math.abs(
        datos.valor_descuento * 100 -
        Math.round(datos.valor_descuento * 100)
      ) > 0.000001
    ) {
      this.errorFormulario.set(
        'Ingresa un descuento positivo, con máximo dos decimales.'
      );
      return;
    }

    if (
      datos.tipo_descuento === 'porcentaje' &&
      datos.valor_descuento > 100
    ) {
      this.errorFormulario.set(
        'El descuento porcentual no puede superar el 100 %.'
      );
      return;
    }

    if (!datos.fecha_inicio || !datos.fecha_fin) {
      this.errorFormulario.set(
        'Selecciona las fechas de inicio y finalización.'
      );
      return;
    }

    if (datos.fecha_fin < datos.fecha_inicio) {
      this.errorFormulario.set(
        'La fecha de finalización no puede ser anterior al inicio.'
      );
      return;
    }

    const id = this.promocionEditando();
    const esEdicion = id !== null;

    const confirmado = window.confirm(
      esEdicion
        ? `¿Guardar los cambios de "${datos.nombre}"?`
        : `¿Registrar la promoción "${datos.nombre}"?`
    );

    if (!confirmado) {
      return;
    }

    this.guardando.set(true);
    this.mensaje.set('');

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
        this.promocionEditando.set(null);
        this.formulario = this.formularioVacio();

        this.mensaje.set(
          esEdicion
            ? 'Promoción actualizada correctamente.'
            : 'Promoción registrada correctamente.'
        );

        this.cargarPromociones();
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.guardando.set(false);

        this.errorFormulario.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudo guardar la promoción.'
          )
        );
      }
    });
  }

  cambiarEstado(promocion: Promocion): void {
    if (!this.esAdministrador() || this.guardando()) {
      return;
    }

    const nuevoEstado: EstadoPromocion =
      promocion.estado === 'activa'
        ? 'inactiva'
        : 'activa';

    const confirmado = window.confirm(
      `¿Cambiar "${promocion.nombre}" a ${nuevoEstado}?`
    );

    if (!confirmado) {
      return;
    }

    this.guardando.set(true);
    this.error.set('');
    this.mensaje.set('');

    this.http.patch(
      `${this.apiUrl}/${promocion.id_promocion}/estado`,
      { estado: nuevoEstado },
      { withCredentials: true }
    ).subscribe({

      next: () => {
        this.guardando.set(false);

        this.mensaje.set(
          nuevoEstado === 'activa'
            ? 'Promoción activada correctamente.'
            : 'Promoción desactivada correctamente.'
        );

        this.cargarPromociones();
      },

      error: (respuestaError: HttpErrorResponse) => {
        this.guardando.set(false);

        this.error.set(
          this.obtenerMensajeError(
            respuestaError,
            'No se pudo cambiar el estado.'
          )
        );
      }
    });
  }

  obtenerVigencia(
    promocion: Promocion
  ): 'vigente' | 'proxima' | 'vencida' | 'inactiva' {

    if (promocion.estado === 'inactiva') {
      return 'inactiva';
    }

    const hoy = this.obtenerFechaLocal();

    if (promocion.fecha_inicio > hoy) {
      return 'proxima';
    }

    if (promocion.fecha_fin < hoy) {
      return 'vencida';
    }

    return 'vigente';
  }

  textoVigencia(promocion: Promocion): string {
    const vigencia = this.obtenerVigencia(promocion);

    if (vigencia === 'vigente') {
      return 'Vigente';
    }

    if (vigencia === 'proxima') {
      return 'Próximamente';
    }

    if (vigencia === 'vencida') {
      return 'Vencida';
    }

    return 'Inactiva';
  }

  formatoDescuento(promocion: Promocion): string {
    if (promocion.tipo_descuento === 'porcentaje') {
      return `${promocion.valor_descuento}%`;
    }

    return promocion.valor_descuento.toLocaleString(
      'es-MX',
      {
        style: 'currency',
        currency: 'MXN'
      }
    );
  }

  actualizarBusqueda(valor: string): void {
    this.busqueda.set(valor);
    this.paginaActual.set(1);
  }

  actualizarEstado(valor: string): void {
    this.filtroEstado.set(valor);
    this.paginaActual.set(1);
  }

  actualizarVigencia(valor: string): void {
    this.filtroVigencia.set(valor);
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

  private obtenerMensajeError(
    respuestaError: HttpErrorResponse,
    mensajePredeterminado: string
  ): string {

    if (respuestaError.status === 401) {
      return 'Debes iniciar sesión nuevamente.';
    }

    if (respuestaError.status === 403) {
      return 'No tienes permisos de administrador.';
    }

    if (respuestaError.status === 0) {
      return 'No se pudo conectar con Flask.';
    }

    const respuesta = respuestaError.error;

    if (respuesta && typeof respuesta === 'object') {
      const mensaje =
        respuesta.error || respuesta.mensaje;

      if (typeof mensaje === 'string') {
        return mensaje;
      }
    }

    return mensajePredeterminado;
  }
}
