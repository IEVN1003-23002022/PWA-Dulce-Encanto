
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SesionService } from '../services/sesion.service';

@Component({
  selector: 'app-admin',
  imports: [RouterLink],
  templateUrl: './admin.html',
  styleUrl: './admin.css'
})
export class AdminComponent {

  readonly sesionService = inject(SesionService);

  modulos = [
    
{
  nombre: 'Gestión de pedidos',
  descripcion: 'Revisar, confirmar y dar seguimiento a los pedidos.',
  icono: '📋',
  ruta: '/admin/gestion-pedidos'
},

{
  nombre: 'Clientes',
  descripcion: 'Consultar clientes registrados y sus pedidos.',
  icono: '👥',
  ruta: '/admin/clientes'
},

   
{
  nombre: 'Inventario',
  descripcion: 'Administrar ingredientes y existencias.',
  icono: '📦',
  ruta: '/admin/inventario'
},


{
  nombre: 'Proveedores',
  descripcion: 'Consultar proveedores y materiales.',
  icono: '🚚',
  ruta: '/admin/proveedores'
},

    {
      nombre: 'Producción',
      descripcion: 'Organizar recetas y elaboración de pasteles.',
      icono: '🎂',
      ruta: '/admin/produccion'

    },
   
{
  nombre: 'Opiniones',
  descripcion: 'Consultar comentarios de los clientes.',
  icono: '⭐',
  ruta: '/admin/opiniones'
},

   
{
  nombre: 'Promociones',
  descripcion: 'Administrar promociones y descuentos.',
  icono: '🏷️',
  ruta: '/admin/promociones'
},

  
{
  nombre: 'Reportes',
  descripcion: 'Consultar estadísticas, indicadores y reportes del negocio.',
  icono: '📊',
  ruta: '/admin/reportes'
},

    
{
  nombre: 'Gestión de Pagos',
  descripcion: 'Administrar anticipos, abonos y liquidaciones de los pedidos.',
  icono: '💳',
  ruta: '/admin/pagos'
},

  ];

  esAdministrador(): boolean {
    return this.sesionService.usuarioActual()?.rol === 'administrador';
  }
}
