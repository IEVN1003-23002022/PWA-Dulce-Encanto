import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SesionService } from '../../services/sesion.service';

interface EnlaceAdministrativo {
  nombre: string;
  ruta: string;
  icono: string;
  descripcion: string;
}

@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.css'
})
export class AdminShellComponent {
  readonly sesionService = inject(SesionService);
  private readonly router = inject(Router);

  readonly menuMovilAbierto = signal(false);
  readonly menuContraido = signal(false);
  readonly esAdministrador = computed(() =>
    this.sesionService.usuarioActual()?.rol === 'administrador'
  );

  readonly enlaces: EnlaceAdministrativo[] = [
    { nombre: 'Panel principal', ruta: '/admin', icono: '▦', descripcion: 'Resumen y accesos' },
    { nombre: 'Pedidos', ruta: '/admin/gestion-pedidos', icono: '▤', descripcion: 'Gestión de pedidos' },
    { nombre: 'Clientes', ruta: '/admin/clientes', icono: '♙', descripcion: 'Cuentas de clientes' },
    { nombre: 'Inventario', ruta: '/admin/inventario', icono: '▥', descripcion: 'Existencias y movimientos' },
    { nombre: 'Proveedores', ruta: '/admin/proveedores', icono: '⇄', descripcion: 'Abastecimiento' },
    { nombre: 'Producción', ruta: '/admin/produccion', icono: '♧', descripcion: 'Recetas y preparación' },
    { nombre: 'Opiniones', ruta: '/admin/opiniones', icono: '☆', descripcion: 'Reseñas de clientes' },
    { nombre: 'Promociones', ruta: '/admin/promociones', icono: '%', descripcion: 'Ofertas y descuentos' },
    { nombre: 'Pagos', ruta: '/admin/pagos', icono: '$', descripcion: 'Pagos simulados' },
    { nombre: 'Reportes', ruta: '/admin/reportes', icono: '▥', descripcion: 'Indicadores y dashboard' }
  ];

  constructor() {
    this.router.events.pipe(
      filter((evento): evento is NavigationEnd => evento instanceof NavigationEnd),
      takeUntilDestroyed()
    ).subscribe(() => this.menuMovilAbierto.set(false));
  }

  alternarMenuMovil(): void {
    this.menuMovilAbierto.update(abierto => !abierto);
  }

  cerrarMenuMovil(): void {
    this.menuMovilAbierto.set(false);
  }

  alternarMenuContraido(): void {
    this.menuContraido.update(contraido => !contraido);
  }
}
