import { ProduccionComponent } from './admin/produccion/produccion';
import { Routes } from '@angular/router';
import { InicioComponent } from './inicio/inicio';
import { CarritoComponent } from './carrito/carrito';
import { PedidoComponent } from './pedido/pedido';
import { RegistroComponent } from './registro/registro';
import { LoginComponent } from './login/login';
import { ConfirmacionComponent } from './confirmacion/confirmacion';
import { MisPedidosComponent } from './mis-pedidos/mis-pedidos';
import { AdminComponent } from './admin/admin';
import { GestionPedidosComponent } from './admin/gestion-pedidos/gestion-pedidos';
import { ClientesComponent } from './admin/clientes/clientes';
import { InventarioComponent } from './admin/inventario/inventario';
import { ProveedoresComponent } from './admin/proveedores/proveedores';
import { OpinionesComponent } from './admin/opiniones/opiniones';
import { PromocionesComponent } from './admin/promociones/promociones';
import { ReportesComponent } from './admin/reportes/reportes';
import { PagosComponent } from './admin/pagos/pagos';
import { AdminShellComponent } from './admin/admin-shell/admin-shell';
import { PersonalizarComponent } from './personalizar/personalizar';

export const routes: Routes = [
  { path: '', component: InicioComponent },
  { path: 'carrito', component: CarritoComponent },
  { path: 'personalizar', component: PersonalizarComponent },
  { path: 'pedido', component: PedidoComponent },
  { path: 'registro', component: RegistroComponent },
  { path: 'login', component: LoginComponent },
  { path: 'confirmacion', component: ConfirmacionComponent },
  { path: 'mis-pedidos', component: MisPedidosComponent },
  {
    path: 'admin',
    component: AdminShellComponent,
    children: [
      { path: '', component: AdminComponent, pathMatch: 'full' },
      { path: 'gestion-pedidos', component: GestionPedidosComponent },
      { path: 'clientes', component: ClientesComponent },
      { path: 'inventario', component: InventarioComponent },
      { path: 'proveedores', component: ProveedoresComponent },
      { path: 'produccion', component: ProduccionComponent },
      { path: 'opiniones', component: OpinionesComponent },
      { path: 'promociones', component: PromocionesComponent },
      { path: 'reportes', component: ReportesComponent },
      { path: 'pagos', component: PagosComponent }
    ]
  },
  { path: '**', redirectTo: '' }
];
