
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ProductoPedido {
  id_producto: number;
  cantidad: number;
}

export interface DatosPedido {
  fecha_entrega: string;
  productos: ProductoPedido[];
}

export interface RespuestaPedido {
  mensaje: string;
  id_pedido: number;
  estado: string;
  total: number;
}

@Injectable({
  providedIn: 'root'
})
export class PedidosService {

  private http = inject(HttpClient);

  private apiUrl = 'http://localhost:5000/api/pedidos';

  crearPedido(datos: DatosPedido): Observable<RespuestaPedido> {
    return this.http.post<RespuestaPedido>(
      this.apiUrl,
      datos,
      { withCredentials: true }
    );
  }
}
