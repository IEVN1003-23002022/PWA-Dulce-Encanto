from flask import Flask, jsonify, request, session

from flask_cors import CORS

from werkzeug.security import generate_password_hash, check_password_hash

from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

import mysql.connector

import os

import re
import secrets

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

load_dotenv()

app = Flask(__name__)

# Sesiones con cookies firmadas. SECRET_KEY se obtiene exclusivamente de .env.

clave_secreta = os.getenv('SECRET_KEY')

if not clave_secreta or len(clave_secreta) < 32:

    raise RuntimeError('Configura SECRET_KEY (mínimo 32 caracteres) en flask/.env')

app.config.update(

    SECRET_KEY=clave_secreta,

    SESSION_COOKIE_NAME='dulce_encanto_session',

    SESSION_COOKIE_HTTPONLY=True,

    SESSION_COOKIE_SAMESITE='Lax',

    SESSION_COOKIE_SECURE=False,  # Solo desarrollo local HTTP; usar True con HTTPS

    PERMANENT_SESSION_LIFETIME=timedelta(hours=8)

)

# Permitir cookies únicamente desde el frontend local de Angular.

CORS(app, origins=['http://localhost:4200'], supports_credentials=True)

@app.route('/api/prueba', methods=['GET'])

def prueba_conexion():

    conexion = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        return jsonify({

            'mensaje': 'Conexion exitosa con MySQL',

            'base_datos': os.getenv('DB_NAME')

        })

    except mysql.connector.Error:

        return jsonify({

            'error': 'No se pudo conectar con MySQL'

        }), 500

    finally:

        if conexion is not None and conexion.is_connected():

            conexion.close()

@app.route('/api/inventario', methods=['GET'])

def consultar_inventario():

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute("""

            SELECT

                id_inventario,

                nombre,

                cantidad_actual,

                unidad_medida

            FROM inventario

            ORDER BY nombre

        """)

        ingredientes = cursor.fetchall()

        for ingrediente in ingredientes:

            ingrediente['cantidad_actual'] = float(

                ingrediente['cantidad_actual']

            )

        return jsonify(ingredientes)

    except mysql.connector.Error:

        return jsonify({

            'error': 'No se pudo consultar el inventario'

        }), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

@app.route('/api/recetas', methods=['GET'])

def consultar_recetas():

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute("""

            SELECT

                r.id_receta,

                r.nombre AS receta,

                i.nombre AS ingrediente,

                ri.cantidad_necesaria AS cantidad,

                i.unidad_medida AS unidad

            FROM recetas r

            INNER JOIN receta_ingredientes ri

                ON r.id_receta = ri.id_receta

            INNER JOIN inventario i

                ON ri.id_inventario = i.id_inventario

            ORDER BY r.nombre, i.nombre

        """)

        resultados = cursor.fetchall()

        for fila in resultados:

            fila['cantidad'] = float(fila['cantidad'])

        return jsonify(resultados)

    except mysql.connector.Error:

        return jsonify({

            'error': 'No se pudieron consultar las recetas'

        }), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

@app.route('/api/recetas/<int:id_receta>/disponibilidad', methods=['GET'])

def verificar_disponibilidad(id_receta):

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute("""

            SELECT

                i.nombre AS ingrediente,

                i.cantidad_actual AS disponible,

                ri.cantidad_necesaria AS necesario,

                i.unidad_medida AS unidad

            FROM receta_ingredientes ri

            INNER JOIN inventario i

                ON ri.id_inventario = i.id_inventario

            WHERE ri.id_receta = %s

        """, (id_receta,))

        ingredientes = cursor.fetchall()

        if not ingredientes:

            return jsonify({

                'error': 'Receta no encontrada o sin ingredientes'

            }), 404

        suficientes = True

        for ingrediente in ingredientes:

            ingrediente['disponible'] = float(

                ingrediente['disponible']

            )

            ingrediente['necesario'] = float(

                ingrediente['necesario']

            )

            ingrediente['suficiente'] = (

                ingrediente['disponible'] >=

                ingrediente['necesario']

            )

            if not ingrediente['suficiente']:

                suficientes = False

        return jsonify({

            'id_receta': id_receta,

            'disponible': suficientes,

            'ingredientes': ingredientes

        })

    except mysql.connector.Error:

        return jsonify({

            'error': 'Error al consultar disponibilidad'

        }), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

@app.route('/api/producciones/<int:id_produccion>/iniciar', methods=['POST'])

def iniciar_produccion(id_produccion):

    # Compatibilidad con el endpoint anterior: también exige permisos de administrador.
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return jsonify({'error': 'Debes iniciar sesión'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)
        cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',
                       (id_usuario,))
        usuario = cursor.fetchone()
        if usuario is None:
            session.clear()
            return jsonify({'error': 'La sesión ya no es válida'}), 401
        if usuario['rol'] != 'administrador':
            return jsonify({'error': 'No tienes permisos de administrador'}), 403
        conexion.commit()
        conexion.start_transaction()

        # Bloquear la producción mientras se procesa

        cursor.execute("""

            SELECT id_receta, cantidad, estado,

                   inventario_descontado

            FROM producciones

            WHERE id_produccion = %s

            FOR UPDATE

        """, (id_produccion,))

        produccion = cursor.fetchone()

        if not produccion:

            conexion.rollback()

            return jsonify({

                'error': 'Producción no encontrada'

            }), 404

        if produccion['inventario_descontado']:

            conexion.rollback()

            return jsonify({

                'error': 'El inventario ya fue descontado'

            }), 409

        if produccion['estado'] != 'pendiente':

            conexion.rollback()

            return jsonify({

                'error': 'La producción no está pendiente'

            }), 409

        # Consultar los ingredientes necesarios

        cursor.execute("""

            SELECT id_inventario, cantidad_necesaria

            FROM receta_ingredientes

            WHERE id_receta = %s

            ORDER BY id_inventario

        """, (produccion['id_receta'],))

        ingredientes = cursor.fetchall()

        if not ingredientes:

            conexion.rollback()

            return jsonify({

                'error': 'La receta no tiene ingredientes'

            }), 400

        # Revisar existencias y bloquear ingredientes

        consumos = []

        for ingrediente in ingredientes:

            id_inv = ingrediente['id_inventario']

            necesario = (

                ingrediente['cantidad_necesaria']

                * produccion['cantidad']

            )

            cursor.execute("""

                SELECT nombre, cantidad_actual

                FROM inventario

                WHERE id_inventario = %s

                FOR UPDATE

            """, (id_inv,))

            existencia = cursor.fetchone()

            if not existencia or existencia['cantidad_actual'] < necesario:

                conexion.rollback()

                return jsonify({

                    'error': 'Ingredientes insuficientes',

                    'ingrediente': (

                        existencia['nombre']

                        if existencia else str(id_inv)

                    )

                }), 409

            consumos.append((id_inv, necesario))

        # Descontar y registrar cada salida

        for id_inv, necesario in consumos:

            cursor.execute("""

                UPDATE inventario

                SET cantidad_actual = cantidad_actual - %s

                WHERE id_inventario = %s

            """, (necesario, id_inv))

            cursor.execute("""

                INSERT INTO movimientos_inventario

                (id_inventario, tipo_movimiento,

                 cantidad, motivo)

                VALUES (%s, 'salida', %s, %s)

            """, (

                id_inv,

                necesario,

                f'Producción #{id_produccion}'

            ))

        # Marcar la producción como iniciada

        cursor.execute("""

            UPDATE producciones

            SET estado = 'en_preparacion',

                inventario_descontado = TRUE,

                fecha_inicio = NOW()

            WHERE id_produccion = %s

        """, (id_produccion,))

        conexion.commit()

        return jsonify({

            'mensaje': 'Producción iniciada correctamente',

            'ingredientes_descontados': len(consumos)

        })

    except mysql.connector.Error:

        if conexion is not None:

            conexion.rollback()

        return jsonify({

            'error': 'No se pudo iniciar la producción'

        }), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

@app.route('/api/productos', methods=['GET'])

def consultar_productos():

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute("""

            SELECT

                p.id_producto,

                p.nombre,

                p.descripcion,

                p.precio,

                p.imagen,

                p.disponible,

                COALESCE(s.cantidad_disponible, 0) AS stock_listo,

                c.nombre AS categoria

            FROM productos p

            INNER JOIN categorias c

                ON p.id_categoria = c.id_categoria

            LEFT JOIN stock_pasteles_listos s

                ON s.id_producto = p.id_producto

            ORDER BY p.id_producto

        """)

        productos = cursor.fetchall()

        for producto in productos:

            producto['precio'] = float(producto['precio'])
            producto['stock_listo'] = int(producto['stock_listo'])
            producto['entrega_inmediata_disponible'] = producto['stock_listo'] > 0

        return jsonify(productos)

    except mysql.connector.Error:

        return jsonify({

            'error': 'No se pudieron consultar los productos'

        }), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# STOCK DE PASTELES PREPARADOS (consulta, sin modificar ingredientes)
# El stock se descuenta únicamente cuando posteriormente implementemos
# el flujo completo de compra inmediata con transacción y bloqueo de filas.

@app.route('/api/admin/stock-pasteles-listos', methods=['GET'])
def consultar_stock_pasteles_listos_admin():
    conexion = cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        cursor.execute("""
            SELECT p.id_producto, p.nombre,
                   COALESCE(s.cantidad_disponible, 0) AS cantidad_disponible,
                   s.actualizado_en
            FROM productos p
            LEFT JOIN stock_pasteles_listos s
              ON s.id_producto = p.id_producto
            ORDER BY p.id_producto
        """)
        filas = cursor.fetchall()
        for fila in filas:
            fila['cantidad_disponible'] = int(fila['cantidad_disponible'])
            if fila['actualizado_en'] is not None:
                fila['actualizado_en'] = fila['actualizado_en'].strftime('%Y-%m-%d %H:%M:%S')
        return jsonify({'productos': filas}), 200
    except mysql.connector.Error:
        app.logger.exception('No se pudo consultar el stock de pasteles listos')
        return jsonify({'error': 'No se pudo consultar el stock de pasteles listos'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


# REGISTRO DE CLIENTES

@app.route('/api/usuarios/registro', methods=['POST'])

def registrar_cliente():

    datos = request.get_json(silent=True)

    if not isinstance(datos, dict):

        return jsonify({'error': 'Envía los datos en formato JSON'}), 400

    campos = ('nombre', 'correo', 'contrasena')

    if any(not isinstance(datos.get(campo), str) for campo in campos):

        return jsonify({

            'error': 'Nombre, correo y contraseña son obligatorios'

        }), 400

    nombre = datos['nombre'].strip()

    correo = datos['correo'].strip().lower()

    contrasena = datos['contrasena']

    telefono = datos.get('telefono')

    if not nombre or len(nombre) > 100:

        return jsonify({'error': 'El nombre debe tener entre 1 y 100 caracteres'}), 400

    if (len(correo) > 150 or

            not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', correo)):

        return jsonify({'error': 'Ingresa un correo electrónico válido'}), 400

    if len(contrasena) < 8 or len(contrasena) > 128:

        return jsonify({

            'error': 'La contraseña debe tener entre 8 y 128 caracteres'

        }), 400

    if telefono is not None:

        if not isinstance(telefono, str):

            return jsonify({'error': 'El teléfono debe ser texto'}), 400

        telefono = telefono.strip() or None

        if telefono is not None and len(telefono) > 20:

            return jsonify({'error': 'El teléfono no debe superar 20 caracteres'}), 400

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor()

        # El rol siempre se establece en el servidor.

        # Nunca se acepta un rol administrativo desde el registro público.

        contrasena_hash = generate_password_hash(contrasena)

        cursor.execute('''

            INSERT INTO usuarios (nombre, correo, contrasena, rol, telefono)

            VALUES (%s, %s, %s, 'cliente', %s)

        ''', (nombre, correo, contrasena_hash, telefono))

        conexion.commit()

        return jsonify({

            'mensaje': 'Cliente registrado correctamente',

            'id_usuario': cursor.lastrowid,

            'nombre': nombre,

            'correo': correo,

            'rol': 'cliente'

        }), 201

    except mysql.connector.IntegrityError as error:

        if conexion is not None:

            conexion.rollback()

        if error.errno == 1062:

            return jsonify({'error': 'Este correo ya está registrado'}), 409

        return jsonify({'error': 'No se pudo registrar el cliente'}), 500

    except mysql.connector.Error:

        if conexion is not None:

            conexion.rollback()

        return jsonify({'error': 'No se pudo registrar el cliente'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# VALIDACIÓN DE CREDENCIALES DE INICIO DE SESIÓN

@app.route('/api/usuarios/login', methods=['POST'])

def iniciar_sesion():

    datos = request.get_json(silent=True)

    if not isinstance(datos, dict):

        return jsonify({'error': 'Envía correo y contraseña en formato JSON'}), 400

    correo = datos.get('correo')

    contrasena = datos.get('contrasena')

    if not isinstance(correo, str) or not isinstance(contrasena, str):

        return jsonify({'error': 'Correo y contraseña son obligatorios'}), 400

    correo = correo.strip().lower()

    if not correo or not contrasena:

        return jsonify({'error': 'Correo y contraseña son obligatorios'}), 400

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute('''

            SELECT id_usuario, nombre, correo, contrasena, rol

            FROM usuarios

            WHERE correo = %s

            LIMIT 1

        ''', (correo,))

        usuario = cursor.fetchone()

        credenciales_validas = False

        if usuario:

            try:

                credenciales_validas = check_password_hash(

                    usuario['contrasena'], contrasena

                )

            except (ValueError, TypeError):

                credenciales_validas = False

        if not credenciales_validas:

            return jsonify({'error': 'Correo o contraseña incorrectos'}), 401

        # Crear una sesión firmada por Flask, sin guardar contraseñas.

        session.clear()

        session.permanent = True

        session['id_usuario'] = usuario['id_usuario']

        return jsonify({

            'mensaje': 'Credenciales correctas',

            'usuario': {

                'id_usuario': usuario['id_usuario'],

                'nombre': usuario['nombre'],

                'correo': usuario['correo'],

                'rol': usuario['rol']

            }

        }), 200

    except mysql.connector.Error:

        return jsonify({'error': 'No se pudo verificar el inicio de sesión'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# CONSULTAR QUIÉN TIENE SESIÓN INICIADA

@app.route('/api/usuarios/sesion', methods=['GET'])

def consultar_sesion():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'No hay una sesión iniciada'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute('''

            SELECT id_usuario, nombre, correo, telefono, rol

            FROM usuarios

            WHERE id_usuario = %s

            LIMIT 1

        ''', (id_usuario,))

        usuario = cursor.fetchone()

        if not usuario:

            session.clear()

            return jsonify({'error': 'Usuario no encontrado'}), 401

        return jsonify({'usuario': usuario}), 200

    except mysql.connector.Error:

        return jsonify({'error': 'No se pudo consultar la sesión'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# CERRAR SESIÓN

@app.route('/api/usuarios/logout', methods=['POST'])

def cerrar_sesion():

    session.clear()

    return jsonify({'mensaje': 'Sesión cerrada correctamente'}), 200

# REGISTRAR PEDIDO DE UN CLIENTE AUTENTICADO
# Los importes se calculan siempre con precios y promociones de MySQL.
@app.route('/api/pedidos', methods=['POST'])
def registrar_pedido():
    origen = request.headers.get('Origin')
    if origen and origen != 'http://localhost:4200':
        return jsonify({'error': 'Origen no permitido'}), 403

    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return jsonify({'error': 'Inicia sesión para realizar un pedido'}), 401

    datos = request.get_json(silent=True)
    if not isinstance(datos, dict):
        return jsonify({'error': 'Envía el pedido en formato JSON'}), 400

    fecha_texto = datos.get('fecha_entrega')
    productos = datos.get('productos')
    id_promocion = datos.get('id_promocion')
    modalidad_entrega = datos.get('modalidad_entrega', 'bajo_pedido')
    if modalidad_entrega not in ('bajo_pedido', 'inmediata'):
        return jsonify({'error': 'Modalidad de entrega no válida'}), 400

    # Pago exclusivamente simulado. No se reciben números de tarjeta ni CVV.
    # El porcentaje y el método forman parte obligatoria de todo pedido NUEVO.
    porcentaje_pago = datos.get('porcentaje_pago')
    metodo_pago = datos.get('metodo_pago')
    if (type(porcentaje_pago) is not int or
            not 30 <= porcentaje_pago <= 100):
        return jsonify({
            'error': 'Selecciona un porcentaje entero entre el 30 % y el 100 %'
        }), 400
    if modalidad_entrega == 'inmediata' and porcentaje_pago != 100:
        return jsonify({'error': 'La entrega inmediata requiere pagar el 100 %'}), 400
    if metodo_pago != 'tarjeta_simulada':
        return jsonify({'error': 'Solo se admite la tarjeta de prueba simulada'}), 400
    if any(campo in datos for campo in (
            'numero_tarjeta', 'tarjeta', 'cvv', 'cvc', 'vencimiento',
            'titular_tarjeta')):
        return jsonify({
            'error': 'No envíes datos de tarjeta al servidor; utiliza solo la simulación'
        }), 400

    # Una promoción es opcional. Se admite null/ausencia, pero no IDs falsos.
    if id_promocion is not None and (type(id_promocion) is not int or id_promocion <= 0):
        return jsonify({'error': 'Selecciona una promoción válida'}), 400

    if not isinstance(fecha_texto, str):
        return jsonify({'error': 'Indica fecha y hora de recolección'}), 400
    try:
        fecha_entrega = datetime.strptime(fecha_texto, '%Y-%m-%dT%H:%M')
    except ValueError:
        return jsonify({'error': 'Formato de fecha u hora incorrecto'}), 400

    # Validación obligatoria del horario de la pastelería (también para peticiones
    # directas a la API, no solamente desde el formulario de Angular).
    if not (8 <= fecha_entrega.hour <= 22) or (fecha_entrega.hour == 22 and fecha_entrega.minute != 0):
        return jsonify({
            'error': 'El horario de recolección es de 8:00 a. m. a 10:00 p. m.'
        }), 400
    if fecha_entrega.minute not in (0, 30):
        return jsonify({
            'error': 'Selecciona una hora de recolección en intervalos de 30 minutos'
        }), 400

    hoy_local = datetime.now(timezone(timedelta(hours=-6))).date()
    if modalidad_entrega == 'inmediata':
        # Horario local del proyecto; no permitir fechas pasadas ni más de un día.
        ahora_local = datetime.now(timezone(timedelta(hours=-6))).replace(tzinfo=None)
        if (fecha_entrega <= ahora_local or
                fecha_entrega.date() > hoy_local + timedelta(days=1)):
            return jsonify({
                'error': 'Para entrega inmediata elige una hora futura de hoy o mañana'
            }), 400
    elif fecha_entrega.date() < hoy_local + timedelta(days=7):
        return jsonify({
            'error': 'Los pedidos bajo pedido requieren al menos siete días de anticipación'
        }), 400

    if not isinstance(productos, list) or not 1 <= len(productos) <= 50:
        return jsonify({'error': 'Agrega entre 1 y 50 productos al pedido'}), 400

    cantidades = {}
    for producto in productos:
        if not isinstance(producto, dict):
            return jsonify({'error': 'Los productos del pedido no son válidos'}), 400
        id_producto = producto.get('id_producto')
        cantidad = producto.get('cantidad')
        if (type(id_producto) is not int or id_producto <= 0 or
                type(cantidad) is not int or not 1 <= cantidad <= 100):
            return jsonify({'error': 'Producto o cantidad no válida'}), 400
        cantidades[id_producto] = cantidades.get(id_producto, 0) + cantidad
        if cantidades[id_producto] > 100:
            return jsonify({'error': 'Cantidad máxima excedida'}), 400

    conexion = None
    cursor = None
    try:
        conexion = mysql.connector.connect(
            host=os.getenv('DB_HOST'),
            port=int(os.getenv('DB_PORT', '3306')),
            user=os.getenv('DB_USER'),
            password=os.getenv('DB_PASSWORD', ''),
            database=os.getenv('DB_NAME')
        )
        conexion.start_transaction()
        cursor = conexion.cursor(dictionary=True)

        cursor.execute('SELECT id_usuario FROM usuarios WHERE id_usuario = %s',
                       (id_usuario,))
        if cursor.fetchone() is None:
            conexion.rollback()
            session.clear()
            return jsonify({'error': 'La sesión ya no es válida'}), 401

        # Precios oficiales, nunca los del navegador.
        detalles = []
        subtotal_original = Decimal('0.00')
        for id_producto in sorted(cantidades):
            cursor.execute('''
                SELECT id_producto, precio, disponible
                FROM productos WHERE id_producto = %s FOR UPDATE
            ''', (id_producto,))
            producto_bd = cursor.fetchone()
            if not producto_bd or not producto_bd['disponible']:
                conexion.rollback()
                return jsonify({
                    'error': f'El producto {id_producto} no está disponible'
                }), 409

            precio = Decimal(str(producto_bd['precio']))
            cantidad = cantidades[id_producto]
            subtotal = precio * cantidad
            subtotal_original += subtotal
            detalles.append((id_producto, cantidad, precio, subtotal))

        # Evitar desbordamientos de los DECIMAL(10,2) de MySQL.
        if subtotal_original > Decimal('99999999.99'):
            conexion.rollback()
            return jsonify({'error': 'El importe del pedido supera el máximo permitido'}), 400

        descuento_aplicado = Decimal('0.00')
        nombre_promocion = None
        if id_promocion is not None:
            cursor.execute('''
                SELECT id_promocion, nombre, tipo_descuento,
                       valor_descuento, fecha_inicio, fecha_fin, estado
                FROM promociones
                WHERE id_promocion = %s FOR UPDATE
            ''', (id_promocion,))
            promocion = cursor.fetchone()
            if (not promocion or promocion['estado'] != 'activa' or
                    promocion['fecha_inicio'] > hoy_local or
                    promocion['fecha_fin'] < hoy_local):
                conexion.rollback()
                return jsonify({
                    'error': 'La promoción ya no está vigente. Regresa al carrito.'
                }), 409

            valor = Decimal(str(promocion['valor_descuento']))
            tipo = promocion['tipo_descuento']
            if (not valor.is_finite() or valor <= 0 or
                    tipo not in ('porcentaje', 'cantidad') or
                    (tipo == 'porcentaje' and valor > 100)):
                conexion.rollback()
                return jsonify({'error': 'La promoción no tiene un descuento válido'}), 409

            descuento_bruto = (
                subtotal_original * valor / Decimal('100')
                if tipo == 'porcentaje' else valor
            )
            descuento_aplicado = min(
                subtotal_original,
                descuento_bruto.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            )
            nombre_promocion = promocion['nombre']

        total = subtotal_original - descuento_aplicado

        # El anticipo se calcula con el total definitivo de MySQL, no con
        # montos proporcionados por Angular. ROUND_HALF_UP da centavos exactos.
        monto_pagado = (
            total * Decimal(porcentaje_pago) / Decimal('100')
        ).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        saldo_pendiente = total - monto_pagado

        # Los pasteles listos son unidades físicas ya elaboradas. Se bloquean
        # en MySQL y se descuentan en la misma transacción del pago simulado.
        # Los pedidos bajo pedido NO consumen estas existencias.
        if modalidad_entrega == 'inmediata':
            for id_producto, cantidad in sorted(cantidades.items()):
                cursor.execute("""
                    SELECT cantidad_disponible
                    FROM stock_pasteles_listos
                    WHERE id_producto = %s FOR UPDATE
                """, (id_producto,))
                fila_stock = cursor.fetchone()
                disponibles = int(fila_stock['cantidad_disponible']) if fila_stock else 0
                if disponibles < cantidad:
                    conexion.rollback()
                    return jsonify({
                        'error': (f'No hay suficientes pasteles listos del producto '
                                  f'{id_producto}: disponibles {disponibles}. '
                                  'Puedes solicitarlos con siete días de anticipación.')
                    }), 409

        if modalidad_entrega == 'inmediata':
            # No crear producción ni volver a descontar ingredientes:
            # los pasteles del stock fueron elaborados previamente.
            recetas_por_producto = {}
            faltantes = []
            dias_adicionales = 0
            estado_abastecimiento = 'disponible'
            fecha_entrega_estimada = fecha_entrega
        else:
            # Las recetas se eligen siguiendo la misma regla del módulo de Producción:
            # la receta con menor id_receta para cada producto. Ningún pedido nuevo
            # se confirma sin receta e ingredientes suficientes para poder evaluarlo.
            recetas_por_producto = {}
            for id_producto in sorted(cantidades):
                cursor.execute("""
                    SELECT id_receta FROM recetas
                    WHERE id_producto = %s ORDER BY id_receta LIMIT 1
                """, (id_producto,))
                receta = cursor.fetchone()
                if receta is None:
                    conexion.rollback()
                    return jsonify({
                        'error': f'El producto {id_producto} todavía no tiene receta configurada'
                    }), 409
                recetas_por_producto[id_producto] = receta['id_receta']

            # Bloquear las existencias ANTES de calcular compromisos, de modo que
            # dos pedidos simultáneos no consideren libre el mismo inventario.
            # El bloqueo no descuenta nada: producción lo descontará al iniciarse.
            cursor.execute("""
                SELECT id_inventario, nombre, cantidad_actual
                FROM inventario ORDER BY id_inventario FOR UPDATE
            """)
            inventario = {
                fila['id_inventario']: fila for fila in cursor.fetchall()
            }

            # Ingredientes necesarios para este pedido, sumados entre todos sus pasteles.
            requerido = {}
            for id_producto, cantidad in sorted(cantidades.items()):
                id_receta = recetas_por_producto[id_producto]
                cursor.execute("""
                    SELECT id_inventario, cantidad_necesaria
                    FROM receta_ingredientes WHERE id_receta = %s
                """, (id_receta,))
                ingredientes = cursor.fetchall()
                if not ingredientes:
                    conexion.rollback()
                    return jsonify({
                        'error': f'La receta del producto {id_producto} no tiene ingredientes'
                    }), 409
                for ingrediente in ingredientes:
                    id_inv = ingrediente['id_inventario']
                    consumo = Decimal(str(ingrediente['cantidad_necesaria'])) * cantidad
                    if consumo <= 0 or id_inv not in inventario:
                        conexion.rollback()
                        return jsonify({'error': 'Hay una receta con ingredientes no válidos'}), 409
                    requerido[id_inv] = requerido.get(id_inv, Decimal('0')) + consumo

            # Compromisos de pedidos YA confirmados cuyas producciones aún no han
            # descontado inventario. Incluye pedidos antiguos sin producción creada.
            # No contamos los que inventario_descontado=1: ya restaron existencias.
            cursor.execute("""
                SELECT d.id_detalle, d.id_producto, d.cantidad,
                       COALESCE(prod.id_receta, (
                           SELECT MIN(r.id_receta) FROM recetas AS r
                           WHERE r.id_producto = d.id_producto
                       )) AS id_receta
                FROM detalle_pedidos AS d
                INNER JOIN pedidos AS p ON p.id_pedido = d.id_pedido
                LEFT JOIN producciones AS prod ON prod.id_detalle = d.id_detalle
                WHERE p.estado = 'confirmado'
                  AND COALESCE(p.observaciones, '') NOT LIKE 'VENTA INMEDIATA (%'
                  AND (prod.id_produccion IS NULL OR prod.inventario_descontado = 0)
                ORDER BY d.id_detalle
            """)
            comprometidos = {}
            for detalle_anterior in cursor.fetchall():
                if detalle_anterior['id_receta'] is None:
                    continue
                cursor.execute("""
                    SELECT id_inventario, cantidad_necesaria
                    FROM receta_ingredientes WHERE id_receta = %s
                """, (detalle_anterior['id_receta'],))
                for ingrediente in cursor.fetchall():
                    id_inv = ingrediente['id_inventario']
                    consumo = (Decimal(str(ingrediente['cantidad_necesaria']))
                               * int(detalle_anterior['cantidad']))
                    comprometidos[id_inv] = (comprometidos.get(id_inv, Decimal('0'))
                                              + consumo)

            faltantes = []
            for id_inv, necesario in sorted(requerido.items()):
                existencia = Decimal(str(inventario[id_inv]['cantidad_actual']))
                libre = max(Decimal('0'), existencia - comprometidos.get(id_inv, Decimal('0')))
                if libre < necesario:
                    faltantes.append(inventario[id_inv]['nombre'])

            # Simulación académica: retraso fijo para este pedido, aleatorio 1..3.
            # No es una promesa real de suministro de proveedores.
            dias_adicionales = 1 + secrets.randbelow(3) if faltantes else 0
            estado_abastecimiento = (
                'pendiente_abastecimiento' if faltantes else 'disponible'
            )
            fecha_entrega_estimada = fecha_entrega + timedelta(days=dias_adicionales)

        cursor.execute("""
            INSERT INTO pedidos
                (id_usuario, id_promocion, fecha_entrega, estado,
                 estado_abastecimiento, dias_adicionales, fecha_entrega_estimada,
                 total, subtotal_original, descuento_aplicado, observaciones)
            VALUES (%s, %s, %s, 'confirmado', %s, %s, %s, %s, %s, %s, %s)
        """, (id_usuario, id_promocion, fecha_entrega,
              estado_abastecimiento, dias_adicionales, fecha_entrega_estimada,
              total, subtotal_original, descuento_aplicado,
              'VENTA INMEDIATA (stock de pasteles preparados)' if modalidad_entrega == 'inmediata'
              else 'ELABORACION BAJO PEDIDO'))
        id_pedido = cursor.lastrowid

        # Registrar automáticamente una producción pendiente por cada detalle.
        # No se descuenta inventario hasta que admin inicie esa producción.
        for id_producto, cantidad, precio, subtotal in detalles:
            cursor.execute("""
                INSERT INTO detalle_pedidos
                    (id_pedido, id_producto, cantidad, precio_unitario, subtotal)
                VALUES (%s, %s, %s, %s, %s)
            """, (id_pedido, id_producto, cantidad, precio, subtotal))
            id_detalle = cursor.lastrowid
            if modalidad_entrega != 'inmediata':
                cursor.execute("""
                    INSERT INTO producciones
                    (id_detalle, id_receta, cantidad, estado, inventario_descontado)
                VALUES (%s, %s, %s, 'pendiente', 0)
                """, (id_detalle, recetas_por_producto[id_producto], cantidad))

        if modalidad_entrega == 'inmediata':
            for id_producto, cantidad in sorted(cantidades.items()):
                cursor.execute("""
                    UPDATE stock_pasteles_listos
                    SET cantidad_disponible = cantidad_disponible - %s
                    WHERE id_producto = %s AND cantidad_disponible >= %s
                """, (cantidad, id_producto, cantidad))
                if cursor.rowcount != 1:
                    conexion.rollback()
                    return jsonify({'error': 'Las existencias cambiaron. Actualiza tu carrito.'}), 409

        # El pago simulado y el pedido se guardan en la MISMA transacción.
        # Si falla cualquiera de estos INSERT, MySQL revierte todo el pedido.
        # No se almacena PAN, CVV, vencimiento ni titular de la tarjeta.
        id_pago = None
        if monto_pagado > Decimal('0.00'):
            tipo_pago = 'liquidacion' if porcentaje_pago == 100 else 'anticipo'
            referencia_pago = 'SIM-TAR-' + secrets.token_hex(8).upper()
            cursor.execute("""
                INSERT INTO pagos
                    (id_pedido, monto, metodo, tipo, estado, referencia)
                VALUES (%s, %s, 'tarjeta', %s, 'confirmado', %s)
            """, (id_pedido, monto_pagado, tipo_pago, referencia_pago))
            id_pago = cursor.lastrowid

        conexion.commit()
        return jsonify({
            'mensaje': (
                'Pedido confirmado automáticamente; abastecimiento pendiente'
                if faltantes else ('Venta inmediata confirmada' if modalidad_entrega == 'inmediata' else 'Pedido confirmado automáticamente')
            ),
            'id_pedido': id_pedido,
            'estado': 'confirmado',
            'modalidad_entrega': modalidad_entrega,
            'estado_abastecimiento': estado_abastecimiento,
            'dias_adicionales': dias_adicionales,
            'fecha_entrega_estimada': fecha_entrega_estimada.strftime('%Y-%m-%d %H:%M:%S'),
            'ingredientes_faltantes': faltantes,
            'subtotal_original': float(subtotal_original),
            'descuento_aplicado': float(descuento_aplicado),
            'id_promocion': id_promocion,
            'nombre_promocion': nombre_promocion,
            'total': float(total),
            'monto_pagado': float(monto_pagado),
            'saldo_pendiente': float(saldo_pendiente),
            'porcentaje_pago': porcentaje_pago,
            'id_pago': id_pago,
            'estado_pago': 'liquidado' if saldo_pendiente == 0 else 'parcial',
            'fecha_entrega': fecha_entrega.strftime('%Y-%m-%d %H:%M:%S')
        }), 201

    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al registrar un pedido')
        return jsonify({'error': 'No se pudo registrar el pedido'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()

# HISTORIAL DE PEDIDOS DEL CLIENTE AUTENTICADO

@app.route('/api/pedidos/mis-pedidos', methods=['GET'])

def consultar_mis_pedidos():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Inicia sesión para consultar tus pedidos'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        # La identidad del cliente proviene de la sesión, nunca de la URL.

        cursor.execute('''

            SELECT pe.id_pedido, pe.fecha_pedido, pe.fecha_entrega,

                   pe.estado, pe.total, pe.observaciones,
                   pe.estado_abastecimiento, pe.dias_adicionales,
                   pe.fecha_entrega_estimada,

                   u.nombre AS nombre_cliente,

                   u.correo AS correo_cliente,

                   u.telefono AS telefono_cliente,

                   pe.id_promocion, pe.subtotal_original,

                   pe.descuento_aplicado,

                   promo.nombre AS nombre_promocion,

                   promo.tipo_descuento, promo.valor_descuento

            FROM pedidos AS pe

            INNER JOIN usuarios AS u ON u.id_usuario = pe.id_usuario

            LEFT JOIN promociones AS promo ON promo.id_promocion = pe.id_promocion

            WHERE pe.id_usuario = %s

            ORDER BY pe.fecha_pedido DESC, pe.id_pedido DESC

        ''', (id_usuario,))

        pedidos = cursor.fetchall()

        if not pedidos:

            return jsonify([]), 200

        # Todos los detalles de los pedidos de este cliente, sin consultas por pedido.

        ids = [pedido['id_pedido'] for pedido in pedidos]

        marcadores = ', '.join(['%s'] * len(ids))

        cursor.execute(f'''

            SELECT d.id_pedido, d.id_producto,

                   p.nombre AS nombre_producto,

                   d.cantidad, d.precio_unitario, d.subtotal

            FROM detalle_pedidos d

            INNER JOIN pedidos pe ON pe.id_pedido = d.id_pedido

            INNER JOIN productos p ON p.id_producto = d.id_producto

            WHERE pe.id_usuario = %s AND pe.id_pedido IN ({marcadores})

            ORDER BY d.id_pedido DESC, d.id_detalle ASC

        ''', (id_usuario, *ids))

        detalles = cursor.fetchall()

        detalles_por_pedido = {id_pedido: [] for id_pedido in ids}

        for detalle in detalles:

            id_pedido = detalle.pop('id_pedido')

            detalle['precio_unitario'] = float(detalle['precio_unitario'])

            detalle['subtotal'] = float(detalle['subtotal'])

            detalles_por_pedido[id_pedido].append(detalle)

        # Disponibilidad real para opinar: todos los detalles del pedido
        # necesitan una producción terminada con inventario descontado.
        # Se comprueba por cada detalle para excluir los pedidos sin producción.
        cursor.execute(f'''
            SELECT d.id_pedido,
                   COUNT(DISTINCT d.id_detalle) AS total_detalles,
                   COUNT(DISTINCT CASE
                       WHEN prod.estado = 'terminado'
                        AND prod.inventario_descontado = 1
                       THEN d.id_detalle END) AS detalles_terminados
            FROM detalle_pedidos AS d
            INNER JOIN pedidos AS pe ON pe.id_pedido = d.id_pedido
            LEFT JOIN producciones AS prod ON prod.id_detalle = d.id_detalle
            WHERE pe.id_usuario = %s AND d.id_pedido IN ({marcadores})
            GROUP BY d.id_pedido
        ''', (id_usuario, *ids))
        condiciones_por_pedido = {
            fila['id_pedido']: fila for fila in cursor.fetchall()
        }

        # Opinión del cliente sobre cada pedido; también se devuelven las ocultas
        # al autor para impedir que publique una segunda opinión.
        cursor.execute(f'''
            SELECT o.id_opinion, o.id_pedido, o.calificacion,
                   o.comentario, o.fecha_opinion, o.estado
            FROM opiniones AS o
            INNER JOIN pedidos AS pe ON pe.id_pedido = o.id_pedido
            WHERE o.id_usuario = %s AND pe.id_usuario = %s
              AND o.id_pedido IN ({marcadores})
            ORDER BY o.id_opinion ASC
        ''', (id_usuario, id_usuario, *ids))
        opiniones_por_pedido = {}
        for opinion in cursor.fetchall():
            id_opinion_pedido = opinion.pop('id_pedido')
            opinion['calificacion'] = int(opinion['calificacion'])
            fecha = opinion['fecha_opinion']
            opinion['fecha_opinion'] = (
                fecha.strftime('%Y-%m-%d %H:%M:%S') if fecha else None
            )
            opiniones_por_pedido.setdefault(id_opinion_pedido, opinion)

        # Movimientos exclusivamente de los pedidos del cliente autenticado.
        # Se consultan todos los estados para conservar el historial.
        cursor.execute(f'''
            SELECT pa.id_pago, pa.id_pedido, pa.fecha_pago, pa.monto,
                   pa.metodo, pa.tipo, pa.estado, pa.referencia
            FROM pagos AS pa
            INNER JOIN pedidos AS pe ON pe.id_pedido = pa.id_pedido
            WHERE pe.id_usuario = %s AND pe.id_pedido IN ({marcadores})
            ORDER BY pa.fecha_pago DESC, pa.id_pago DESC
        ''', (id_usuario, *ids))
        pagos_por_pedido = {id_pedido: [] for id_pedido in ids}
        pagado_por_pedido = {id_pedido: Decimal('0.00') for id_pedido in ids}
        for pago in cursor.fetchall():
            id_pago_pedido = pago.pop('id_pedido')
            monto = Decimal(str(pago['monto']))
            if pago['estado'] == 'confirmado':
                pagado_por_pedido[id_pago_pedido] += monto
            pago['monto'] = float(monto)
            fecha = pago['fecha_pago']
            pago['fecha_pago'] = fecha.strftime('%Y-%m-%d %H:%M:%S') if fecha else None
            pagos_por_pedido[id_pago_pedido].append(pago)

        for pedido in pedidos:

            pedido['fecha_pedido'] = pedido['fecha_pedido'].strftime('%Y-%m-%d %H:%M:%S')

            pedido['fecha_entrega'] = pedido['fecha_entrega'].strftime('%Y-%m-%d %H:%M:%S')

            fecha_estimada = pedido['fecha_entrega_estimada']
            pedido['fecha_entrega_estimada'] = (
                fecha_estimada.strftime('%Y-%m-%d %H:%M:%S')
                if fecha_estimada else None
            )

            pedido['total'] = float(pedido['total'])

            pedido['subtotal_original'] = float(
                pedido['subtotal_original']
                if pedido['subtotal_original'] is not None else pedido['total']
            )

            pedido['descuento_aplicado'] = float(pedido['descuento_aplicado'] or 0)

            if pedido['valor_descuento'] is not None:
                pedido['valor_descuento'] = float(pedido['valor_descuento'])

            # Un pago pendiente o rechazado nunca reduce el saldo.
            total_decimal = Decimal(str(pedido['total']))
            confirmado = pagado_por_pedido[pedido['id_pedido']]
            saldo = max(Decimal('0.00'), total_decimal - confirmado)
            anticipo = (total_decimal * Decimal('0.30')).quantize(
                Decimal('0.01'), rounding=ROUND_HALF_UP
            )
            pedido['pagos'] = pagos_por_pedido[pedido['id_pedido']]
            pedido['total_pagado'] = float(confirmado)
            pedido['saldo_pendiente'] = float(saldo)
            pedido['anticipo_requerido'] = float(anticipo)
            pedido['estado_pago'] = (
                'liquidado' if saldo == 0 else
                'parcial' if confirmado > 0 else 'sin_pagos'
            )

            pedido['productos'] = detalles_por_pedido[pedido['id_pedido']]
            condiciones = condiciones_por_pedido.get(pedido['id_pedido'])
            opinion = opiniones_por_pedido.get(pedido['id_pedido'])
            terminado = (
                condiciones is not None
                and int(condiciones['total_detalles']) > 0
                and int(condiciones['total_detalles']) == int(condiciones['detalles_terminados'])
            )
            pedido['opinion'] = opinion
            pedido['puede_opinar'] = bool(
                pedido['estado'] == 'confirmado' and terminado and opinion is None
            )

        return jsonify(pedidos), 200

    except mysql.connector.Error:

        app.logger.exception('Error al consultar el historial de pedidos')

        return jsonify({'error': 'No se pudieron consultar tus pedidos'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()



# LIQUIDACIÓN SIMULADA DEL SALDO POR EL PROPIO CLIENTE
# No se reciben datos de tarjeta; Angular valida solamente una tarjeta ficticia.
@app.route('/api/pedidos/<int:id_pedido>/pagar-saldo', methods=['POST'])
def pagar_saldo_cliente(id_pedido):
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return jsonify({'error': 'Inicia sesión para liquidar tu pedido'}), 401

    origen = request.headers.get('Origin')
    if origen and origen != 'http://localhost:4200':
        return jsonify({'error': 'Origen no permitido'}), 403

    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or datos.get('metodo_pago') != 'tarjeta_simulada':
        return jsonify({'error': 'Selecciona la tarjeta simulada de prueba'}), 400
    # Evitar la transmisión accidental de información bancaria, incluso ficticia.
    campos_sensibles = (
        'numero_tarjeta', 'tarjeta', 'cvv', 'cvc', 'vencimiento',
        'titular_tarjeta', 'numero', 'card_number'
    )
    if any(campo in datos for campo in campos_sensibles):
        return jsonify({'error': 'Los datos de tarjeta no deben enviarse al servidor'}), 400
    # El importe no lo decide el navegador: siempre es el saldo exacto de MySQL.
    if any(campo in datos for campo in ('monto', 'importe', 'total', 'id_usuario')):
        return jsonify({'error': 'El saldo se calcula automáticamente en el servidor'}), 400

    conexion = None
    cursor = None
    try:
        conexion = _conexion_pagos()
        conexion.start_transaction()
        cursor = conexion.cursor(dictionary=True)

        cursor.execute('''
            SELECT id_usuario, rol FROM usuarios WHERE id_usuario = %s LIMIT 1
        ''', (id_usuario,))
        usuario = cursor.fetchone()
        if usuario is None:
            conexion.rollback()
            session.clear()
            return jsonify({'error': 'Tu sesión ya no es válida'}), 401
        if usuario['rol'] != 'cliente':
            conexion.rollback()
            return jsonify({'error': 'Solo un cliente puede pagar sus propios pedidos'}), 403

        # Bloqueamos el pedido ANTES de sus pagos; es el mismo orden que
        # los otros endpoints, evitando liquidaciones simultáneas duplicadas.
        cursor.execute('''
            SELECT id_pedido, id_usuario, estado, total
            FROM pedidos WHERE id_pedido = %s FOR UPDATE
        ''', (id_pedido,))
        pedido = cursor.fetchone()
        if pedido is None or int(pedido['id_usuario']) != int(id_usuario):
            conexion.rollback()
            return jsonify({'error': 'No se encontró un pedido de tu cuenta'}), 404
        if pedido['estado'] != 'confirmado':
            conexion.rollback()
            return jsonify({'error': 'Solo se pueden liquidar pedidos confirmados'}), 409

        cursor.execute('''
            SELECT monto, estado FROM pagos WHERE id_pedido = %s FOR UPDATE
        ''', (id_pedido,))
        movimientos = cursor.fetchall()
        pagado = sum(
            (Decimal(str(p['monto'])) for p in movimientos
             if p['estado'] == 'confirmado'),
            Decimal('0.00')
        )
        if any(p['estado'] == 'pendiente' for p in movimientos):
            conexion.rollback()
            return jsonify({
                'error': 'Hay un pago anterior en revisión; no es posible liquidar todavía'
            }), 409

        total = Decimal(str(pedido['total']))
        saldo = (total - pagado).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        if saldo <= Decimal('0.00'):
            conexion.rollback()
            return jsonify({'error': 'Este pedido ya está liquidado'}), 409
        # El anticipo del 30 % se exige al crear el pedido. Se permite aquí
        # liquidar pedidos históricos válidos que aún tengan saldo.
        if saldo > Decimal('99999999.99'):
            conexion.rollback()
            return jsonify({'error': 'El saldo excede el máximo permitido'}), 409

        referencia = 'SIM-TAR-' + secrets.token_hex(8).upper()
        cursor.execute('''
            INSERT INTO pagos (id_pedido, monto, metodo, tipo, estado, referencia)
            VALUES (%s, %s, 'tarjeta', 'liquidacion', 'confirmado', %s)
        ''', (id_pedido, saldo, referencia))
        id_pago = cursor.lastrowid
        conexion.commit()
        return jsonify({
            'mensaje': 'Saldo liquidado con tarjeta simulada',
            'id_pedido': id_pedido,
            'id_pago': id_pago,
            'monto_pagado': float(saldo),
            'total_pagado': float(total),
            'saldo_pendiente': 0.0,
            'estado_pago': 'liquidado',
            'estado': 'confirmado',
            'referencia': referencia
        }), 201
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al liquidar saldo simulado del cliente')
        return jsonify({'error': 'No se pudo registrar la liquidación simulada'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


# OPINIÓN DEL CLIENTE SOBRE UN PEDIDO YA PRODUCIDO
@app.route('/api/pedidos/<int:id_pedido>/opinion', methods=['POST'])
def registrar_opinion_pedido(id_pedido):
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return jsonify({'error': 'Inicia sesión para calificar tu pedido'}), 401

    datos = request.get_json(silent=True)
    if not isinstance(datos, dict):
        return jsonify({'error': 'Envía la opinión en formato JSON'}), 400

    calificacion = datos.get('calificacion')
    comentario = datos.get('comentario')
    if type(calificacion) is not int or not 1 <= calificacion <= 5:
        return jsonify({'error': 'Selecciona de 1 a 5 estrellas'}), 400
    if not isinstance(comentario, str) or not 1 <= len(comentario.strip()) <= 1000:
        return jsonify({'error': 'Escribe un comentario de 1 a 1000 caracteres'}), 400
    comentario = comentario.strip()

    conexion = None
    cursor = None
    try:
        conexion = mysql.connector.connect(
            host=os.getenv('DB_HOST'),
            port=int(os.getenv('DB_PORT', '3306')),
            user=os.getenv('DB_USER'),
            password=os.getenv('DB_PASSWORD', ''),
            database=os.getenv('DB_NAME')
        )
        conexion.start_transaction()
        cursor = conexion.cursor(dictionary=True)

        cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',
                       (id_usuario,))
        usuario = cursor.fetchone()
        if usuario is None:
            conexion.rollback()
            session.clear()
            return jsonify({'error': 'La sesión ya no es válida'}), 401
        if usuario['rol'] != 'cliente':
            conexion.rollback()
            return jsonify({'error': 'Solo los clientes pueden calificar sus pedidos'}), 403

        # Bloquear el pedido para serializar intentos simultáneos de opinar.
        cursor.execute('''
            SELECT id_pedido, estado FROM pedidos
            WHERE id_pedido = %s AND id_usuario = %s FOR UPDATE
        ''', (id_pedido, id_usuario))
        pedido = cursor.fetchone()
        if pedido is None:
            conexion.rollback()
            return jsonify({'error': 'El pedido no existe o no te pertenece'}), 404
        if pedido['estado'] != 'confirmado':
            conexion.rollback()
            return jsonify({'error': 'Solo puedes opinar sobre pedidos confirmados'}), 409

        cursor.execute('''
            SELECT id_opinion FROM opiniones
            WHERE id_pedido = %s AND id_usuario = %s LIMIT 1
        ''', (id_pedido, id_usuario))
        if cursor.fetchone() is not None:
            conexion.rollback()
            return jsonify({'error': 'Ya publicaste una opinión para este pedido'}), 409

        cursor.execute('''
            SELECT COUNT(DISTINCT d.id_detalle) AS total_detalles,
                   COUNT(DISTINCT CASE
                       WHEN prod.estado = 'terminado'
                        AND prod.inventario_descontado = 1
                       THEN d.id_detalle END) AS detalles_terminados
            FROM detalle_pedidos AS d
            LEFT JOIN producciones AS prod ON prod.id_detalle = d.id_detalle
            WHERE d.id_pedido = %s
        ''', (id_pedido,))
        produccion = cursor.fetchone()
        if (not produccion or int(produccion['total_detalles']) == 0 or
                int(produccion['total_detalles']) != int(produccion['detalles_terminados'])):
            conexion.rollback()
            return jsonify({
                'error': 'Podrás calificar cuando toda la producción del pedido esté terminada'
            }), 409

        cursor.execute('''
            INSERT INTO opiniones (id_usuario, id_pedido, calificacion, comentario, estado)
            VALUES (%s, %s, %s, %s, 'visible')
        ''', (id_usuario, id_pedido, calificacion, comentario))
        id_opinion = cursor.lastrowid
        conexion.commit()
        return jsonify({
            'mensaje': 'Tu opinión se registró correctamente',
            'id_opinion': id_opinion,
            'id_pedido': id_pedido
        }), 201

    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al registrar opinión del cliente')
        return jsonify({'error': 'No se pudo registrar la opinión'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()

# CONSULTAR TODOS LOS PEDIDOS: SOLO ADMINISTRADORES

@app.route('/api/admin/pedidos', methods=['GET'])

def consultar_pedidos_admin():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        # Nunca confiar en el rol mostrado por Angular: verificar en MySQL.

        cursor.execute('''

            SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1

        ''', (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        cursor.execute('''

            SELECT pe.id_pedido, pe.id_usuario, u.nombre AS nombre_cliente,

                   u.correo AS correo_cliente, pe.fecha_pedido,

                   pe.fecha_entrega, pe.estado, pe.total, pe.observaciones,
                   pe.estado_abastecimiento, pe.dias_adicionales,
                   pe.fecha_entrega_estimada,

                   pe.id_promocion, pe.subtotal_original, pe.descuento_aplicado,

                   promo.nombre AS nombre_promocion,

                   promo.tipo_descuento, promo.valor_descuento

            FROM pedidos pe

            INNER JOIN usuarios u ON u.id_usuario = pe.id_usuario

            LEFT JOIN promociones promo ON promo.id_promocion = pe.id_promocion

            ORDER BY pe.fecha_pedido DESC, pe.id_pedido DESC

        ''')

        pedidos = cursor.fetchall()

        if not pedidos:

            return jsonify([]), 200

        ids = [pedido['id_pedido'] for pedido in pedidos]

        marcadores = ', '.join(['%s'] * len(ids))

        cursor.execute(f'''

            SELECT d.id_pedido, d.id_producto, p.nombre AS nombre_producto,

                   d.cantidad, d.precio_unitario, d.subtotal

            FROM detalle_pedidos d

            INNER JOIN productos p ON p.id_producto = d.id_producto

            WHERE d.id_pedido IN ({marcadores})

            ORDER BY d.id_pedido DESC, d.id_detalle ASC

        ''', tuple(ids))

        detalles = cursor.fetchall()

        detalles_por_pedido = {id_pedido: [] for id_pedido in ids}

        for detalle in detalles:

            id_pedido = detalle.pop('id_pedido')

            detalle['precio_unitario'] = float(detalle['precio_unitario'])

            detalle['subtotal'] = float(detalle['subtotal'])

            detalles_por_pedido[id_pedido].append(detalle)

        for pedido in pedidos:

            pedido['fecha_pedido'] = pedido['fecha_pedido'].strftime('%Y-%m-%d %H:%M:%S')

            pedido['fecha_entrega'] = pedido['fecha_entrega'].strftime('%Y-%m-%d %H:%M:%S')

            fecha_estimada = pedido['fecha_entrega_estimada']
            pedido['fecha_entrega_estimada'] = (
                fecha_estimada.strftime('%Y-%m-%d %H:%M:%S')
                if fecha_estimada else None
            )

            pedido['total'] = float(pedido['total'])

            pedido['subtotal_original'] = float(
                pedido['subtotal_original'] if pedido['subtotal_original'] is not None
                else pedido['total']
            )
            pedido['descuento_aplicado'] = float(pedido['descuento_aplicado'] or 0)
            if pedido['valor_descuento'] is not None:
                pedido['valor_descuento'] = float(pedido['valor_descuento'])

            pedido['productos'] = detalles_por_pedido[pedido['id_pedido']]

        return jsonify(pedidos), 200

    except mysql.connector.Error:

        app.logger.exception('Error al consultar pedidos administrativos')

        return jsonify({'error': 'No se pudieron consultar los pedidos'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# ACTUALIZAR ESTADO DE UN PEDIDO: SOLO ADMINISTRADORES

@app.route('/api/admin/pedidos/<int:id_pedido>/estado', methods=['PATCH'])

def actualizar_estado_pedido_admin(id_pedido):

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    # Solo se pueden confirmar o cancelar solicitudes todavía pendientes.

    datos = request.get_json(silent=True)

    if not isinstance(datos, dict) or datos.get('estado') not in ('confirmado', 'cancelado'):

        return jsonify({'error': 'El estado debe ser confirmado o cancelado'}), 400

    nuevo_estado = datos['estado']

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        conexion.start_transaction()

        cursor = conexion.cursor(dictionary=True)

        # Comprobar permisos en la base de datos, no en Angular.

        cursor.execute('''

            SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1

        ''', (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            conexion.rollback()

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            conexion.rollback()

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        # Bloquear la fila para impedir modificaciones simultáneas.

        cursor.execute('''

            SELECT estado FROM pedidos WHERE id_pedido = %s FOR UPDATE

        ''', (id_pedido,))

        pedido = cursor.fetchone()

        if pedido is None:

            conexion.rollback()

            return jsonify({'error': 'El pedido no existe'}), 404

        if pedido['estado'] != 'pendiente':

            conexion.rollback()

            return jsonify({

                'error': 'Solo se pueden confirmar o cancelar pedidos pendientes',

                'estado_actual': pedido['estado']

            }), 409

        cursor.execute('''

            UPDATE pedidos SET estado = %s WHERE id_pedido = %s

        ''', (nuevo_estado, id_pedido))

        conexion.commit()

        return jsonify({

            'mensaje': 'Estado del pedido actualizado correctamente',

            'id_pedido': id_pedido,

            'estado': nuevo_estado

        }), 200

    except mysql.connector.Error:

        if conexion is not None:

            conexion.rollback()

        app.logger.exception('Error al actualizar estado del pedido')

        return jsonify({'error': 'No se pudo actualizar el pedido'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# CONSULTAR CLIENTES Y SUS PEDIDOS: SOLO ADMINISTRADORES

@app.route('/api/admin/clientes', methods=['GET'])

def consultar_clientes_admin():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        # Comprobar permisos en MySQL, no confiar en el rol de Angular.

        cursor.execute('''SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1''', (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        # Compatibilidad con esquemas que todavía no incluyen fecha_registro.

        cursor.execute("SHOW COLUMNS FROM usuarios LIKE 'fecha_registro'")

        columna_fecha = cursor.fetchone()

        campo_fecha = 'u.fecha_registro' if columna_fecha else 'NULL'

        # LEFT JOIN incluye también clientes que aún no han realizado pedidos.

        # SUM representa importes solicitados, no pagos efectivamente cobrados.

        cursor.execute(f'''

            SELECT

                u.id_usuario,

                u.nombre,

                u.correo,

                u.telefono,

                {campo_fecha} AS fecha_registro,

                COUNT(pe.id_pedido) AS cantidad_pedidos,

                COALESCE(SUM(pe.total), 0) AS total_compras

            FROM usuarios AS u

            LEFT JOIN pedidos AS pe ON pe.id_usuario = u.id_usuario

            WHERE u.rol = 'cliente'

            GROUP BY u.id_usuario, u.nombre, u.correo, u.telefono, {campo_fecha}

            ORDER BY u.id_usuario ASC

        ''')

        clientes = cursor.fetchall()

        for cliente in clientes:

            fecha = cliente['fecha_registro']

            cliente['fecha_registro'] = (

                fecha.strftime('%Y-%m-%d %H:%M:%S') if fecha else 'No disponible'

            )

            cliente['cantidad_pedidos'] = int(cliente['cantidad_pedidos'])

            cliente['total_compras'] = float(cliente['total_compras'])

        return jsonify(clientes), 200

    except mysql.connector.Error:

        app.logger.exception('Error al consultar clientes administrativos')

        return jsonify({'error': 'No se pudieron consultar los clientes'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# CONSULTAR INVENTARIO: SOLO ADMINISTRADORES

@app.route('/api/admin/inventario', methods=['GET'])

def consultar_inventario_admin():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        # Verificar el rol actual directamente en MySQL.

        cursor.execute('''SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1''',

                       (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        cursor.execute('''

            SELECT id_inventario, nombre, cantidad_actual, unidad_medida

            FROM inventario

            ORDER BY nombre

        ''')

        ingredientes = cursor.fetchall()

        for ingrediente in ingredientes:

            ingrediente['cantidad_actual'] = float(ingrediente['cantidad_actual'])

        return jsonify(ingredientes), 200

    except mysql.connector.Error:

        app.logger.exception('Error al consultar inventario administrativo')

        return jsonify({'error': 'No se pudo consultar el inventario'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# HISTORIAL DE MOVIMIENTOS DE INVENTARIO: SOLO ADMINISTRADORES

@app.route('/api/admin/inventario/movimientos', methods=['GET'])

def consultar_movimientos_inventario_admin():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',

                       (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        cursor.execute('''

            SELECT m.id_movimiento, m.id_inventario,

                   i.nombre AS nombre_ingrediente,

                   i.unidad_medida, m.tipo_movimiento,

                   m.cantidad, m.motivo, m.fecha_movimiento

            FROM movimientos_inventario AS m

            INNER JOIN inventario AS i ON i.id_inventario = m.id_inventario

            ORDER BY m.fecha_movimiento DESC, m.id_movimiento DESC

        ''')

        movimientos = cursor.fetchall()

        for movimiento in movimientos:

            movimiento['cantidad'] = float(movimiento['cantidad'])

            fecha = movimiento['fecha_movimiento']

            movimiento['fecha_movimiento'] = (

                fecha.strftime('%Y-%m-%d %H:%M:%S') if fecha else ''

            )

        return jsonify(movimientos), 200

    except mysql.connector.Error:

        app.logger.exception('Error al consultar movimientos de inventario')

        return jsonify({'error': 'No se pudo consultar el historial de movimientos'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# REGISTRAR ENTRADA O SALIDA DE INVENTARIO: SOLO ADMINISTRADORES

@app.route('/api/admin/inventario/movimientos', methods=['POST'])

def registrar_movimiento_inventario_admin():

    origen = request.headers.get('Origin')

    if origen and origen != 'http://localhost:4200':

        return jsonify({'error': 'Origen no permitido'}), 403

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    datos = request.get_json(silent=True)

    if not isinstance(datos, dict):

        return jsonify({'error': 'Envía el movimiento en formato JSON'}), 400

    id_inventario = datos.get('id_inventario')

    tipo = datos.get('tipo_movimiento')

    motivo = datos.get('motivo')

    valor_cantidad = datos.get('cantidad')

    if type(id_inventario) is not int or id_inventario <= 0:

        return jsonify({'error': 'Selecciona un ingrediente válido'}), 400

    if tipo not in ('entrada', 'salida'):

        return jsonify({'error': 'Selecciona entrada o salida'}), 400

    if not isinstance(motivo, str) or not 1 <= len(motivo.strip()) <= 255:

        return jsonify({'error': 'El motivo debe tener entre 1 y 255 caracteres'}), 400

    if type(valor_cantidad) not in (int, float, str):

        return jsonify({'error': 'Cantidad inválida'}), 400

    try:

        cantidad = Decimal(str(valor_cantidad))

    except (InvalidOperation, ValueError):

        return jsonify({'error': 'Cantidad inválida'}), 400

    if (not cantidad.is_finite() or cantidad <= 0 or

            cantidad > Decimal('99999999.99') or

            cantidad.as_tuple().exponent < -2 and

            cantidad != cantidad.quantize(Decimal('0.01'))):

        return jsonify({'error': 'La cantidad debe ser positiva y tener máximo dos decimales'}), 400

    cantidad = cantidad.quantize(Decimal('0.01'))

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        conexion.start_transaction()

        cursor = conexion.cursor(dictionary=True)

        cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',

                       (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            conexion.rollback()

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            conexion.rollback()

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        # Se bloquea la fila mientras se valida y cambia la existencia.

        cursor.execute('''

            SELECT id_inventario, nombre, cantidad_actual

            FROM inventario WHERE id_inventario = %s FOR UPDATE

        ''', (id_inventario,))

        ingrediente = cursor.fetchone()

        if ingrediente is None:

            conexion.rollback()

            return jsonify({'error': 'El ingrediente no existe'}), 404

        actual = Decimal(str(ingrediente['cantidad_actual']))

        nuevo = actual + cantidad if tipo == 'entrada' else actual - cantidad

        if nuevo < 0:

            conexion.rollback()

            return jsonify({'error': 'No hay suficientes existencias para esa salida'}), 409

        if nuevo > Decimal('99999999.99'):

            conexion.rollback()

            return jsonify({'error': 'La nueva existencia supera el máximo permitido'}), 409

        cursor.execute('''

            UPDATE inventario SET cantidad_actual = %s

            WHERE id_inventario = %s

        ''', (nuevo, id_inventario))

        cursor.execute('''

            INSERT INTO movimientos_inventario

                (id_inventario, tipo_movimiento, cantidad, motivo)

            VALUES (%s, %s, %s, %s)

        ''', (id_inventario, tipo, cantidad, motivo.strip()))

        id_movimiento = cursor.lastrowid

        conexion.commit()

        return jsonify({

            'mensaje': 'Movimiento registrado correctamente',

            'id_movimiento': id_movimiento,

            'id_inventario': id_inventario,

            'cantidad_actual': float(nuevo)

        }), 201

    except mysql.connector.Error:

        if conexion is not None:

            conexion.rollback()

        app.logger.exception('Error al registrar movimiento de inventario')

        return jsonify({'error': 'No se pudo registrar el movimiento'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# CONSULTAR PROVEEDORES Y SUS INGREDIENTES: SOLO ADMINISTRADORES

@app.route('/api/admin/proveedores', methods=['GET'])

def consultar_proveedores_admin():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return jsonify({'error': 'Debes iniciar sesión'}), 401

    conexion = None

    cursor = None

    try:

        conexion = mysql.connector.connect(

            host=os.getenv('DB_HOST'),

            port=int(os.getenv('DB_PORT', '3306')),

            user=os.getenv('DB_USER'),

            password=os.getenv('DB_PASSWORD', ''),

            database=os.getenv('DB_NAME')

        )

        cursor = conexion.cursor(dictionary=True)

        # Verificar el rol desde MySQL, no desde los datos de Angular.

        cursor.execute('''

            SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1

        ''', (id_usuario,))

        usuario = cursor.fetchone()

        if usuario is None:

            session.clear()

            return jsonify({'error': 'La sesión ya no es válida'}), 401

        if usuario['rol'] != 'administrador':

            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        cursor.execute('''

            SELECT id_proveedor, nombre, contacto, telefono, correo,

                   direccion, tipo_suministro, estado

            FROM proveedores

            ORDER BY nombre, id_proveedor

        ''')

        proveedores = cursor.fetchall()

        if not proveedores:

            return jsonify([]), 200

        # Los ingredientes se relacionan mediante inventario.id_proveedor.

        cursor.execute('''

            SELECT id_inventario, id_proveedor, nombre, unidad_medida

            FROM inventario

            WHERE id_proveedor IS NOT NULL

            ORDER BY nombre, id_inventario

        ''')

        ingredientes = cursor.fetchall()

        por_proveedor = {

            proveedor['id_proveedor']: [] for proveedor in proveedores

        }

        for ingrediente in ingredientes:

            id_proveedor = ingrediente.pop('id_proveedor')

            if id_proveedor in por_proveedor:

                por_proveedor[id_proveedor].append(ingrediente)

        for proveedor in proveedores:

            proveedor['ingredientes'] = por_proveedor[proveedor['id_proveedor']]

        return jsonify(proveedores), 200

    except mysql.connector.Error:

        app.logger.exception('Error al consultar proveedores administrativos')

        return jsonify({'error': 'No se pudieron consultar los proveedores'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

# REGISTRAR Y EDITAR PROVEEDORES: SOLO ADMINISTRADORES

# No se modifica el inventario al crear o editar un proveedor.

def _validar_datos_proveedor(datos):

    if not isinstance(datos, dict):

        return None, 'Envía un objeto con los datos del proveedor'

    longitudes = {

        'nombre': 150, 'contacto': 100, 'telefono': 20,

        'correo': 150, 'direccion': 255, 'tipo_suministro': 150

    }

    limpio = {}

    for campo, maximo in longitudes.items():

        valor = datos.get(campo)

        if valor is not None and not isinstance(valor, str):

            return None, f'El campo {campo} debe ser texto'

        valor = (valor or '').strip()

        if len(valor) > maximo:

            return None, f'El campo {campo} excede {maximo} caracteres'

        limpio[campo] = valor if valor else None

    if not limpio['nombre']:

        return None, 'El nombre del proveedor es obligatorio'

    if limpio['correo'] and not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', limpio['correo']):

        return None, 'El correo electrónico no tiene un formato válido'

    if limpio['telefono'] and not re.fullmatch(r'[0-9+() .-]{7,20}', limpio['telefono']):

        return None, 'El teléfono contiene caracteres no permitidos'

    estado = datos.get('estado', 'activo')

    if estado not in ('activo', 'inactivo'):

        return None, 'El estado debe ser activo o inactivo'

    limpio['estado'] = estado

    return limpio, None

def _conexion_proveedores_admin():

    id_usuario = session.get('id_usuario')

    if not id_usuario:

        return None, None, (jsonify({'error': 'Debes iniciar sesión'}), 401)

    conexion = mysql.connector.connect(

        host=os.getenv('DB_HOST'),

        port=int(os.getenv('DB_PORT', '3306')),

        user=os.getenv('DB_USER'),

        password=os.getenv('DB_PASSWORD', ''),

        database=os.getenv('DB_NAME')

    )

    cursor = conexion.cursor(dictionary=True)

    cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1', (id_usuario,))

    usuario = cursor.fetchone()

    if usuario is None:

        cursor.close()

        conexion.close()

        session.clear()

        return None, None, (jsonify({'error': 'La sesión ya no es válida'}), 401)

    if usuario['rol'] != 'administrador':

        cursor.close()

        conexion.close()

        return None, None, (jsonify({'error': 'No tienes permisos de administrador'}), 403)

    return conexion, cursor, None

@app.route('/api/admin/proveedores', methods=['POST'])

def registrar_proveedor_admin():

    datos, error = _validar_datos_proveedor(request.get_json(silent=True))

    if error:

        return jsonify({'error': error}), 400

    conexion = None

    cursor = None

    try:

        conexion, cursor, respuesta = _conexion_proveedores_admin()

        if respuesta is not None:

            return respuesta

        cursor.execute('''

            SELECT id_proveedor FROM proveedores

            WHERE LOWER(nombre) = LOWER(%s) LIMIT 1

        ''', (datos['nombre'],))

        if cursor.fetchone():

            return jsonify({'error': 'Ya existe un proveedor con ese nombre'}), 409

        campos = ('nombre', 'contacto', 'telefono', 'correo', 'direccion',

                  'tipo_suministro', 'estado')

        cursor.execute('''

            INSERT INTO proveedores

                (nombre, contacto, telefono, correo, direccion, tipo_suministro, estado)

            VALUES (%s, %s, %s, %s, %s, %s, %s)

        ''', tuple(datos[campo] for campo in campos))

        nuevo_id = cursor.lastrowid

        conexion.commit()

        return jsonify({'mensaje': 'Proveedor registrado correctamente',

                        'id_proveedor': nuevo_id}), 201

    except mysql.connector.Error:

        if conexion is not None:

            conexion.rollback()

        app.logger.exception('Error al registrar proveedor')

        return jsonify({'error': 'No se pudo registrar el proveedor'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()

@app.route('/api/admin/proveedores/<int:id_proveedor>', methods=['PUT'])

def editar_proveedor_admin(id_proveedor):

    datos, error = _validar_datos_proveedor(request.get_json(silent=True))

    if error:

        return jsonify({'error': error}), 400

    if id_proveedor < 1:

        return jsonify({'error': 'Identificador inválido'}), 400

    conexion = None

    cursor = None

    try:

        conexion, cursor, respuesta = _conexion_proveedores_admin()

        if respuesta is not None:

            return respuesta

        cursor.execute('SELECT id_proveedor FROM proveedores WHERE id_proveedor = %s',

                       (id_proveedor,))

        if not cursor.fetchone():

            return jsonify({'error': 'El proveedor no existe'}), 404

        cursor.execute('''

            SELECT id_proveedor FROM proveedores

            WHERE LOWER(nombre) = LOWER(%s) AND id_proveedor <> %s LIMIT 1

        ''', (datos['nombre'], id_proveedor))

        if cursor.fetchone():

            return jsonify({'error': 'Ya existe otro proveedor con ese nombre'}), 409

        campos = ('nombre', 'contacto', 'telefono', 'correo', 'direccion',

                  'tipo_suministro', 'estado')

        cursor.execute('''

            UPDATE proveedores

            SET nombre = %s, contacto = %s, telefono = %s, correo = %s,

                direccion = %s, tipo_suministro = %s, estado = %s

            WHERE id_proveedor = %s

        ''', tuple(datos[campo] for campo in campos) + (id_proveedor,))

        conexion.commit()

        return jsonify({'mensaje': 'Proveedor actualizado correctamente',

                        'id_proveedor': id_proveedor}), 200

    except mysql.connector.Error:

        if conexion is not None:

            conexion.rollback()

        app.logger.exception('Error al editar proveedor')

        return jsonify({'error': 'No se pudo actualizar el proveedor'}), 500

    finally:

        if cursor is not None:

            cursor.close()

        if conexion is not None and conexion.is_connected():

            conexion.close()


# GESTIÓN DE PRODUCCIÓN: CONSULTA, REGISTRO Y CAMBIO DE ESTADO (ADMINISTRADORES)

def _abrir_produccion_admin():
    """Devuelve conexión y cursor validados contra el rol guardado en MySQL."""
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return None, None, (jsonify({'error': 'Debes iniciar sesión'}), 401)

    conexion = mysql.connector.connect(
        host=os.getenv('DB_HOST'),
        port=int(os.getenv('DB_PORT', '3306')),
        user=os.getenv('DB_USER'),
        password=os.getenv('DB_PASSWORD', ''),
        database=os.getenv('DB_NAME')
    )
    cursor = conexion.cursor(dictionary=True)
    cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',
                   (id_usuario,))
    usuario = cursor.fetchone()
    if usuario is None:
        cursor.close()
        conexion.close()
        session.clear()
        return None, None, (jsonify({'error': 'La sesión ya no es válida'}), 401)
    if usuario['rol'] != 'administrador':
        cursor.close()
        conexion.close()
        return None, None, (jsonify({'error': 'No tienes permisos de administrador'}), 403)
    return conexion, cursor, None


def _fecha_produccion(valor):
    return valor.strftime('%Y-%m-%d %H:%M:%S') if valor else None


# EDICIÓN ADMINISTRATIVA DE INGREDIENTES DE LAS RECETAS
# Los cambios se aplican a futuras preparaciones. Para no alterar una
# producción en curso, se bloquean recetas con producciones en preparación.

def _comprobar_receta_editable(cursor, id_receta):
    cursor.execute('SELECT id_receta FROM recetas WHERE id_receta = %s FOR UPDATE', (id_receta,))
    if cursor.fetchone() is None:
        return jsonify({'error': 'La receta no existe'}), 404
    cursor.execute('''SELECT COUNT(*) AS total FROM producciones
                      WHERE id_receta = %s AND estado = 'en_preparacion' ''', (id_receta,))
    if cursor.fetchone()['total'] > 0:
        return jsonify({'error': 'No se puede cambiar esta receta mientras hay una producción en preparación. Finaliza esa producción primero.'}), 409
    cursor.execute('''SELECT COUNT(*) AS total FROM lotes_pasteles_listos
                      WHERE id_receta = %s AND estado = 'en_preparacion' ''', (id_receta,))
    if cursor.fetchone()['total'] > 0:
        return jsonify({'error': 'No se puede cambiar la receta mientras un lote para mostrador está en preparación.'}), 409
    return None


@app.route('/api/admin/produccion/recetas/<int:id_receta>/ingredientes', methods=['POST'])
def agregar_ingrediente_receta_admin(id_receta):
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or type(datos.get('id_inventario')) is not int or datos['id_inventario'] <= 0:
        return jsonify({'error': 'Selecciona un ingrediente válido del inventario'}), 400
    try:
        cantidad = Decimal(str(datos.get('cantidad_necesaria')))
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({'error': 'Introduce una cantidad válida'}), 400
    if not cantidad.is_finite() or cantidad <= 0 or cantidad > Decimal('999999.999') or cantidad.as_tuple().exponent < -3:
        return jsonify({'error': 'La cantidad debe ser positiva, con máximo 3 decimales'}), 400
    conexion = cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        conexion.commit()
        conexion.start_transaction()
        bloqueo = _comprobar_receta_editable(cursor, id_receta)
        if bloqueo is not None:
            conexion.rollback()
            return bloqueo
        cursor.execute('''SELECT id_inventario, nombre FROM inventario
                          WHERE id_inventario = %s AND tipo = 'ingrediente' ''', (datos['id_inventario'],))
        ingrediente = cursor.fetchone()
        if ingrediente is None:
            conexion.rollback()
            return jsonify({'error': 'El ingrediente no existe en el inventario'}), 404
        cursor.execute('''SELECT 1 FROM receta_ingredientes
                          WHERE id_receta = %s AND id_inventario = %s LIMIT 1''',
                       (id_receta, datos['id_inventario']))
        if cursor.fetchone():
            conexion.rollback()
            return jsonify({'error': 'Este ingrediente ya forma parte de la receta'}), 409
        cursor.execute('''INSERT INTO receta_ingredientes
                          (id_receta, id_inventario, cantidad_necesaria)
                          VALUES (%s, %s, %s)''', (id_receta, datos['id_inventario'], cantidad))
        conexion.commit()
        return jsonify({'mensaje': 'Ingrediente agregado correctamente', 'ingrediente': ingrediente['nombre']}), 201
    except mysql.connector.Error:
        if conexion is not None: conexion.rollback()
        app.logger.exception('Error al agregar ingrediente a receta')
        return jsonify({'error': 'No se pudo agregar el ingrediente'}), 500
    finally:
        if cursor is not None: cursor.close()
        if conexion is not None and conexion.is_connected(): conexion.close()


@app.route('/api/admin/produccion/recetas/<int:id_receta>/ingredientes/<int:id_inventario>', methods=['DELETE'])
def eliminar_ingrediente_receta_admin(id_receta, id_inventario):
    conexion = cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        conexion.commit()
        conexion.start_transaction()
        bloqueo = _comprobar_receta_editable(cursor, id_receta)
        if bloqueo is not None:
            conexion.rollback()
            return bloqueo
        cursor.execute('SELECT COUNT(*) AS total FROM receta_ingredientes WHERE id_receta = %s', (id_receta,))
        if cursor.fetchone()['total'] <= 1:
            conexion.rollback()
            return jsonify({'error': 'La receta debe conservar al menos un ingrediente'}), 409
        cursor.execute('''DELETE FROM receta_ingredientes
                          WHERE id_receta = %s AND id_inventario = %s''', (id_receta, id_inventario))
        if cursor.rowcount != 1:
            conexion.rollback()
            return jsonify({'error': 'Este ingrediente ya no pertenece a la receta'}), 404
        conexion.commit()
        return jsonify({'mensaje': 'Ingrediente eliminado correctamente'}), 200
    except mysql.connector.Error:
        if conexion is not None: conexion.rollback()
        app.logger.exception('Error al eliminar ingrediente de receta')
        return jsonify({'error': 'No se pudo eliminar el ingrediente'}), 500
    finally:
        if cursor is not None: cursor.close()
        if conexion is not None and conexion.is_connected(): conexion.close()


@app.route('/api/admin/produccion', methods=['GET'])
def consultar_produccion_admin():
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta

        cursor.execute('''
            SELECT id_receta, id_producto, nombre, instrucciones, rendimiento
            FROM recetas
            ORDER BY id_receta
        ''')
        recetas = cursor.fetchall()
        recetas_por_id = {}
        for receta in recetas:
            receta['ingredientes'] = []
            recetas_por_id[receta['id_receta']] = receta

        cursor.execute('''
            SELECT ri.id_receta, i.id_inventario, i.nombre,
                   ri.cantidad_necesaria, i.unidad_medida, i.cantidad_actual
            FROM receta_ingredientes AS ri
            INNER JOIN inventario AS i ON i.id_inventario = ri.id_inventario
            ORDER BY ri.id_receta, i.nombre, i.id_inventario
        ''')
        for ingrediente in cursor.fetchall():
            id_receta = ingrediente.pop('id_receta')
            ingrediente['cantidad_necesaria'] = float(ingrediente['cantidad_necesaria'])
            ingrediente['cantidad_actual'] = float(ingrediente['cantidad_actual'])
            if id_receta in recetas_por_id:
                recetas_por_id[id_receta]['ingredientes'].append(ingrediente)

        # Catálogo de ingredientes disponibles para añadir a las recetas.
        cursor.execute('''SELECT id_inventario, nombre, unidad_medida
                          FROM inventario WHERE tipo = 'ingrediente'
                          ORDER BY nombre, id_inventario''')
        ingredientes_disponibles = cursor.fetchall()

        # Solamente pedidos confirmados, con receta y sin producción previa.
        cursor.execute('''
            SELECT d.id_detalle, d.id_pedido, d.id_producto,
                   pr.nombre AS producto, d.cantidad, r.id_receta,
                   u.nombre AS cliente
            FROM detalle_pedidos AS d
            INNER JOIN pedidos AS p ON p.id_pedido = d.id_pedido
            INNER JOIN usuarios AS u ON u.id_usuario = p.id_usuario
            INNER JOIN productos AS pr ON pr.id_producto = d.id_producto
            INNER JOIN recetas AS r ON r.id_producto = d.id_producto
            WHERE p.estado = 'confirmado'
              AND NOT EXISTS (
                  SELECT 1 FROM producciones AS prod
                  WHERE prod.id_detalle = d.id_detalle
              )
            ORDER BY d.id_pedido ASC, d.id_detalle ASC
        ''')
        pedidos_disponibles = cursor.fetchall()

        cursor.execute('''
            SELECT prod.id_produccion, prod.id_detalle, d.id_pedido,
                   prod.id_receta, r.nombre AS receta, u.nombre AS cliente,
                   prod.cantidad, prod.estado, prod.inventario_descontado,
                   prod.fecha_inicio, prod.fecha_finalizacion
            FROM producciones AS prod
            INNER JOIN detalle_pedidos AS d ON d.id_detalle = prod.id_detalle
            INNER JOIN pedidos AS p ON p.id_pedido = d.id_pedido
            INNER JOIN usuarios AS u ON u.id_usuario = p.id_usuario
            INNER JOIN recetas AS r ON r.id_receta = prod.id_receta
            ORDER BY prod.id_produccion DESC
        ''')
        producciones = cursor.fetchall()
        for produccion in producciones:
            produccion['inventario_descontado'] = int(produccion['inventario_descontado'])
            produccion['fecha_inicio'] = _fecha_produccion(produccion['fecha_inicio'])
            produccion['fecha_finalizacion'] = _fecha_produccion(produccion['fecha_finalizacion'])

        return jsonify({
            'recetas': recetas,
            'ingredientes_disponibles': ingredientes_disponibles,
            'pedidos_disponibles': pedidos_disponibles,
            'producciones': producciones
        }), 200
    except mysql.connector.Error:
        app.logger.exception('Error al consultar gestión de producción')
        return jsonify({'error': 'No se pudo cargar la información de producción'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/produccion', methods=['POST'])
def registrar_produccion_admin():
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or type(datos.get('id_detalle')) is not int or datos['id_detalle'] <= 0:
        return jsonify({'error': 'Selecciona un detalle de pedido válido'}), 400

    id_detalle = datos['id_detalle']
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        conexion.commit()  # Finalizar consulta de permisos antes de iniciar la operación.
        conexion.start_transaction()

        # Bloquear detalle para serializar registros concurrentes del mismo pastel.
        cursor.execute('''
            SELECT d.id_detalle, d.id_producto, d.cantidad,
                   p.estado AS estado_pedido
            FROM detalle_pedidos AS d
            INNER JOIN pedidos AS p ON p.id_pedido = d.id_pedido
            WHERE d.id_detalle = %s
            FOR UPDATE
        ''', (id_detalle,))
        detalle = cursor.fetchone()
        if detalle is None:
            conexion.rollback()
            return jsonify({'error': 'El detalle del pedido no existe'}), 404
        if detalle['estado_pedido'] != 'confirmado':
            conexion.rollback()
            return jsonify({'error': 'Solo se producen pedidos confirmados'}), 409

        cursor.execute('SELECT id_produccion FROM producciones WHERE id_detalle = %s LIMIT 1',
                       (id_detalle,))
        if cursor.fetchone():
            conexion.rollback()
            return jsonify({'error': 'Este detalle ya tiene una producción registrada'}), 409

        cursor.execute('SELECT id_receta FROM recetas WHERE id_producto = %s ORDER BY id_receta LIMIT 1',
                       (detalle['id_producto'],))
        receta = cursor.fetchone()
        if receta is None:
            conexion.rollback()
            return jsonify({'error': 'El pastel no tiene una receta registrada'}), 409
        if type(detalle['cantidad']) is not int or detalle['cantidad'] <= 0:
            conexion.rollback()
            return jsonify({'error': 'Cantidad de pasteles no válida'}), 409

        # Crear en pendiente: el inventario se descuenta solo al iniciar.
        cursor.execute('''
            INSERT INTO producciones
                (id_detalle, id_receta, cantidad, estado, inventario_descontado)
            VALUES (%s, %s, %s, 'pendiente', 0)
        ''', (id_detalle, receta['id_receta'], detalle['cantidad']))
        id_produccion = cursor.lastrowid
        conexion.commit()
        return jsonify({
            'mensaje': 'Producción pendiente registrada correctamente',
            'id_produccion': id_produccion
        }), 201
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al registrar producción')
        return jsonify({'error': 'No se pudo registrar la producción'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/produccion/<int:id_produccion>', methods=['PATCH'])
def cambiar_estado_produccion_admin(id_produccion):
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or datos.get('estado') not in ('en_preparacion', 'terminado'):
        return jsonify({'error': 'El estado debe ser en_preparacion o terminado'}), 400
    nuevo_estado = datos['estado']

    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        conexion.commit()  # Finalizar consulta de permisos antes de iniciar la operación.
        conexion.start_transaction()

        # Bloquear producción para evitar dobles descuentos por solicitudes repetidas.
        cursor.execute('''
            SELECT prod.id_produccion, prod.id_receta, prod.cantidad,
                   prod.estado, prod.inventario_descontado,
                   p.estado AS estado_pedido
            FROM producciones AS prod
            INNER JOIN detalle_pedidos AS d ON d.id_detalle = prod.id_detalle
            INNER JOIN pedidos AS p ON p.id_pedido = d.id_pedido
            WHERE prod.id_produccion = %s
            FOR UPDATE
        ''', (id_produccion,))
        produccion = cursor.fetchone()
        if produccion is None:
            conexion.rollback()
            return jsonify({'error': 'La producción no existe'}), 404
        if produccion['estado_pedido'] != 'confirmado':
            conexion.rollback()
            return jsonify({'error': 'El pedido ya no está confirmado'}), 409

        if nuevo_estado == 'en_preparacion':
            if produccion['estado'] != 'pendiente':
                conexion.rollback()
                return jsonify({'error': 'Solo se puede iniciar una producción pendiente'}), 409
            if produccion['inventario_descontado']:
                conexion.rollback()
                return jsonify({'error': 'Los ingredientes de esta producción ya fueron descontados'}), 409

            cursor.execute('''
                SELECT ri.id_inventario, ri.cantidad_necesaria,
                       i.nombre, i.cantidad_actual
                FROM receta_ingredientes AS ri
                INNER JOIN inventario AS i ON i.id_inventario = ri.id_inventario
                WHERE ri.id_receta = %s
                ORDER BY ri.id_inventario
                FOR UPDATE
            ''', (produccion['id_receta'],))
            ingredientes = cursor.fetchall()
            if not ingredientes:
                conexion.rollback()
                return jsonify({'error': 'La receta no tiene ingredientes registrados'}), 409

            consumos = []
            for ingrediente in ingredientes:
                necesario = (Decimal(str(ingrediente['cantidad_necesaria']))
                             * Decimal(produccion['cantidad']))
                if necesario <= 0 or Decimal(str(ingrediente['cantidad_actual'])) < necesario:
                    conexion.rollback()
                    return jsonify({
                        'error': 'Ingredientes insuficientes o cantidad inválida',
                        'ingrediente': ingrediente['nombre']
                    }), 409
                consumos.append((ingrediente['id_inventario'], necesario))

            for id_inventario, necesario in consumos:
                cursor.execute('''
                    UPDATE inventario SET cantidad_actual = cantidad_actual - %s
                    WHERE id_inventario = %s
                ''', (necesario, id_inventario))
                cursor.execute('''
                    INSERT INTO movimientos_inventario
                        (id_inventario, tipo_movimiento, cantidad, motivo)
                    VALUES (%s, 'salida', %s, %s)
                ''', (id_inventario, necesario, f'Producción #{id_produccion}'))

            cursor.execute('''
                UPDATE producciones
                SET estado = 'en_preparacion', inventario_descontado = 1,
                    fecha_inicio = COALESCE(fecha_inicio, NOW())
                WHERE id_produccion = %s
            ''', (id_produccion,))
            mensaje = 'Producción iniciada e ingredientes descontados correctamente'
        else:
            if produccion['estado'] != 'en_preparacion':
                conexion.rollback()
                return jsonify({'error': 'Solo se puede terminar una producción en preparación'}), 409
            if not produccion['inventario_descontado']:
                conexion.rollback()
                return jsonify({'error': 'No se puede terminar sin registrar el consumo de ingredientes'}), 409
            cursor.execute('''
                UPDATE producciones
                SET estado = 'terminado', fecha_finalizacion = NOW()
                WHERE id_produccion = %s
            ''', (id_produccion,))
            mensaje = 'Producción terminada correctamente'

        conexion.commit()
        return jsonify({
            'mensaje': mensaje,
            'id_produccion': id_produccion,
            'estado': nuevo_estado
        }), 200
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al actualizar el estado de la producción')
        return jsonify({'error': 'No se pudo actualizar la producción'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()



# GESTIÓN DE OPINIONES: CONSULTAR Y MODERAR (SOLO ADMINISTRADORES)

def _abrir_opiniones_admin():
    'Verifica la sesión y el rol directamente en MySQL.'
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return None, None, (jsonify({'error': 'Debes iniciar sesión'}), 401)

    conexion = mysql.connector.connect(
        host=os.getenv('DB_HOST'),
        port=int(os.getenv('DB_PORT', '3306')),
        user=os.getenv('DB_USER'),
        password=os.getenv('DB_PASSWORD', ''),
        database=os.getenv('DB_NAME')
    )
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute(
            'SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',
            (id_usuario,)
        )
        usuario = cursor.fetchone()
        if usuario is None:
            session.clear()
            cursor.close()
            conexion.close()
            return None, None, (jsonify({'error': 'La sesión ya no es válida'}), 401)
        if usuario['rol'] != 'administrador':
            cursor.close()
            conexion.close()
            return None, None, (jsonify({'error': 'No tienes permisos de administrador'}), 403)
        return conexion, cursor, None
    except Exception:
        cursor.close()
        conexion.close()
        raise


@app.route('/api/admin/opiniones', methods=['GET'])
def consultar_opiniones_admin():
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_opiniones_admin()
        if respuesta is not None:
            return respuesta

        cursor.execute('''
            SELECT o.id_opinion, o.id_usuario, u.nombre AS nombre_cliente,
                   u.correo AS correo_cliente, o.id_pedido, o.calificacion,
                   o.comentario, o.fecha_opinion, o.estado
            FROM opiniones AS o
            INNER JOIN usuarios AS u ON u.id_usuario = o.id_usuario
            ORDER BY o.fecha_opinion DESC, o.id_opinion DESC
        ''')
        opiniones = cursor.fetchall()
        for opinion in opiniones:
            if opinion['fecha_opinion'] is not None:
                opinion['fecha_opinion'] = opinion['fecha_opinion'].strftime(
                    '%Y-%m-%d %H:%M:%S'
                )
            opinion['calificacion'] = int(opinion['calificacion'])
        return jsonify(opiniones), 200
    except mysql.connector.Error:
        app.logger.exception('Error al consultar las opiniones administrativas')
        return jsonify({'error': 'No se pudieron cargar las opiniones'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/opiniones/<int:id_opinion>', methods=['PATCH'])
def actualizar_opinion_admin(id_opinion):
    if id_opinion <= 0:
        return jsonify({'error': 'La opinión indicada no es válida'}), 400

    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or datos.get('estado') not in ('visible', 'oculta'):
        return jsonify({'error': 'El estado debe ser visible u oculta'}), 400
    nuevo_estado = datos['estado']

    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_opiniones_admin()
        if respuesta is not None:
            return respuesta

        conexion.start_transaction()
        cursor.execute('''
            SELECT id_opinion, estado FROM opiniones
            WHERE id_opinion = %s FOR UPDATE
        ''', (id_opinion,))
        opinion = cursor.fetchone()
        if opinion is None:
            conexion.rollback()
            return jsonify({'error': 'La opinión no existe'}), 404

        if opinion['estado'] == nuevo_estado:
            conexion.rollback()
            return jsonify({'error': 'La opinión ya tiene ese estado'}), 409

        cursor.execute('''
            UPDATE opiniones SET estado = %s WHERE id_opinion = %s
        ''', (nuevo_estado, id_opinion))
        conexion.commit()
        return jsonify({
            'mensaje': 'Visibilidad de la opinión actualizada correctamente',
            'id_opinion': id_opinion,
            'estado': nuevo_estado
        }), 200
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al modificar la visibilidad de una opinión')
        return jsonify({'error': 'No se pudo actualizar la opinión'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()



# GESTIÓN DE PROMOCIONES (SOLO ADMINISTRADORES)

def _validar_promocion(datos):
    'Valida los datos recibidos sin confiar en los controles de Angular.'
    if not isinstance(datos, dict):
        return None, 'Envía los datos de la promoción en formato JSON'

    nombre = datos.get('nombre')
    descripcion = datos.get('descripcion', '')
    tipo = datos.get('tipo_descuento')
    estado = datos.get('estado', 'activa')
    if not isinstance(nombre, str) or not 1 <= len(nombre.strip()) <= 150:
        return None, 'El nombre debe tener entre 1 y 150 caracteres'
    if descripcion is None:
        descripcion = ''
    if not isinstance(descripcion, str) or len(descripcion) > 10000:
        return None, 'La descripción no es válida o es demasiado extensa'
    if tipo not in ('porcentaje', 'cantidad'):
        return None, 'El tipo de descuento debe ser porcentaje o cantidad'
    if estado not in ('activa', 'inactiva'):
        return None, 'El estado debe ser activa o inactiva'

    valor_bruto = datos.get('valor_descuento')
    if isinstance(valor_bruto, bool) or valor_bruto is None:
        return None, 'Ingresa un valor de descuento válido'
    try:
        valor = Decimal(str(valor_bruto))
    except (InvalidOperation, ValueError):
        return None, 'Ingresa un valor de descuento válido'
    if not valor.is_finite() or valor <= 0 or valor > Decimal('99999999.99'):
        return None, 'El descuento debe ser positivo y no superar 99999999.99'
    if valor != valor.quantize(Decimal('0.01')):
        return None, 'El descuento admite máximo dos decimales'
    if tipo == 'porcentaje' and valor > 100:
        return None, 'El porcentaje no puede superar el 100 %'

    fechas = []
    for campo in ('fecha_inicio', 'fecha_fin'):
        texto = datos.get(campo)
        if not isinstance(texto, str):
            return None, 'Indica las fechas de inicio y finalización'
        try:
            fecha = datetime.strptime(texto, '%Y-%m-%d').date()
            if fecha.isoformat() != texto:
                raise ValueError('Formato incorrecto')
        except ValueError:
            return None, 'Las fechas deben tener formato YYYY-MM-DD y ser válidas'
        fechas.append(fecha)
    if fechas[1] < fechas[0]:
        return None, 'La fecha final no puede ser anterior a la inicial'

    return {
        'nombre': nombre.strip(),
        'descripcion': descripcion.strip() or None,
        'tipo_descuento': tipo,
        'valor_descuento': valor,
        'fecha_inicio': fechas[0],
        'fecha_fin': fechas[1],
        'estado': estado
    }, None


def _abrir_promociones_admin():
    # Reutilizar la comprobación del rol directamente en MySQL.
    return _abrir_opiniones_admin()


@app.route('/api/admin/promociones', methods=['GET'])
def consultar_promociones_admin():
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_promociones_admin()
        if respuesta is not None:
            return respuesta
        cursor.execute('''
            SELECT id_promocion, nombre, descripcion, tipo_descuento,
                   valor_descuento, fecha_inicio, fecha_fin, estado
            FROM promociones
            ORDER BY id_promocion DESC
        ''')
        promociones = cursor.fetchall()
        for p in promociones:
            p['valor_descuento'] = float(p['valor_descuento'])
            p['fecha_inicio'] = p['fecha_inicio'].isoformat()
            p['fecha_fin'] = p['fecha_fin'].isoformat()
        return jsonify(promociones), 200
    except mysql.connector.Error:
        app.logger.exception('Error al consultar promociones')
        return jsonify({'error': 'No se pudieron cargar las promociones'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/promociones', methods=['POST'])
def registrar_promocion_admin():
    datos, error = _validar_promocion(request.get_json(silent=True))
    if error:
        return jsonify({'error': error}), 400
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_promociones_admin()
        if respuesta is not None:
            return respuesta
        cursor.execute('''
            INSERT INTO promociones
              (nombre, descripcion, tipo_descuento, valor_descuento,
               fecha_inicio, fecha_fin, estado)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        ''', tuple(datos[k] for k in (
            'nombre', 'descripcion', 'tipo_descuento', 'valor_descuento',
            'fecha_inicio', 'fecha_fin', 'estado'
        )))
        id_promocion = cursor.lastrowid
        conexion.commit()
        return jsonify({
            'mensaje': 'Promoción registrada correctamente',
            'id_promocion': id_promocion
        }), 201
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al registrar promoción')
        return jsonify({'error': 'No se pudo registrar la promoción'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/promociones/<int:id_promocion>', methods=['PUT'])
def editar_promocion_admin(id_promocion):
    if id_promocion <= 0:
        return jsonify({'error': 'Promoción no válida'}), 400
    datos, error = _validar_promocion(request.get_json(silent=True))
    if error:
        return jsonify({'error': error}), 400
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_promociones_admin()
        if respuesta is not None:
            return respuesta
        cursor.execute('''
            UPDATE promociones
            SET nombre=%s, descripcion=%s, tipo_descuento=%s,
                valor_descuento=%s, fecha_inicio=%s, fecha_fin=%s,
                estado=%s
            WHERE id_promocion=%s
        ''', tuple(datos[k] for k in (
            'nombre', 'descripcion', 'tipo_descuento', 'valor_descuento',
            'fecha_inicio', 'fecha_fin', 'estado'
        )) + (id_promocion,))
        if cursor.rowcount == 0:
            cursor.execute('SELECT id_promocion FROM promociones WHERE id_promocion=%s',
                           (id_promocion,))
            if cursor.fetchone() is None:
                conexion.rollback()
                return jsonify({'error': 'La promoción no existe'}), 404
        conexion.commit()
        return jsonify({
            'mensaje': 'Promoción actualizada correctamente',
            'id_promocion': id_promocion
        }), 200
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al editar promoción')
        return jsonify({'error': 'No se pudo actualizar la promoción'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/promociones/<int:id_promocion>/estado', methods=['PATCH'])
def cambiar_estado_promocion_admin(id_promocion):
    if id_promocion <= 0:
        return jsonify({'error': 'Promoción no válida'}), 400
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or datos.get('estado') not in ('activa', 'inactiva'):
        return jsonify({'error': 'El estado debe ser activa o inactiva'}), 400
    nuevo_estado = datos['estado']
    conexion = None
    cursor = None
    try:
        conexion, cursor, respuesta = _abrir_promociones_admin()
        if respuesta is not None:
            return respuesta
        conexion.start_transaction()
        cursor.execute('SELECT id_promocion, estado FROM promociones WHERE id_promocion=%s FOR UPDATE',
                       (id_promocion,))
        promocion = cursor.fetchone()
        if promocion is None:
            conexion.rollback()
            return jsonify({'error': 'La promoción no existe'}), 404
        if promocion['estado'] == nuevo_estado:
            conexion.rollback()
            return jsonify({'error': 'La promoción ya tiene ese estado'}), 409
        cursor.execute('UPDATE promociones SET estado=%s WHERE id_promocion=%s',
                       (nuevo_estado, id_promocion))
        conexion.commit()
        return jsonify({
            'mensaje': 'Estado de promoción actualizado correctamente',
            'id_promocion': id_promocion,
            'estado': nuevo_estado
        }), 200
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al cambiar estado de promoción')
        return jsonify({'error': 'No se pudo actualizar el estado'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()



# PROMOCIONES VIGENTES DISPONIBLES PARA EL CARRITO
@app.route('/api/promociones/vigentes', methods=['GET'])
def consultar_promociones_vigentes():
    conexion = None
    cursor = None
    try:
        conexion = mysql.connector.connect(
            host=os.getenv('DB_HOST'),
            port=int(os.getenv('DB_PORT', '3306')),
            user=os.getenv('DB_USER'),
            password=os.getenv('DB_PASSWORD', ''),
            database=os.getenv('DB_NAME')
        )
        cursor = conexion.cursor(dictionary=True)
        hoy_local = datetime.now(timezone(timedelta(hours=-6))).date()
        cursor.execute('''
            SELECT id_promocion, nombre, descripcion, tipo_descuento,
                   valor_descuento, fecha_inicio, fecha_fin, estado
            FROM promociones
            WHERE estado = 'activa'
              AND fecha_inicio <= %s AND fecha_fin >= %s
              AND valor_descuento > 0
              AND (tipo_descuento = 'cantidad' OR
                   (tipo_descuento = 'porcentaje' AND valor_descuento <= 100))
            ORDER BY fecha_fin ASC, id_promocion DESC
        ''', (hoy_local, hoy_local))
        promociones = cursor.fetchall()
        for promocion in promociones:
            promocion['valor_descuento'] = float(promocion['valor_descuento'])
            promocion['fecha_inicio'] = promocion['fecha_inicio'].isoformat()
            promocion['fecha_fin'] = promocion['fecha_fin'].isoformat()
        return jsonify(promociones), 200
    except mysql.connector.Error:
        app.logger.exception('Error al consultar promociones vigentes')
        return jsonify({'error': 'No se pudieron consultar las promociones vigentes'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


# REPORTES ADMINISTRATIVOS: CONSULTAS AGRUPADAS SIN TABLAS ADICIONALES
@app.route('/api/admin/reportes', methods=['GET'])
def consultar_reportes_admin():
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return jsonify({'error': 'Debes iniciar sesión'}), 401

    inicio_texto = request.args.get('fecha_inicio', '').strip()
    fin_texto = request.args.get('fecha_fin', '').strip()
    try:
        if not inicio_texto or not fin_texto:
            raise ValueError('Faltan fechas')
        fecha_inicio = datetime.strptime(inicio_texto, '%Y-%m-%d').date()
        fecha_fin = datetime.strptime(fin_texto, '%Y-%m-%d').date()
    except ValueError:
        return jsonify({'error': 'Usa fechas válidas con formato AAAA-MM-DD'}), 400

    if fecha_inicio > fecha_fin:
        return jsonify({'error': 'La fecha de inicio no puede ser posterior al fin'}), 400
    if (fecha_fin - fecha_inicio).days > 3660:
        return jsonify({'error': 'El periodo máximo permitido es de 10 años'}), 400

    # Límite superior exclusivo para incluir también las horas del último día.
    limite_fin = fecha_fin + timedelta(days=1)
    conexion = None
    cursor = None
    try:
        conexion = mysql.connector.connect(
            host=os.getenv('DB_HOST'),
            port=int(os.getenv('DB_PORT', '3306')),
            user=os.getenv('DB_USER'),
            password=os.getenv('DB_PASSWORD', ''),
            database=os.getenv('DB_NAME')
        )
        cursor = conexion.cursor(dictionary=True)
        cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',
                       (id_usuario,))
        usuario = cursor.fetchone()
        if usuario is None:
            session.clear()
            return jsonify({'error': 'La sesión ya no es válida'}), 401
        if usuario['rol'] != 'administrador':
            return jsonify({'error': 'No tienes permisos de administrador'}), 403

        # Filtrado por fecha de SOLICITUD, no por fecha programada de entrega.
        cursor.execute('''
            SELECT COUNT(*) AS pedidos_total,
                   COALESCE(SUM(estado = 'pendiente'), 0) AS pedidos_pendientes,
                   COALESCE(SUM(estado = 'confirmado'), 0) AS pedidos_confirmados,
                   COALESCE(SUM(estado = 'cancelado'), 0) AS pedidos_cancelados,
                   COALESCE(SUM(CASE WHEN estado = 'confirmado'
                                     THEN total ELSE 0 END), 0) AS importe_confirmado,
                   COALESCE(SUM(CASE WHEN estado = 'confirmado'
                                     THEN descuento_aplicado ELSE 0 END), 0)
                       AS descuentos_aplicados
            FROM pedidos
            WHERE fecha_pedido >= %s AND fecha_pedido < %s
        ''', (fecha_inicio, limite_fin))
        resumen = cursor.fetchone()
        for clave in ('pedidos_total', 'pedidos_pendientes',
                      'pedidos_confirmados', 'pedidos_cancelados'):
            resumen[clave] = int(resumen[clave] or 0)
        for clave in ('importe_confirmado', 'descuentos_aplicados'):
            resumen[clave] = float(resumen[clave] or 0)

        # Número de clientes registrados (total histórico, ya que no todos
        # los esquemas de usuarios tienen columna fecha_registro).
        cursor.execute("SELECT COUNT(*) AS total FROM usuarios WHERE rol = 'cliente'")
        resumen['clientes_total'] = int(cursor.fetchone()['total'])

        # Opiniones creadas durante el periodo; se incluyen las ocultas,
        # porque el indicador representa opiniones recibidas.
        cursor.execute('''
            SELECT COUNT(*) AS total, AVG(calificacion) AS promedio
            FROM opiniones
            WHERE fecha_opinion >= %s AND fecha_opinion < %s
        ''', (fecha_inicio, limite_fin))
        opin = cursor.fetchone()
        resumen['opiniones_total'] = int(opin['total'] or 0)
        resumen['calificacion_promedio'] = (
            round(float(opin['promedio']), 2)
            if opin['promedio'] is not None else None
        )

        cursor.execute('''
            SELECT DATE_FORMAT(fecha_pedido, '%Y-%m') AS periodo,
                   COUNT(*) AS pedidos,
                   SUM(total) AS importe
            FROM pedidos
            WHERE estado = 'confirmado'
              AND fecha_pedido >= %s AND fecha_pedido < %s
            GROUP BY DATE_FORMAT(fecha_pedido, '%Y-%m')
            ORDER BY periodo ASC
        ''', (fecha_inicio, limite_fin))
        ventas = cursor.fetchall()
        for venta in ventas:
            venta['pedidos'] = int(venta['pedidos'])
            venta['importe'] = float(venta['importe'])

        # Productos confirmados: importe bruto de sus líneas, antes del
        # descuento global del pedido; no equivale al ingreso cobrado.
        cursor.execute('''
            SELECT p.id_producto, p.nombre,
                   SUM(d.cantidad) AS unidades,
                   SUM(d.subtotal) AS importe
            FROM detalle_pedidos AS d
            INNER JOIN pedidos AS pe ON pe.id_pedido = d.id_pedido
            INNER JOIN productos AS p ON p.id_producto = d.id_producto
            WHERE pe.estado = 'confirmado'
              AND pe.fecha_pedido >= %s AND pe.fecha_pedido < %s
            GROUP BY p.id_producto, p.nombre
            ORDER BY unidades DESC, importe DESC, p.nombre ASC
        ''', (fecha_inicio, limite_fin))
        productos = cursor.fetchall()
        for producto in productos:
            producto['unidades'] = int(producto['unidades'])
            producto['importe'] = float(producto['importe'])

        # Usos y descuentos asociados únicamente a pedidos confirmados.
        cursor.execute('''
            SELECT promo.id_promocion, promo.nombre,
                   COUNT(*) AS usos,
                   SUM(pe.descuento_aplicado) AS descuento_total
            FROM pedidos AS pe
            INNER JOIN promociones AS promo
                ON promo.id_promocion = pe.id_promocion
            WHERE pe.estado = 'confirmado'
              AND pe.fecha_pedido >= %s AND pe.fecha_pedido < %s
            GROUP BY promo.id_promocion, promo.nombre
            ORDER BY usos DESC, descuento_total DESC, promo.nombre ASC
        ''', (fecha_inicio, limite_fin))
        promociones = cursor.fetchall()
        for promocion in promociones:
            promocion['usos'] = int(promocion['usos'])
            promocion['descuento_total'] = float(promocion['descuento_total'])

        # DASHBOARD: pagos realmente registrados (simulados), por fecha de PAGO.
        # Independientes de los pedidos agrupados por fecha de SOLICITUD.
        cursor.execute('''
            SELECT COUNT(*) AS movimientos,
                   COALESCE(SUM(monto), 0) AS total_confirmado
            FROM pagos
            WHERE estado = 'confirmado'
              AND fecha_pago >= %s AND fecha_pago < %s
        ''', (fecha_inicio, limite_fin))
        fila_pagos = cursor.fetchone()
        cobros_resumen = {
            'movimientos': int(fila_pagos['movimientos'] or 0),
            'total_confirmado': float(fila_pagos['total_confirmado'] or 0),
        }

        cursor.execute('''
            SELECT DATE_FORMAT(fecha_pago, '%Y-%m') AS periodo,
                   COUNT(*) AS movimientos, SUM(monto) AS importe
            FROM pagos
            WHERE estado = 'confirmado'
              AND fecha_pago >= %s AND fecha_pago < %s
            GROUP BY DATE_FORMAT(fecha_pago, '%Y-%m')
            ORDER BY periodo ASC
        ''', (fecha_inicio, limite_fin))
        cobros_por_mes = cursor.fetchall()
        for fila in cobros_por_mes:
            fila['movimientos'] = int(fila['movimientos'])
            fila['importe'] = float(fila['importe'])

        cursor.execute('''
            SELECT metodo, COUNT(*) AS movimientos, SUM(monto) AS importe
            FROM pagos
            WHERE estado = 'confirmado'
              AND fecha_pago >= %s AND fecha_pago < %s
            GROUP BY metodo
            ORDER BY importe DESC, metodo ASC
        ''', (fecha_inicio, limite_fin))
        cobros_por_metodo = cursor.fetchall()
        for fila in cobros_por_metodo:
            fila['movimientos'] = int(fila['movimientos'])
            fila['importe'] = float(fila['importe'])

        # Producciones de pedidos confirmados SOLICITADOS en el rango.
        # El estado es una fotografía actual de esas producciones.
        cursor.execute('''
            SELECT pr.estado, COUNT(*) AS producciones,
                   COALESCE(SUM(d.cantidad), 0) AS pasteles
            FROM producciones AS pr
            INNER JOIN detalle_pedidos AS d ON d.id_detalle = pr.id_detalle
            INNER JOIN pedidos AS pe ON pe.id_pedido = d.id_pedido
            WHERE pe.estado = 'confirmado'
              AND pe.fecha_pedido >= %s AND pe.fecha_pedido < %s
            GROUP BY pr.estado
            ORDER BY pr.estado
        ''', (fecha_inicio, limite_fin))
        produccion_estados = cursor.fetchall()
        for fila in produccion_estados:
            fila['producciones'] = int(fila['producciones'])
            fila['pasteles'] = int(fila['pasteles'])

        return jsonify({
            'resumen': resumen,
            'ventas_por_mes': ventas,
            'productos': productos,
            'promociones': promociones,
            'dashboard': {
                'cobros_resumen': cobros_resumen,
                'cobros_por_mes': cobros_por_mes,
                'cobros_por_metodo': cobros_por_metodo,
                'produccion_estados': produccion_estados
            }
        }), 200

    except mysql.connector.Error:
        app.logger.exception('Error al consultar reportes administrativos')
        return jsonify({'error': 'No se pudieron consultar los reportes'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()



# ============================================================
# GESTIÓN ADMINISTRATIVA DE PAGOS SIMULADOS
# ============================================================

def _conexion_pagos():
    return mysql.connector.connect(
        host=os.getenv('DB_HOST'),
        port=int(os.getenv('DB_PORT', '3306')),
        user=os.getenv('DB_USER'),
        password=os.getenv('DB_PASSWORD', ''),
        database=os.getenv('DB_NAME')
    )


def _validar_admin_pagos(cursor):
    id_usuario = session.get('id_usuario')
    if not id_usuario:
        return jsonify({'error': 'Debes iniciar sesión'}), 401
    cursor.execute('SELECT rol FROM usuarios WHERE id_usuario = %s LIMIT 1',
                   (id_usuario,))
    usuario = cursor.fetchone()
    if usuario is None:
        session.clear()
        return jsonify({'error': 'La sesión ya no es válida'}), 401
    if usuario['rol'] != 'administrador':
        return jsonify({'error': 'No tienes permisos de administrador'}), 403
    return None


def _monto_decimal(valor):
    if type(valor) not in (int, float, str):
        return None
    try:
        numero = Decimal(str(valor))
        if (not numero.is_finite() or numero <= 0 or
                numero > Decimal('99999999.99') or
                numero != numero.quantize(Decimal('0.01'))):
            return None
        return numero.quantize(Decimal('0.01'))
    except (InvalidOperation, ValueError):
        return None


@app.route('/api/admin/pagos', methods=['GET'])
def consultar_pagos_admin():
    if not session.get('id_usuario'):
        return jsonify({'error': 'Debes iniciar sesión'}), 401
    conexion = None
    cursor = None
    try:
        conexion = _conexion_pagos()
        cursor = conexion.cursor(dictionary=True)
        respuesta = _validar_admin_pagos(cursor)
        if respuesta:
            return respuesta

        cursor.execute('''
            SELECT pe.id_pedido, pe.id_usuario,
                   u.nombre AS nombre_cliente, u.correo AS correo_cliente,
                   pe.fecha_pedido, pe.fecha_entrega, pe.estado, pe.total
            FROM pedidos AS pe
            INNER JOIN usuarios AS u ON u.id_usuario = pe.id_usuario
            ORDER BY pe.fecha_pedido DESC, pe.id_pedido DESC
        ''')
        pedidos = cursor.fetchall()
        if not pedidos:
            return jsonify({'pedidos': []}), 200

        por_pedido = {}
        for pedido in pedidos:
            pedido['total'] = float(pedido['total'])
            for campo in ('fecha_pedido', 'fecha_entrega'):
                fecha = pedido[campo]
                pedido[campo] = fecha.strftime('%Y-%m-%d %H:%M:%S') if fecha else None
            pedido['pagos'] = []
            por_pedido[pedido['id_pedido']] = pedido

        cursor.execute('''
            SELECT pa.id_pago, pa.id_pedido, pa.fecha_pago,
                   pa.monto, pa.metodo, pa.tipo, pa.estado, pa.referencia
            FROM pagos AS pa
            INNER JOIN pedidos AS pe ON pe.id_pedido = pa.id_pedido
            ORDER BY pa.fecha_pago DESC, pa.id_pago DESC
        ''')
        for pago in cursor.fetchall():
            pago['monto'] = float(pago['monto'])
            fecha = pago['fecha_pago']
            pago['fecha_pago'] = fecha.strftime('%Y-%m-%d %H:%M:%S') if fecha else None
            if pago['id_pedido'] in por_pedido:
                por_pedido[pago['id_pedido']]['pagos'].append(pago)
        return jsonify({'pedidos': pedidos}), 200
    except mysql.connector.Error:
        app.logger.exception('Error al consultar pagos administrativos')
        return jsonify({'error': 'No se pudieron consultar los pagos'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/pagos', methods=['POST'])
def registrar_pago_admin():
    if not session.get('id_usuario'):
        return jsonify({'error': 'Debes iniciar sesión'}), 401
    origen = request.headers.get('Origin')
    if origen and origen != 'http://localhost:4200':
        return jsonify({'error': 'Origen no permitido'}), 403
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict):
        return jsonify({'error': 'Envía los datos del pago en formato JSON'}), 400
    id_pedido = datos.get('id_pedido')
    monto = _monto_decimal(datos.get('monto'))
    metodo = datos.get('metodo')
    tipo = datos.get('tipo')
    referencia = datos.get('referencia')
    if type(id_pedido) is not int or id_pedido <= 0:
        return jsonify({'error': 'Selecciona un pedido válido'}), 400
    if monto is None:
        return jsonify({'error': 'El monto debe ser positivo y tener máximo dos decimales'}), 400
    if metodo not in ('efectivo', 'transferencia', 'tarjeta'):
        return jsonify({'error': 'Método de pago no válido'}), 400
    if tipo not in ('anticipo', 'abono', 'liquidacion'):
        return jsonify({'error': 'Tipo de pago no válido'}), 400
    if referencia is not None and not isinstance(referencia, str):
        return jsonify({'error': 'Referencia de pago no válida'}), 400
    referencia = referencia.strip() if isinstance(referencia, str) else None
    if referencia and len(referencia) > 100:
        return jsonify({'error': 'La referencia no puede superar 100 caracteres'}), 400

    conexion = None
    cursor = None
    try:
        conexion = _conexion_pagos()
        conexion.start_transaction()
        cursor = conexion.cursor(dictionary=True)
        respuesta = _validar_admin_pagos(cursor)
        if respuesta:
            conexion.rollback()
            return respuesta

        # Todos los cambios de pagos de un pedido bloquean primero su fila.
        # Así no se puede reservar o confirmar simultáneamente más del total.
        cursor.execute('''
            SELECT id_pedido, estado, total
            FROM pedidos WHERE id_pedido = %s FOR UPDATE
        ''', (id_pedido,))
        pedido = cursor.fetchone()
        if pedido is None:
            conexion.rollback()
            return jsonify({'error': 'El pedido no existe'}), 404
        if pedido['estado'] == 'cancelado':
            conexion.rollback()
            return jsonify({'error': 'No se pueden registrar pagos de pedidos cancelados'}), 409

        cursor.execute('''
            SELECT monto, estado FROM pagos
            WHERE id_pedido = %s FOR UPDATE
        ''', (id_pedido,))
        reservado = sum(
            (Decimal(str(fila['monto'])) for fila in cursor.fetchall()
             if fila['estado'] in ('pendiente', 'confirmado')),
            Decimal('0.00')
        )
        total = Decimal(str(pedido['total']))
        if monto + reservado > total:
            conexion.rollback()
            return jsonify({
                'error': 'El pago supera el saldo disponible, incluidos los pagos en revisión'
            }), 409

        cursor.execute('''
            INSERT INTO pagos (id_pedido, monto, metodo, tipo, estado, referencia)
            VALUES (%s, %s, %s, %s, 'pendiente', %s)
        ''', (id_pedido, monto, metodo, tipo, referencia or None))
        id_pago = cursor.lastrowid
        conexion.commit()
        return jsonify({
            'mensaje': 'Pago simulado registrado y pendiente de confirmación',
            'id_pago': id_pago, 'id_pedido': id_pedido, 'estado': 'pendiente'
        }), 201
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al registrar pago simulado')
        return jsonify({'error': 'No se pudo registrar el pago'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()


@app.route('/api/admin/pagos/<int:id_pago>/estado', methods=['PATCH'])
def actualizar_estado_pago_admin(id_pago):
    if not session.get('id_usuario'):
        return jsonify({'error': 'Debes iniciar sesión'}), 401
    origen = request.headers.get('Origin')
    if origen and origen != 'http://localhost:4200':
        return jsonify({'error': 'Origen no permitido'}), 403
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or datos.get('estado') not in ('confirmado', 'rechazado'):
        return jsonify({'error': 'El estado debe ser confirmado o rechazado'}), 400
    estado = datos['estado']

    conexion = None
    cursor = None
    try:
        conexion = _conexion_pagos()
        conexion.start_transaction()
        cursor = conexion.cursor(dictionary=True)
        respuesta = _validar_admin_pagos(cursor)
        if respuesta:
            conexion.rollback()
            return respuesta

        # Primero identificar el pedido; el bloqueo del pedido serializa
        # cualquier registro o confirmación de sus pagos.
        cursor.execute('SELECT id_pedido FROM pagos WHERE id_pago = %s', (id_pago,))
        identificador = cursor.fetchone()
        if identificador is None:
            conexion.rollback()
            return jsonify({'error': 'El pago no existe'}), 404
        id_pedido = identificador['id_pedido']
        cursor.execute('''
            SELECT estado, total FROM pedidos WHERE id_pedido = %s FOR UPDATE
        ''', (id_pedido,))
        pedido = cursor.fetchone()
        if pedido is None:
            conexion.rollback()
            return jsonify({'error': 'El pedido no existe'}), 404
        cursor.execute('''
            SELECT id_pago, estado, monto FROM pagos
            WHERE id_pago = %s AND id_pedido = %s FOR UPDATE
        ''', (id_pago, id_pedido))
        pago = cursor.fetchone()
        if pago is None:
            conexion.rollback()
            return jsonify({'error': 'El pago no existe'}), 404
        if pago['estado'] != 'pendiente':
            conexion.rollback()
            return jsonify({'error': 'Solo se pueden revisar pagos pendientes'}), 409
        if estado == 'confirmado' and pedido['estado'] == 'cancelado':
            conexion.rollback()
            return jsonify({'error': 'No se pueden confirmar pagos de pedidos cancelados'}), 409

        if estado == 'confirmado':
            cursor.execute('''
                SELECT monto, estado FROM pagos
                WHERE id_pedido = %s FOR UPDATE
            ''', (id_pedido,))
            pagado = sum(
                (Decimal(str(fila['monto'])) for fila in cursor.fetchall()
                 if fila['estado'] == 'confirmado'),
                Decimal('0.00')
            )
            if pagado + Decimal(str(pago['monto'])) > Decimal(str(pedido['total'])):
                conexion.rollback()
                return jsonify({'error': 'Confirmar el pago superaría el total del pedido'}), 409

        cursor.execute('''
            UPDATE pagos SET estado = %s WHERE id_pago = %s
        ''', (estado, id_pago))
        conexion.commit()
        return jsonify({
            'mensaje': 'Estado del pago actualizado correctamente',
            'id_pago': id_pago, 'id_pedido': id_pedido, 'estado': estado
        }), 200
    except mysql.connector.Error:
        if conexion is not None:
            conexion.rollback()
        app.logger.exception('Error al actualizar pago simulado')
        return jsonify({'error': 'No se pudo actualizar el pago'}), 500
    finally:
        if cursor is not None:
            cursor.close()
        if conexion is not None and conexion.is_connected():
            conexion.close()



# PRODUCCIÓN DE PASTELES PARA MOSTRADOR (CHOCOLATE Y VAINILLA)
# Flujo independiente de las producciones de pedidos.
@app.route('/api/admin/produccion/stock-listo', methods=['GET'])
def consultar_lotes_stock_listo():
    conexion = cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        cursor.execute("""
            SELECT s.id_producto, p.nombre,
                   s.cantidad_disponible
            FROM stock_pasteles_listos s
            JOIN productos p ON p.id_producto = s.id_producto
            WHERE s.id_producto IN (1, 2)
            ORDER BY s.id_producto
        """)
        stock = cursor.fetchall()
        cursor.execute("""
            SELECT l.id_lote, l.id_producto, p.nombre AS producto,
                   l.id_receta, l.cantidad, l.estado, l.inventario_descontado,
                   l.fecha_registro, l.fecha_inicio, l.fecha_finalizacion
            FROM lotes_pasteles_listos l
            JOIN productos p ON p.id_producto = l.id_producto
            ORDER BY l.id_lote DESC LIMIT 60
        """)
        lotes = cursor.fetchall()
        for lote in lotes:
            lote['inventario_descontado'] = int(lote['inventario_descontado'])
            for campo in ('fecha_registro', 'fecha_inicio', 'fecha_finalizacion'):
                lote[campo] = _fecha_produccion(lote[campo])
        return jsonify({'stock': stock, 'lotes': lotes}), 200
    except mysql.connector.Error:
        app.logger.exception('Error al consultar lotes para venta inmediata')
        return jsonify({'error': 'No se pudo consultar la producción para mostrador'}), 500
    finally:
        if cursor is not None: cursor.close()
        if conexion is not None and conexion.is_connected(): conexion.close()


@app.route('/api/admin/produccion/stock-listo', methods=['POST'])
def registrar_lote_stock_listo():
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or type(datos.get('id_producto')) is not int or type(datos.get('cantidad')) is not int:
        return jsonify({'error': 'Producto y cantidad deben ser enteros'}), 400
    id_producto, cantidad = datos['id_producto'], datos['cantidad']
    if id_producto not in (1, 2) or not 1 <= cantidad <= 50:
        return jsonify({'error': 'Solo chocolate y vainilla, de 1 a 50 pasteles por lote'}), 400
    conexion = cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        conexion.commit()
        conexion.start_transaction()
        cursor.execute("""
            SELECT id_receta FROM recetas WHERE id_producto = %s
            ORDER BY id_receta LIMIT 1 FOR UPDATE
        """, (id_producto,))
        receta = cursor.fetchone()
        if receta is None:
            conexion.rollback()
            return jsonify({'error': 'El producto no tiene receta registrada'}), 409
        cursor.execute("""
            SELECT COUNT(*) AS total FROM receta_ingredientes WHERE id_receta = %s
        """, (receta['id_receta'],))
        if cursor.fetchone()['total'] == 0:
            conexion.rollback()
            return jsonify({'error': 'La receta no tiene ingredientes'}), 409
        cursor.execute("""
            INSERT INTO lotes_pasteles_listos
                (id_producto, id_receta, cantidad, estado, inventario_descontado)
            VALUES (%s, %s, %s, 'pendiente', 0)
        """, (id_producto, receta['id_receta'], cantidad))
        id_lote = cursor.lastrowid
        conexion.commit()
        return jsonify({'mensaje': 'Lote registrado; aún no consume ingredientes', 'id_lote': id_lote}), 201
    except mysql.connector.Error:
        if conexion is not None: conexion.rollback()
        app.logger.exception('Error al registrar lote para mostrador')
        return jsonify({'error': 'No se pudo registrar el lote'}), 500
    finally:
        if cursor is not None: cursor.close()
        if conexion is not None and conexion.is_connected(): conexion.close()


@app.route('/api/admin/produccion/stock-listo/<int:id_lote>', methods=['PATCH'])
def cambiar_estado_lote_stock_listo(id_lote):
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict) or datos.get('estado') not in ('en_preparacion', 'terminado'):
        return jsonify({'error': 'Estado inválido'}), 400
    nuevo_estado = datos['estado']
    conexion = cursor = None
    try:
        conexion, cursor, respuesta = _abrir_produccion_admin()
        if respuesta is not None:
            return respuesta
        conexion.commit()
        conexion.start_transaction()
        cursor.execute("""
            SELECT id_lote, id_producto, id_receta, cantidad, estado,
                   inventario_descontado
            FROM lotes_pasteles_listos WHERE id_lote = %s FOR UPDATE
        """, (id_lote,))
        lote = cursor.fetchone()
        if lote is None:
            conexion.rollback()
            return jsonify({'error': 'El lote no existe'}), 404
        if nuevo_estado == 'en_preparacion':
            if lote['estado'] != 'pendiente' or lote['inventario_descontado']:
                conexion.rollback()
                return jsonify({'error': 'Solo se puede iniciar un lote pendiente'}), 409
            cursor.execute("""
                SELECT ri.id_inventario, ri.cantidad_necesaria,
                       i.nombre, i.cantidad_actual
                FROM receta_ingredientes ri
                JOIN inventario i ON i.id_inventario = ri.id_inventario
                WHERE ri.id_receta = %s
                ORDER BY ri.id_inventario FOR UPDATE
            """, (lote['id_receta'],))
            ingredientes = cursor.fetchall()
            if not ingredientes:
                conexion.rollback()
                return jsonify({'error': 'La receta no tiene ingredientes'}), 409
            consumos = []
            for ingrediente in ingredientes:
                necesario = (Decimal(str(ingrediente['cantidad_necesaria']))
                             * Decimal(lote['cantidad']))
                disponible = Decimal(str(ingrediente['cantidad_actual']))
                if necesario <= 0 or disponible < necesario:
                    conexion.rollback()
                    return jsonify({
                        'error': ('No hay suficientes existencias de ' + ingrediente['nombre'] +
                                  '. Se requieren ' + str(necesario) + ' y hay ' + str(disponible))
                    }), 409
                consumos.append((ingrediente['id_inventario'], necesario))
            for id_ingrediente, necesario in consumos:
                cursor.execute("""
                    UPDATE inventario SET cantidad_actual = cantidad_actual - %s
                    WHERE id_inventario = %s
                """, (necesario, id_ingrediente))
                cursor.execute("""
                    INSERT INTO movimientos_inventario
                      (id_inventario, tipo_movimiento, cantidad, motivo)
                    VALUES (%s, 'salida', %s, %s)
                """, (id_ingrediente, necesario, f'Lote de mostrador #{id_lote}'))
            cursor.execute("""
                UPDATE lotes_pasteles_listos
                SET estado = 'en_preparacion', inventario_descontado = 1,
                    fecha_inicio = NOW() WHERE id_lote = %s
            """, (id_lote,))
            mensaje = 'Preparación iniciada; ingredientes descontados una sola vez'
        else:
            if lote['estado'] != 'en_preparacion' or not lote['inventario_descontado']:
                conexion.rollback()
                return jsonify({'error': 'Debes iniciar la preparación antes de terminar el lote'}), 409
            # Bloqueamos el stock. Un solo commit conserva la suma atómica.
            cursor.execute("""
                SELECT cantidad_disponible FROM stock_pasteles_listos
                WHERE id_producto = %s FOR UPDATE
            """, (lote['id_producto'],))
            if cursor.fetchone() is None:
                conexion.rollback()
                return jsonify({'error': 'No existe stock preparado para este producto'}), 409
            cursor.execute("""
                UPDATE stock_pasteles_listos
                SET cantidad_disponible = cantidad_disponible + %s
                WHERE id_producto = %s
            """, (lote['cantidad'], lote['id_producto']))
            cursor.execute("""
                UPDATE lotes_pasteles_listos
                SET estado = 'terminado', fecha_finalizacion = NOW()
                WHERE id_lote = %s
            """, (id_lote,))
            mensaje = 'Lote terminado y pasteles agregados al stock de venta inmediata'
        conexion.commit()
        return jsonify({'mensaje': mensaje, 'estado': nuevo_estado, 'id_lote': id_lote}), 200
    except mysql.connector.Error:
        if conexion is not None: conexion.rollback()
        app.logger.exception('Error al actualizar lote para mostrador')
        return jsonify({'error': 'No se pudo actualizar la producción de mostrador'}), 500
    finally:
        if cursor is not None: cursor.close()
        if conexion is not None and conexion.is_connected(): conexion.close()


if __name__ == '__main__':

    app.run(debug=True, port=5000)
