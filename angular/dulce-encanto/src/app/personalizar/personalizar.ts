import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-personalizar',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './personalizar.html',
  styleUrl: './personalizar.css'
})
export class PersonalizarComponent {
  // Número de WhatsApp de Dulce Encanto (México, indicativo +52).
  private readonly telefonoWhatsapp = '524321006851';

  nombre = '';
  sabor = '';
  otroSabor = '';
  ocasion = '';
  porciones = '';
  fechaDeseada = '';
  colores = '';
  decoracion = '';
  dedicatoria = '';

  readonly fechaMinima = this.obtenerFechaMinima();

  private obtenerFechaMinima(): string {
    const hoy = new Date();
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 7);
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
  }

  private textoSeguro(texto: string): string {
    return texto.trim().replace(/\s+/g, ' ');
  }

  construirMensaje(): string {
    const saborSeleccionado = this.sabor === 'Otro'
      ? this.textoSeguro(this.otroSabor)
      : this.sabor;

    const lineas = [
      'Hola, Dulce Encanto. Me gustaría solicitar una cotización de un pastel personalizado.',
      '',
      `Nombre: ${this.textoSeguro(this.nombre)}`,
      `Ocasión: ${this.ocasion}`,
      `Sabor: ${saborSeleccionado}`,
      `Porciones aproximadas: ${this.porciones}`,
      `Fecha deseada: ${this.fechaDeseada}`,
      `Colores: ${this.textoSeguro(this.colores)}`,
      `Decoración y diseño: ${this.textoSeguro(this.decoracion)}`,
      `Dedicatoria: ${this.textoSeguro(this.dedicatoria) || 'Sin dedicatoria'}`,
      '',
      '¿Me podrían indicar la disponibilidad y el precio estimado?',
      'Entiendo que esta solicitud no constituye una compra ni una reserva.'
    ];
    return lineas.join('\n');
  }

  enviarCotizacion(): void {
    if (!this.nombre.trim() || !this.sabor || !this.ocasion || !this.porciones ||
      !this.fechaDeseada || this.fechaDeseada < this.fechaMinima ||
      !this.colores.trim() || !this.decoracion.trim() ||
      (this.sabor === 'Otro' && !this.otroSabor.trim())) {
      return;
    }

    const url = `https://wa.me/${this.telefonoWhatsapp}?text=${encodeURIComponent(this.construirMensaje())}`;
    // La solicitud se abre en WhatsApp; no se envía a Flask ni se guarda en MySQL.
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
