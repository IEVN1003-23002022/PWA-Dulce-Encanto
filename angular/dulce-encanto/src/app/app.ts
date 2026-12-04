
import {
  Component,
  OnInit,
  ViewEncapsulation,
  inject
} from '@angular/core';

import { RouterLink, RouterOutlet } from '@angular/router';

import { CarritoService } from './services/carrito.service';
import { SesionService } from './services/sesion.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './app.html',
  styleUrl: './app.css',
  encapsulation: ViewEncapsulation.None
})
export class App implements OnInit {

  readonly carritoService = inject(CarritoService);
  readonly sesionService = inject(SesionService);

  ngOnInit(): void {
    this.sesionService.consultarSesion();
  }

  cerrarSesion(): void {
    this.sesionService.cerrarSesion();
  }
}
