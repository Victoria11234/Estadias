import os
import json
import io
from functools import wraps
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request, send_file, send_from_directory, session, redirect, url_for
from mysql.connector import Error, pooling
from werkzeug.security import check_password_hash, generate_password_hash

try:
	from reportlab.lib import colors
	from reportlab.lib.pagesizes import A4, landscape
	from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
	from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
	REPORTLAB_AVAILABLE = True
except ImportError:
	REPORTLAB_AVAILABLE = False


load_dotenv()

app = Flask(__name__, template_folder="Templates", static_folder="static")
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "dev-change-me")
db_pool = None
BASE_DIR = Path(__file__).resolve().parent
AUTH_EMAIL_DOMAIN = "@inah.gob.mx"
AUTH_USER_COLUMNS = None
ALLOWED_MODULES = {
	"mantenimiento",
	"refrendo",
	"resguardo",
	"resguardo_inventario",
	"respaldo",
	"idf",
	"prestamos",
	"salidas",
	"ligas_eventos",
	"inventario",
}

FORM_TO_MODULE = {
	"mantenimiento": "mantenimiento",
	"refrendo": "refrendo",
	"resguardo": "resguardo",
	"resguardo_inventario": "resguardo_inventario",
	"respaldo": "respaldo",
	"idf": "idf",
	"prestamos": "prestamos",
	"salidas": "salidas",
	"ligas_eventos": "ligas_eventos",
	"inventario": "inventario",
}


def _build_db_config() -> dict:
	return {
		"host": os.getenv("DB_HOST", ""),
		"port": int(os.getenv("DB_PORT", "")),
		"user": os.getenv("DB_USER", ""),
		"password": os.getenv("DB_PASSWORD", ""),
		"database": os.getenv("DB_NAME", ""),
		"autocommit": True,
	}


def get_db_pool():
	global db_pool
	if db_pool is None:
		db_pool = pooling.MySQLConnectionPool(
			pool_name="system_pool",
			pool_size=int(os.getenv("DB_POOL_SIZE", "5")),
			**_build_db_config(),
		)
	return db_pool


@contextmanager
def get_db_connection():
	connection = None
	try:
		connection = get_db_pool().get_connection()
		yield connection
	finally:
		if connection is not None and connection.is_connected():
			connection.close()


def _normalize_optional(value):
	if value in (None, ""):
		return None
	return value


def _normalize_email(value: str) -> str:
	return (value or "").strip().lower()


def _is_allowed_email(value: str) -> bool:
	return _normalize_email(value).endswith(AUTH_EMAIL_DOMAIN)


def _is_valid_image_data_url(value: str) -> bool:
	if not value or not isinstance(value, str):
		return False
	prefixes = (
		"data:image/png;base64,",
		"data:image/jpeg;base64,",
		"data:image/jpg;base64,",
		"data:image/webp;base64,",
	)
	return value.startswith(prefixes)


def _get_auth_user_columns() -> dict:
	global AUTH_USER_COLUMNS
	if AUTH_USER_COLUMNS is not None:
		return AUTH_USER_COLUMNS

	with get_db_connection() as connection:
		cursor = connection.cursor()
		cursor.execute(
			"""
			SELECT column_name, column_key
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'auth_usuarios'
			"""
		)
		columns = cursor.fetchall()
		column_names = {row[0] for row in columns}
		primary_key_columns = [row[0] for row in columns if row[1] == "PRI"]
		cursor.close()

	def pick(candidates: tuple[str, ...], label: str) -> str:
		for candidate in candidates:
			if candidate in column_names:
				return candidate
		raise RuntimeError(f"La tabla auth_usuarios no tiene una columna válida para {label}")

	def pick_optional(candidates: tuple[str, ...]) -> str | None:
		for candidate in candidates:
			if candidate in column_names:
				return candidate
		return None

	id_col = pick_optional(("id_usuario", "id", "user_id"))
	if id_col is None and primary_key_columns:
		id_col = primary_key_columns[0]
	name_col = pick_optional(("nombre", "name", "nombre_completo"))
	visible_name_col = pick_optional(("nombre_visible", "display_name"))
	email_col = pick_optional(("correo", "email", "correo_institucional"))
	visible_email_col = pick_optional(("correo_visible", "display_email"))
	password_col = pick_optional(("password_hash", "password", "contrasena"))
	profile_photo_col = pick_optional(("foto_perfil", "profile_photo", "avatar", "avatar_url"))

	if id_col is None or name_col is None or email_col is None or password_col is None:
		with get_db_connection() as connection:
			cursor = connection.cursor()
			if id_col is None:
				cursor.execute("ALTER TABLE auth_usuarios ADD COLUMN id_usuario INT AUTO_INCREMENT PRIMARY KEY FIRST")
				id_col = "id_usuario"
			if name_col is None:
				cursor.execute("ALTER TABLE auth_usuarios ADD COLUMN nombre VARCHAR(150) NOT NULL DEFAULT ''")
				name_col = "nombre"
			if email_col is None:
				cursor.execute("ALTER TABLE auth_usuarios ADD COLUMN correo VARCHAR(150) NOT NULL DEFAULT ''")
				email_col = "correo"
			if password_col is None:
				cursor.execute("ALTER TABLE auth_usuarios ADD COLUMN password_hash VARCHAR(255) NULL")
				password_col = "password_hash"
			if profile_photo_col is None:
				cursor.execute("ALTER TABLE auth_usuarios ADD COLUMN foto_perfil LONGTEXT NULL")
				profile_photo_col = "foto_perfil"
			cursor.close()

	AUTH_USER_COLUMNS = {
		"id": id_col,
		"name": name_col,
		"visible_name": visible_name_col,
		"email": email_col,
		"visible_email": visible_email_col,
		"password": password_col,
		"profile_photo": profile_photo_col,
	}
	return AUTH_USER_COLUMNS


def _load_auth_user(user_id: int) -> dict | None:
	auth_cols = _get_auth_user_columns()
	name_expr = auth_cols.get("visible_name") or auth_cols["name"]
	email_expr = auth_cols.get("visible_email") or auth_cols["email"]
	photo_expr = auth_cols.get("profile_photo")
	photo_sql = f", {photo_expr} AS user_photo" if photo_expr else ""

	with get_db_connection() as connection:
		cursor = connection.cursor(dictionary=True)
		cursor.execute(
			f"""
			SELECT
				{auth_cols['id']} AS user_id,
				{name_expr} AS user_name,
				{email_expr} AS user_email
				{photo_sql}
			FROM auth_usuarios
			WHERE {auth_cols['id']}=%s
			LIMIT 1
			""",
			(user_id,),
		)
		row = cursor.fetchone()
		cursor.close()

	if not row:
		return None

	return {
		"id": row.get("user_id"),
		"name": row.get("user_name") or "Usuario",
		"email": row.get("user_email") or "",
		"photo": row.get("user_photo") or "",
	}


@app.before_request
def require_login_for_app():
	public_paths = {
		"/login",
		"/registro",
		"/api/auth/login",
		"/api/auth/register",
	}

	if request.path.startswith("/static/"):
		return

	if request.path in public_paths:
		return

	if request.path in {"/events.js", "/db-status"}:
		return

	if session.get("auth_user_id"):
		return

	if request.path.startswith("/api/"):
		return jsonify({"ok": False, "message": "No autenticado"}), 401

	return redirect(url_for("login_page"))


@app.get("/login")
def login_page():
	if session.get("auth_user_id"):
		return redirect(url_for("home"))
	return render_template("auth.html", mode="login")


@app.get("/registro")
def register_page():
	if session.get("auth_user_id"):
		return redirect(url_for("home"))
	return render_template("auth.html", mode="register")


@app.post("/api/auth/register")
def auth_register():
	data = request.get_json(silent=True) or {}
	nombre = (data.get("name") or "").strip()
	correo = _normalize_email(data.get("email") or "")
	password = data.get("password") or ""

	if not nombre or not correo or not password:
		return jsonify({"ok": False, "message": "Nombre, correo y contraseña son obligatorios"}), 400

	if len(password) < 8:
		return jsonify({"ok": False, "message": "La contraseña debe tener al menos 8 caracteres"}), 400

	if not _is_allowed_email(correo):
		return jsonify({"ok": False, "message": "Solo se permiten correos con terminación @inah.gob.mx"}), 400

	password_hash = generate_password_hash(password)

	try:
		ensure_core_tables()
		auth_cols = _get_auth_user_columns()
		email_col = auth_cols["email"]
		name_col = auth_cols["name"]
		password_col = auth_cols["password"]
		insert_columns = [name_col, email_col, password_col]
		insert_values = [nombre, correo, password_hash]
		if auth_cols.get("visible_name"):
			insert_columns.append(auth_cols["visible_name"])
			insert_values.append(nombre)
		if auth_cols.get("visible_email"):
			insert_columns.append(auth_cols["visible_email"])
			insert_values.append(correo)
		columns_sql = ", ".join(insert_columns)
		placeholders_sql = ", ".join(["%s"] * len(insert_values))
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				f"SELECT {auth_cols['id']} AS user_id FROM auth_usuarios WHERE {email_col}=%s",
				(correo,),
			)
			existing_user = cursor.fetchone()
			cursor.close()

			if existing_user:
				return jsonify({"ok": False, "message": "Este correo ya está registrado"}), 409

			cursor = connection.cursor()
			cursor.execute(
				f"""
				INSERT INTO auth_usuarios ({columns_sql})
				VALUES ({placeholders_sql})
				""",
				tuple(insert_values),
			)
			new_id = cursor.lastrowid
			cursor.close()

		session["auth_user_id"] = new_id
		session["auth_user_name"] = nombre
		session["auth_user_email"] = correo

		return jsonify(
			{
				"ok": True,
				"message": "Registro exitoso",
				"user": {"id": new_id, "name": nombre, "email": correo},
			}
		), 201
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500
	except Exception as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.post("/api/auth/login")
def auth_login():
	data = request.get_json(silent=True) or {}
	correo = _normalize_email(data.get("email") or "")
	password = data.get("password") or ""

	if not correo or not password:
		return jsonify({"ok": False, "message": "Correo y contraseña son obligatorios"}), 400

	try:
		ensure_core_tables()
		auth_cols = _get_auth_user_columns()
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				f"""
				SELECT
					{auth_cols['id']} AS user_id,
					{auth_cols['name']} AS user_name,
					{auth_cols['email']} AS user_email,
					{auth_cols['password']} AS user_password
				FROM auth_usuarios
				WHERE {auth_cols['email']}=%s
				""",
				(correo,),
			)
			user = cursor.fetchone()
			cursor.close()

		if not user or not user.get("user_password") or not check_password_hash(user["user_password"], password):
			return jsonify({"ok": False, "message": "Credenciales inválidas"}), 401

		session["auth_user_id"] = user["user_id"]
		session["auth_user_name"] = user["user_name"]
		session["auth_user_email"] = user["user_email"]

		return jsonify(
			{
				"ok": True,
				"message": "Inicio de sesión exitoso",
				"user": {"id": user["user_id"], "name": user["user_name"], "email": user["user_email"]},
			}
		), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500
	except Exception as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.post("/api/auth/logout")
def auth_logout():
	session.clear()
	return jsonify({"ok": True, "message": "Sesión cerrada"}), 200


@app.get("/api/auth/me")
def auth_me():
	user_id = session.get("auth_user_id")
	if not user_id:
		return jsonify({"ok": False, "message": "No autenticado"}), 401

	try:
		ensure_core_tables()
		user = _load_auth_user(int(user_id))
		if not user:
			session.clear()
			return jsonify({"ok": False, "message": "Usuario no encontrado"}), 404

		session["auth_user_name"] = user["name"]
		session["auth_user_email"] = user["email"]
	except Exception as err:
		return jsonify({"ok": False, "message": str(err)}), 500

	return jsonify(
		{
			"ok": True,
			"user": {
				"id": user["id"],
				"name": user["name"],
				"email": user["email"],
				"photo": user["photo"],
			},
		}
	), 200


@app.put("/api/auth/profile")
def auth_update_profile():
	user_id = session.get("auth_user_id")
	if not user_id:
		return jsonify({"ok": False, "message": "No autenticado"}), 401

	data = request.get_json(silent=True) or {}
	nombre = (data.get("name") or "").strip()
	photo_data_url = data.get("photoDataUrl")

	if not nombre:
		return jsonify({"ok": False, "message": "El nombre es obligatorio"}), 400

	if photo_data_url is not None:
		if not isinstance(photo_data_url, str) or not _is_valid_image_data_url(photo_data_url):
			return jsonify({"ok": False, "message": "Formato de imagen no válido"}), 400
		if len(photo_data_url) > 2_000_000:
			return jsonify({"ok": False, "message": "La imagen es demasiado grande"}), 400

	try:
		ensure_core_tables()
		auth_cols = _get_auth_user_columns()
		fields = [f"{auth_cols['name']}=%s"]
		values: list = [nombre]
		if auth_cols.get("visible_name"):
			fields.append(f"{auth_cols['visible_name']}=%s")
			values.append(nombre)
		if photo_data_url is not None and auth_cols.get("profile_photo"):
			fields.append(f"{auth_cols['profile_photo']}=%s")
			values.append(photo_data_url)

		values.append(user_id)

		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				f"""
				UPDATE auth_usuarios
				SET {', '.join(fields)}
				WHERE {auth_cols['id']}=%s
				""",
				tuple(values),
			)
			updated_rows = cursor.rowcount
			cursor.close()

		if updated_rows == 0:
			return jsonify({"ok": False, "message": "Usuario no encontrado"}), 404

		user = _load_auth_user(int(user_id))
		if not user:
			return jsonify({"ok": False, "message": "Usuario no encontrado"}), 404

		session["auth_user_name"] = user["name"]
		session["auth_user_email"] = user["email"]

		return jsonify({"ok": True, "message": "Perfil actualizado", "user": user}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.put("/api/auth/password")
def auth_change_password():
	user_id = session.get("auth_user_id")
	if not user_id:
		return jsonify({"ok": False, "message": "No autenticado"}), 401

	data = request.get_json(silent=True) or {}
	current_password = data.get("currentPassword") or ""
	new_password = data.get("newPassword") or ""

	if not current_password or not new_password:
		return jsonify({"ok": False, "message": "Debe proporcionar la contraseña actual y la nueva"}), 400

	if len(new_password) < 8:
		return jsonify({"ok": False, "message": "La nueva contraseña debe tener al menos 8 caracteres"}), 400

	try:
		ensure_core_tables()
		auth_cols = _get_auth_user_columns()
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				f"""
				SELECT {auth_cols['password']} AS user_password
				FROM auth_usuarios
				WHERE {auth_cols['id']}=%s
				LIMIT 1
				""",
				(user_id,),
			)
			user_row = cursor.fetchone()
			cursor.close()

			if not user_row or not user_row.get("user_password"):
				return jsonify({"ok": False, "message": "Usuario no encontrado"}), 404

			if not check_password_hash(user_row["user_password"], current_password):
				return jsonify({"ok": False, "message": "La contraseña actual es incorrecta"}), 401

			new_hash = generate_password_hash(new_password)
			cursor = connection.cursor()
			cursor.execute(
				f"""
				UPDATE auth_usuarios
				SET {auth_cols['password']}=%s
				WHERE {auth_cols['id']}=%s
				""",
				(new_hash, user_id),
			)
			cursor.close()

		return jsonify({"ok": True, "message": "Contraseña actualizada correctamente"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


def ensure_core_tables() -> None:
	statements = [
		"""
		CREATE TABLE IF NOT EXISTS auth_usuarios (
			id_usuario INT AUTO_INCREMENT PRIMARY KEY,
			nombre VARCHAR(150) NOT NULL,
			correo VARCHAR(150) NOT NULL UNIQUE,
			password_hash VARCHAR(255) NOT NULL,
			foto_perfil LONGTEXT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
		"""
		CREATE TABLE IF NOT EXISTS areas_departamentos (
			id_area INT AUTO_INCREMENT PRIMARY KEY,
			nombre_area VARCHAR(100) NOT NULL UNIQUE
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
		"""
		CREATE TABLE IF NOT EXISTS usuarios (
			id_usuario INT AUTO_INCREMENT PRIMARY KEY,
			nombre_completo VARCHAR(150) NOT NULL,
			rfc VARCHAR(13) NULL,
			correo_institucional VARCHAR(150) NULL,
			carrera VARCHAR(100) NULL,
			puesto VARCHAR(100) NULL,
			rol_sistema VARCHAR(50) NULL,
			id_area INT NULL,
			FOREIGN KEY (id_area) REFERENCES areas_departamentos(id_area)
				ON UPDATE CASCADE ON DELETE SET NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
		"""
		CREATE TABLE IF NOT EXISTS atencion_usuarios (
			id_atencion INT AUTO_INCREMENT PRIMARY KEY,
			id_usuario_solicitante INT NOT NULL,
			id_usuario_informatica INT NULL,
			tipo_solicitud VARCHAR(100) NOT NULL,
			fecha_solicitud DATE NOT NULL,
			hora_solicitud TIME NOT NULL,
			fecha_atencion DATE NULL,
			hora_atencion TIME NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (id_usuario_solicitante) REFERENCES usuarios(id_usuario)
				ON UPDATE CASCADE ON DELETE RESTRICT,
			FOREIGN KEY (id_usuario_informatica) REFERENCES usuarios(id_usuario)
				ON UPDATE CASCADE ON DELETE SET NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
		"""
		CREATE TABLE IF NOT EXISTS requisiciones_toner (
			id_requisicion INT AUTO_INCREMENT PRIMARY KEY,
			id_usuario_solicitante INT NOT NULL,
			modelo_impresora VARCHAR(100) NOT NULL,
			cartucho VARCHAR(100) NOT NULL,
			cantidad INT NOT NULL,
			fecha_entrega DATE NOT NULL,
			firma_toner_recibido VARCHAR(150) NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (id_usuario_solicitante) REFERENCES usuarios(id_usuario)
				ON UPDATE CASCADE ON DELETE RESTRICT
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
		"""
		CREATE TABLE IF NOT EXISTS tramites_correo (
			id_tramite INT AUTO_INCREMENT PRIMARY KEY,
			id_usuario_solicitante INT NOT NULL,
			folio_asignado VARCHAR(50) NOT NULL,
			tipo_solicitud VARCHAR(80) NOT NULL,
			fecha DATE NOT NULL,
			firma_solicitud VARCHAR(150) NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (id_usuario_solicitante) REFERENCES usuarios(id_usuario)
				ON UPDATE CASCADE ON DELETE RESTRICT
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
		"""
		CREATE TABLE IF NOT EXISTS registros_modulo (
			id_registro INT AUTO_INCREMENT PRIMARY KEY,
			modulo VARCHAR(60) NOT NULL,
			payload_json LONGTEXT NOT NULL,
			created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			INDEX idx_registros_modulo (modulo)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
		""",
	]

	with get_db_connection() as connection:
		cursor = connection.cursor()
		for statement in statements:
			cursor.execute(statement)

		cursor.execute(
			"""
			SELECT COUNT(*)
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'atencion_usuarios'
			  AND column_name = 'created_at'
			"""
		)
		if cursor.fetchone()[0] == 0:
			cursor.execute("ALTER TABLE atencion_usuarios ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP")

		cursor.execute(
			"""
			SELECT COUNT(*)
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'auth_usuarios'
			  AND column_name = 'foto_perfil'
			"""
		)
		if cursor.fetchone()[0] == 0:
			cursor.execute("ALTER TABLE auth_usuarios ADD COLUMN foto_perfil LONGTEXT NULL")

		cursor.execute(
			"""
			SELECT COUNT(*)
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'requisiciones_toner'
			  AND column_name = 'firma_toner_recibido'
			"""
		)
		if cursor.fetchone()[0] == 0:
			cursor.execute("ALTER TABLE requisiciones_toner ADD COLUMN firma_toner_recibido VARCHAR(150) NULL")

		cursor.execute(
			"""
			SELECT COUNT(*)
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'requisiciones_toner'
			  AND column_name = 'created_at'
			"""
		)
		if cursor.fetchone()[0] == 0:
			cursor.execute("ALTER TABLE requisiciones_toner ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP")

		cursor.execute(
			"""
			SELECT COUNT(*)
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'tramites_correo'
			  AND column_name = 'firma_solicitud'
			"""
		)
		if cursor.fetchone()[0] == 0:
			cursor.execute("ALTER TABLE tramites_correo ADD COLUMN firma_solicitud VARCHAR(150) NULL")

		cursor.execute(
			"""
			SELECT COUNT(*)
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			  AND table_name = 'tramites_correo'
			  AND column_name = 'created_at'
			"""
		)
		if cursor.fetchone()[0] == 0:
			cursor.execute("ALTER TABLE tramites_correo ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP")

		cursor.close()


def get_or_create_area(area_name: str | None) -> int | None:
	if not area_name:
		return None

	with get_db_connection() as connection:
		cursor = connection.cursor(dictionary=True)
		cursor.execute("SELECT id_area FROM areas_departamentos WHERE nombre_area=%s", (area_name,))
		row = cursor.fetchone()
		if row:
			cursor.close()
			return row["id_area"]

		cursor.close()
		cursor = connection.cursor()
		cursor.execute("INSERT INTO areas_departamentos (nombre_area) VALUES (%s)", (area_name,))
		new_id = cursor.lastrowid
		cursor.close()
		return new_id


def get_or_create_usuario(nombre: str, rfc: str = "", correo: str = "", area_name: str | None = None) -> int:
	area_id = get_or_create_area(area_name)

	with get_db_connection() as connection:
		cursor = connection.cursor(dictionary=True)
		if rfc:
			cursor.execute("SELECT id_usuario FROM usuarios WHERE rfc=%s LIMIT 1", (rfc,))
			row = cursor.fetchone()
			if row:
				cursor.close()
				return row["id_usuario"]

		cursor.execute(
			"""
			SELECT id_usuario
			FROM usuarios
			WHERE nombre_completo=%s
			  AND (id_area <=> %s) 
			LIMIT 1
			""",
			(nombre, area_id),
		)
		row = cursor.fetchone()
		if row:
			cursor.close()
			return row["id_usuario"]

		cursor.close()
		cursor = connection.cursor()
		cursor.execute(
			"""
			INSERT INTO usuarios (
				nombre_completo, rfc, correo_institucional, carrera, puesto, rol_sistema, id_area
			) VALUES (%s, %s, %s, %s, %s, %s, %s)
			""",
			(nombre, _normalize_optional(rfc), _normalize_optional(correo), None, None, "SOLICITANTE", area_id),
		)
		user_id = cursor.lastrowid
		cursor.close()
		return user_id


def _map_correo_tipo(movimiento: str) -> str:
	mapping = {
		"Alta": "ALTA",
		"Baja": "BAJA",
		"Revisión de Contraseña": "REVISION_CONTRASENA",
		"Actualización de firma": "ACTUALIZACION_FIRMA_WEB",
	}
	return mapping.get(movimiento, "ALTA")


def _display_correo_tipo(tipo_solicitud: str) -> str:
	mapping = {
		"ALTA": "Alta",
		"BAJA": "Baja",
		"REVISION_CONTRASENA": "Revisión de Contraseña",
		"ACTUALIZACION_FIRMA_WEB": "Actualización de firma",
	}
	return mapping.get(tipo_solicitud, tipo_solicitud)


def _is_valid_module(module_name: str) -> bool:
	return module_name in ALLOWED_MODULES




def _parse_quarter_params(year_raw: str | None, quarter_raw: str | None):
	today = date.today()
	year = int(year_raw) if year_raw else today.year
	quarter = int(quarter_raw) if quarter_raw else ((today.month - 1) // 3) + 1

	if quarter < 1 or quarter > 4:
		raise ValueError("El trimestre debe estar entre 1 y 4")

	start_month = (quarter - 1) * 3 + 1
	start_date = date(year, start_month, 1)
	if quarter == 4:
		end_date = date(year + 1, 1, 1)
	else:
		end_date = date(year, start_month + 3, 1)

	return year, quarter, start_date, end_date


def _display_module_name(module_name: str) -> str:
	labels = {
		"usuarios": "Usuarios",
		"correos": "Correos",
		"toners": "Toners",
		"idf": "Mantenimiento de IDF",
		"mantenimiento": "Mantenimiento de equipos",
		"prestamos": "Prestamos",
		"refrendo": "Refrendo",
		"resguardo": "Resguardo",
		"resguardo_inventario": "Resguardo de inventario",
		"respaldo": "Respaldo",
		"salidas": "Salidas",
		"ligas_eventos": "Ligas en linea",
		"inventario": "Inventario",
	}
	return labels.get(module_name, module_name.replace("_", " ").title())


def _build_pdf_document(title: str, subtitle: str, headers: list[str], rows: list[list[str]]) -> bytes:
	if not REPORTLAB_AVAILABLE:
		raise RuntimeError("La libreria reportlab no esta instalada")

	buffer = io.BytesIO()
	doc = SimpleDocTemplate(
		buffer,
		pagesize=landscape(A4),
		rightMargin=24,
		leftMargin=24,
		topMargin=24,
		bottomMargin=24,
	)
	styles = getSampleStyleSheet()

	table_data = [headers]
	if rows:
		table_data.extend(rows)
	else:
		table_data.append(["Sin datos disponibles"] + [""] * (len(headers) - 1))

	table = Table(table_data, repeatRows=1)
	table.setStyle(
		TableStyle(
			[
				("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f2937")),
				("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
				("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
				("FONTSIZE", (0, 0), (-1, -1), 8),
				("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d1d5db")),
				("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
				("VALIGN", (0, 0), (-1, -1), "TOP"),
			]
		)
	)

	elements = [
		Paragraph(title, styles["Title"]),
		Spacer(1, 6),
		Paragraph(subtitle, styles["Normal"]),
		Spacer(1, 12),
		table,
	]

	doc.build(elements)
	pdf_bytes = buffer.getvalue()
	buffer.close()
	return pdf_bytes


def _build_quarterly_presentation_pdf(
	title: str,
	subtitle: str,
	breakdown: list[dict],
	total_general: int,
) -> bytes:
	if not REPORTLAB_AVAILABLE:
		raise RuntimeError("La libreria reportlab no esta instalada")

	buffer = io.BytesIO()
	doc = SimpleDocTemplate(
		buffer,
		pagesize=landscape(A4),
		rightMargin=20,
		leftMargin=20,
		topMargin=20,
		bottomMargin=20,
	)

	title_style = ParagraphStyle(
		"QuarterTitle",
		fontName="Helvetica-Bold",
		fontSize=26,
		leading=30,
		textColor=colors.white,
	)
	subtitle_style = ParagraphStyle(
		"QuarterSubtitle",
		fontName="Helvetica",
		fontSize=11,
		leading=14,
		textColor=colors.white,
	)
	head_style = ParagraphStyle(
		"SectionHead",
		fontName="Helvetica-Bold",
		fontSize=13,
		textColor=colors.HexColor("#0f172a"),
	)
	body_style = ParagraphStyle(
		"Body",
		fontName="Helvetica",
		fontSize=9,
		leading=12,
	)

	banner = Table(
		[[Paragraph(title, title_style)], [Paragraph(subtitle, subtitle_style)]],
		colWidths=[doc.width],
	)
	banner.setStyle(
		TableStyle(
			[
				("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#1e3a8a")),
				("LEFTPADDING", (0, 0), (-1, -1), 18),
				("RIGHTPADDING", (0, 0), (-1, -1), 18),
				("TOPPADDING", (0, 0), (-1, -1), 14),
				("BOTTOMPADDING", (0, 0), (-1, -1), 12),
			]
		)
	)

	kpi_cards = [
		[
			Paragraph("<b>Total general</b><br/><font size='18'>%s</font>" % total_general, body_style),
		]
	]
	kpi_table = Table(kpi_cards, colWidths=[doc.width])
	kpi_table.setStyle(
		TableStyle(
			[
				("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#eef2ff")),
				("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#c7d2fe")),
				("INNERGRID", (0, 0), (-1, -1), 1, colors.HexColor("#c7d2fe")),
				("VALIGN", (0, 0), (-1, -1), "TOP"),
				("LEFTPADDING", (0, 0), (-1, -1), 10),
				("RIGHTPADDING", (0, 0), (-1, -1), 10),
				("TOPPADDING", (0, 0), (-1, -1), 8),
				("BOTTOMPADDING", (0, 0), (-1, -1), 8),
			]
		)
	)

	module_cells = []
	for item in breakdown:
		module_cells.append(
			Paragraph(
				"<b>%s</b><br/>Total del periodo: %s"
				% (_display_module_name(item.get("modulo", "-")), item.get("total", 0)),
				body_style,
			)
		)

	while len(module_cells) % 3 != 0:
		module_cells.append(Paragraph("", body_style))

	module_rows = [module_cells[idx : idx + 3] for idx in range(0, len(module_cells), 3)]
	modules_table = Table(module_rows, colWidths=[doc.width / 3.0] * 3)
	modules_table.setStyle(
		TableStyle(
			[
				("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fafc")),
				("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#dbeafe")),
				("INNERGRID", (0, 0), (-1, -1), 0.8, colors.HexColor("#dbeafe")),
				("VALIGN", (0, 0), (-1, -1), "TOP"),
				("LEFTPADDING", (0, 0), (-1, -1), 10),
				("RIGHTPADDING", (0, 0), (-1, -1), 10),
				("TOPPADDING", (0, 0), (-1, -1), 8),
				("BOTTOMPADDING", (0, 0), (-1, -1), 8),
			]
		)
	)

	elements = [
		banner,
		Spacer(1, 14),
			Paragraph("Resumen", head_style),
		Spacer(1, 6),
		kpi_table,
		Spacer(1, 12),
		Paragraph("Registros", head_style),
		Spacer(1, 6),
		modules_table,
	]

	doc.build(elements)
	pdf_bytes = buffer.getvalue()
	buffer.close()
	return pdf_bytes


def _normalize_cell(value):
	if value is None:
		return "-"
	if isinstance(value, list):
		return ", ".join(str(item) for item in value) if value else "-"
	value = str(value).strip()
	return value if value else "-"


def _get_generic_module_rows(module_name: str, selected_fields: list[str], limit: int = 500):
	with get_db_connection() as connection:
		cursor = connection.cursor(dictionary=True)
		cursor.execute(
			"""
			SELECT id_registro, payload_json
			FROM registros_modulo
			WHERE modulo=%s
			ORDER BY id_registro DESC
			LIMIT %s
			""",
			(module_name, limit),
		)
		rows = cursor.fetchall()
		cursor.close()

	table_rows = []
	for row in rows:
		try:
			payload = json.loads(row["payload_json"]) if row["payload_json"] else {}
		except (TypeError, json.JSONDecodeError):
			payload = {}

		if not isinstance(payload, dict):
			payload = {}

		table_rows.append([_normalize_cell(row["id_registro"])] + [_normalize_cell(payload.get(field)) for field in selected_fields])

	return table_rows


def _get_form_report_table(form_name: str):
	if form_name == "usuarios":
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT
					a.id_atencion,
					a.fecha_solicitud,
					a.hora_solicitud,
					u.nombre_completo,
					COALESCE(ar.nombre_area, '') AS area,
					a.tipo_solicitud
				FROM atencion_usuarios a
				JOIN usuarios u ON u.id_usuario = a.id_usuario_solicitante
				LEFT JOIN areas_departamentos ar ON ar.id_area = u.id_area
				ORDER BY a.id_atencion DESC
				LIMIT 500
				"""
			)
			rows = cursor.fetchall()
			cursor.close()

		headers = ["ID", "Fecha", "Hora", "Solicitante", "Area", "Tipo"]
		table_rows = [
			[
				_normalize_cell(row["id_atencion"]),
				_normalize_cell(row["fecha_solicitud"]),
				_normalize_cell(str(row["hora_solicitud"])[:5] if row["hora_solicitud"] else ""),
				_normalize_cell(row["nombre_completo"]),
				_normalize_cell(row["area"]),
				_normalize_cell(row["tipo_solicitud"]),
			]
			for row in rows
		]
		return "Atencion a Usuarios", headers, table_rows

	if form_name == "correos":
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT
					t.id_tramite,
					t.fecha,
					t.tipo_solicitud,
					u.nombre_completo,
					COALESCE(u.rfc, '') AS rfc,
					COALESCE(u.correo_institucional, '') AS correo_institucional
				FROM tramites_correo t
				JOIN usuarios u ON u.id_usuario = t.id_usuario_solicitante
				ORDER BY t.id_tramite DESC
				LIMIT 500
				"""
			)
			rows = cursor.fetchall()
			cursor.close()

		headers = ["ID", "Fecha", "Tipo", "Solicitante", "RFC", "Correo"]
		table_rows = [
			[
				_normalize_cell(row["id_tramite"]),
				_normalize_cell(row["fecha"]),
				_normalize_cell(_display_correo_tipo(row["tipo_solicitud"])),
				_normalize_cell(row["nombre_completo"]),
				_normalize_cell(row["rfc"]),
				_normalize_cell(row["correo_institucional"]),
			]
			for row in rows
		]
		return "Solicitud de Correo", headers, table_rows

	if form_name == "toners":
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT
					r.id_requisicion,
					r.fecha_entrega,
					u.nombre_completo,
					r.modelo_impresora,
					r.cartucho,
					r.cantidad
				FROM requisiciones_toner r
				JOIN usuarios u ON u.id_usuario = r.id_usuario_solicitante
				ORDER BY r.id_requisicion DESC
				LIMIT 500
				"""
			)
			rows = cursor.fetchall()
			cursor.close()

		headers = ["ID", "Fecha", "Solicitante", "Modelo", "Cartucho", "Cantidad"]
		table_rows = [
			[
				_normalize_cell(row["id_requisicion"]),
				_normalize_cell(row["fecha_entrega"]),
				_normalize_cell(row["nombre_completo"]),
				_normalize_cell(row["modelo_impresora"]),
				_normalize_cell(row["cartucho"]),
				_normalize_cell(row["cantidad"]),
			]
			for row in rows
		]
		return "Requisicion de Toners", headers, table_rows

	if form_name in FORM_TO_MODULE:
		module_fields = {
			"mantenimiento": ["fecha_mantenimiento", "responsable_mantenimiento", "area", "tipo_equipo", "usuario_equipo"],
			"refrendo": ["fecha", "folio", "nombre", "tipoSolicitud", "firmaAtencion"],
			"resguardo": ["nombreResguardante", "areaDepartamento", "descripcionEquipo", "fechaEntrega", "firmaRecibido"],
			"respaldo": ["tipoEquipo", "nombreResguardante", "nombreArea", "fechaRespaldo", "folio"],
			"idf": ["area", "ubicacion", "tipoMantenimiento", "fechaProgramada", "responsable"],
			"prestamos": ["fechaPrestamo", "horaDesde", "horaHasta", "fechaEntrega", "maestro", "aula", "numeroControl", "entregoCredencial"],
			"salidas": ["nombreSolicitante", "actividad", "fechaPrestamo", "fechaEntrega", "entregaPuntual"],
			"ligas_eventos": ["tipoEvento", "fechaRegistro", "fechaEvento", "horaEvento", "solicitanteNombre", "ligaEvento"],
			"inventario": ["codigoInventario", "descripcion", "categoria", "cantidad", "estatus"],
		}
		pretty_titles = {
			"mantenimiento": "Mantenimiento de Equipos",
			"refrendo": "Refrendo de Credencial",
			"resguardo": "Resguardo de Equipos",
			"respaldo": "Respaldo de Datos",
			"idf": "Mantenimiento IDF",
			"prestamos": "Prestamos de Equipos",
			"salidas": "Vale de Salidas",
			"ligas_eventos": "Registro de Ligas en Linea",
			"inventario": "Resguardo de Inventario",
		}

		selected_fields = module_fields[form_name]
		headers = ["ID"] + [field for field in selected_fields]
		table_rows = _get_generic_module_rows(FORM_TO_MODULE[form_name], selected_fields)
		return pretty_titles[form_name], headers, table_rows

	raise ValueError("Formulario no valido")


def _get_quarterly_breakdown(start_date, end_date):
	module_order = ["usuarios", "correos", "toners"] + sorted(ALLOWED_MODULES)
	totals = {module_name: 0 for module_name in module_order}

	with get_db_connection() as connection:
		cursor = connection.cursor(dictionary=True)

		cursor.execute(
			"""
			SELECT COUNT(*) AS total
			FROM atencion_usuarios
			WHERE created_at >= %s AND created_at < %s
			""",
			(start_date, end_date),
		)
		usuarios_row = cursor.fetchone()
		totals["usuarios"] = int(usuarios_row["total"] or 0)

		cursor.execute(
			"""
			SELECT COUNT(*) AS total
			FROM tramites_correo
			WHERE created_at >= %s AND created_at < %s
			""",
			(start_date, end_date),
		)
		correos_total = int(cursor.fetchone()["total"] or 0)
		totals["correos"] = correos_total

		cursor.execute(
			"""
			SELECT COUNT(*) AS total
			FROM requisiciones_toner
			WHERE created_at >= %s AND created_at < %s
			""",
			(start_date, end_date),
		)
		toners_total = int(cursor.fetchone()["total"] or 0)
		totals["toners"] = toners_total

		cursor.execute(
			"""
			SELECT modulo, payload_json
			FROM registros_modulo
			WHERE created_at >= %s AND created_at < %s
			""",
			(start_date, end_date),
		)
		for row in cursor.fetchall():
			module_name = row["modulo"]
			if module_name not in totals:
				continue

			totals[module_name] += 1

			try:
				payload = json.loads(row["payload_json"]) if row["payload_json"] else {}
			except (TypeError, json.JSONDecodeError):
				payload = {}

			if not isinstance(payload, dict):
				payload = {}

		cursor.close()

	breakdown = [
		{
			"modulo": module_name,
			"total": totals[module_name],
		}
		for module_name in module_order
	]
	total_general = sum(item["total"] for item in breakdown)

	return breakdown, total_general


@app.get("/")
def home():
	return render_template("index.html")


@app.get("/events.js")
def events_script():
	
	return send_from_directory(BASE_DIR, "events.js")


@app.get("/db-status")
def db_status():
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute("SELECT 1")
			cursor.fetchone()
			cursor.close()
		return jsonify({"ok": True, "message": "Conexion a MySQL exitosa"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/dashboard")
def dashboard():
	try:
		ensure_core_tables()
		from datetime import datetime, timedelta
		
		days_back = 30
		start_date = datetime.now() - timedelta(days=days_back)
		now = datetime.now()
		
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			
			# Total de registros en los últimos 30 días
			cursor.execute(
				"""
				SELECT COUNT(*) AS total FROM atencion_usuarios
				WHERE created_at >= %s
				UNION ALL
				SELECT COUNT(*) FROM tramites_correo WHERE created_at >= %s
				UNION ALL
				SELECT COUNT(*) FROM requisiciones_toner WHERE created_at >= %s
				UNION ALL
				SELECT COUNT(*) FROM registros_modulo WHERE created_at >= %s
				""",
				(start_date, start_date, start_date, start_date)
			)
			total_registros = sum(row["total"] for row in cursor.fetchall())
			
			# Servicios activos (usuarios sin completar)
			cursor.execute(
				"""
				SELECT COUNT(*) AS total FROM atencion_usuarios
				WHERE (fecha_atencion IS NULL OR hora_atencion IS NULL)
				""",
			)
			servicios_activos = int(cursor.fetchone()["total"] or 0)
			
			# Préstamos activos: contar únicamente registros del módulo salidas.
			# Si el préstamo ya venció y no fue devuelto, deja de contarse como activo.
			cursor.execute(
				"""
				SELECT id_registro, payload_json
				FROM registros_modulo
				WHERE modulo = 'salidas'
				"""
			)
			salidas_rows = cursor.fetchall()
			prestamos_activos = 0
			prestamos_por_vencer = []
			prestamos_no_devueltos = []
			vencimiento_soon = now + timedelta(days=3)

			for row in salidas_rows:
				try:
					payload = json.loads(row["payload_json"]) if row["payload_json"] else {}
				except (TypeError, json.JSONDecodeError):
					payload = {}

				if not isinstance(payload, dict):
					payload = {}

				fecha_devolucion = (payload.get("fechaDevolucion") or "").strip()
				hora_devolucion = (payload.get("horaDevolucion") or "").strip()
				firma_recibe = (payload.get("firmaRecibe") or "").strip()
				firma_conformidad = (payload.get("firmaConformidad") or "").strip()
				devolucion_completa = bool(fecha_devolucion and hora_devolucion and firma_recibe and firma_conformidad)

				if devolucion_completa:
					continue

				beneficiario = (payload.get("nombreSolicitante") or payload.get("beneficiarioNombre") or "Desconocido").strip()
				fecha_vencimiento_raw = (payload.get("fechaEntrega") or "").strip()
				hora_vencimiento_raw = (payload.get("horaEntrega") or "").strip()
				fecha_vencimiento = None

				if fecha_vencimiento_raw:
					try:
						hora_vencimiento = hora_vencimiento_raw if hora_vencimiento_raw else "23:59"
						fecha_vencimiento = datetime.strptime(
							f"{fecha_vencimiento_raw} {hora_vencimiento}",
							"%Y-%m-%d %H:%M",
						)
					except ValueError:
						fecha_vencimiento = None

				if fecha_vencimiento and fecha_vencimiento < now:
					prestamos_no_devueltos.append(
						{
							"id": row["id_registro"],
							"beneficiario": beneficiario,
							"fecha": fecha_vencimiento.strftime("%Y-%m-%d %H:%M"),
						}
					)
					continue

				prestamos_activos += 1

				if fecha_vencimiento and fecha_vencimiento <= vencimiento_soon:
					prestamos_por_vencer.append(
						{
							"id": row["id_registro"],
							"beneficiario": beneficiario,
							"fecha": fecha_vencimiento.strftime("%Y-%m-%d %H:%M"),
						}
					)
			
			# Equipos en mantenimiento (sin completar)
			cursor.execute(
				"""
				SELECT COUNT(*) AS total FROM registros_modulo
				WHERE modulo = 'mantenimiento'
				AND (
					JSON_EXTRACT(payload_json, '$.estado') IS NULL
					OR JSON_EXTRACT(payload_json, '$.estado') NOT IN ('Completado', 'completado', 'Finalizado')
				)
				""",
			)
			equipos_mantenimiento = int(cursor.fetchone()["total"] or 0)
			
			# Alertas: Próximo reporte trimestral
			current_quarter = ((now.month - 1) // 3) + 1
			next_quarter_month = (current_quarter * 3) + 1
			if next_quarter_month > 12:
				next_quarter_month -= 12
				next_quarter_year = now.year + 1
			else:
				next_quarter_year = now.year
			
			next_report = datetime(next_quarter_year, next_quarter_month, 1)
			days_to_report = (next_report - now).days
			
			alerts = []
			if days_to_report <= 7:
				alerts.append({
					"tipo": "reporte",
					"titulo": "Reporte trimestral próximo",
					"descripcion": f"Reporte T{current_quarter + 1 if current_quarter < 4 else 1} vence en {days_to_report} día(s)",
					"severidad": "alta" if days_to_report <= 3 else "media"
				})
			
			if len(prestamos_por_vencer) > 0:
				alerts.append({
					"tipo": "prestamos",
					"titulo": f"{len(prestamos_por_vencer)} préstamo(s) por vencer",
					"descripcion": f"{prestamos_por_vencer[0]['beneficiario']} · vence {prestamos_por_vencer[0]['fecha']}",
					"severidad": "media"
				})

			if len(prestamos_no_devueltos) > 0:
				alerts.append({
					"tipo": "prestamos",
					"titulo": f"{len(prestamos_no_devueltos)} préstamo(s) no devuelto(s)",
					"descripcion": f"{prestamos_no_devueltos[0]['beneficiario']} · venció {prestamos_no_devueltos[0]['fecha']}",
					"severidad": "alta"
				})
			
			# Actividad reciente (últimos 10 registros)
			cursor.execute(
				"""
				SELECT
					'usuario' AS tipo,
					a.id_atencion AS id,
					CONCAT('Solicitud: ', u.nombre_completo) AS descripcion,
					a.created_at AS fecha
				FROM atencion_usuarios a
				LEFT JOIN usuarios u ON a.id_usuario_solicitante = u.id_usuario
				UNION ALL
				SELECT
					'correo' AS tipo,
					c.id_tramite AS id,
					CONCAT('Correo: ', c.tipo_solicitud) AS descripcion,
					c.created_at AS fecha
				FROM tramites_correo c
				UNION ALL
				SELECT
					'toner' AS tipo,
					t.id_requisicion AS id,
					CONCAT('Toner: ', t.cartucho) AS descripcion,
					t.created_at AS fecha
				FROM requisiciones_toner t
				UNION ALL
				SELECT
					r.modulo AS tipo,
					r.id_registro AS id,
					r.modulo AS descripcion,
					COALESCE(r.updated_at, r.created_at) AS fecha
				FROM registros_modulo r
				ORDER BY fecha DESC
				LIMIT 10
				"""
			)
			actividad_reciente = []
			
			
			nombre_modulos = {
				'prestamos': 'Préstamo de Equipo',
				'resguardo': 'Resguardo de Equipos y Accesorios',
				'idf': 'Mantenimiento de IDF',
				'mantenimiento': 'Mantenimiento de Equipos',
				'refrendo': 'Refrendo de Credencial',
				'respaldo': 'Respaldo de Datos',
				'salidas': 'Vale de Salidas',
				'ligas_eventos': 'Registro de Ligas en Linea',
				'resguardo_inventario': 'Resguardo de Inventario',
				'inventario': 'Inventario'
			}
			
			for row in cursor.fetchall():
				descripcion = row["descripcion"]
				
				# Mapear nombres técnicos si es de registros_modulo
				if row["tipo"] in nombre_modulos:
					descripcion = nombre_modulos[row["tipo"]]
				
				fecha_obj = row["fecha"]
				if fecha_obj is None:
					tiempo_str = "sin fecha"
					actividad_reciente.append(
						{
							"tipo": row["tipo"],
							"descripcion": descripcion,
							"tiempo": tiempo_str,
						}
					)
					continue

				tiempo_atras = now - fecha_obj
				
				if tiempo_atras.days > 0:
					tiempo_str = f"hace {tiempo_atras.days}d"
				elif tiempo_atras.seconds > 3600:
					tiempo_str = f"hace {tiempo_atras.seconds // 3600}h"
				elif tiempo_atras.seconds > 60:
					tiempo_str = f"hace {tiempo_atras.seconds // 60}m"
				else:
					tiempo_str = "hace unos segundos"
				
				actividad_reciente.append({
					"tipo": row["tipo"],
					"descripcion": descripcion,
					"tiempo": tiempo_str
				})
			
			cursor.close()
		
		return jsonify({
			"ok": True,
			"total_registros": total_registros,
			"servicios_activos": servicios_activos,
			"prestamos_activos": prestamos_activos,
			"equipos_mantenimiento": equipos_mantenimiento,
			"alertas": alerts,
			"actividad_reciente": actividad_reciente
		}), 200
	except Exception as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/usuarios")
def list_usuarios():
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT
					a.id_atencion AS id,
					a.fecha_solicitud,
					a.hora_solicitud,
					u.nombre_completo AS nombre_solicitante,
					COALESCE(ar.nombre_area, '') AS area,
					a.tipo_solicitud,
					a.fecha_atencion,
					a.hora_atencion,
					a.created_at,
					CASE
						WHEN a.fecha_atencion IS NOT NULL AND a.hora_atencion IS NOT NULL THEN 'Completado'
						ELSE 'Pendiente'
					END AS estado
				FROM atencion_usuarios a
				JOIN usuarios u ON u.id_usuario = a.id_usuario_solicitante
				LEFT JOIN areas_departamentos ar ON ar.id_area = u.id_area
				ORDER BY a.id_atencion DESC
				"""
			)
			rows = cursor.fetchall()
			cursor.close()

		data = [
			{
				"id": row["id"],
				"fechaSolicitud": row["fecha_solicitud"].isoformat() if row["fecha_solicitud"] else "",
				"horaSolicitud": str(row["hora_solicitud"])[:5] if row["hora_solicitud"] else "",
				"nombreSolicitante": row["nombre_solicitante"],
				"area": row["area"],
				"tipoSolicitud": row["tipo_solicitud"],
				"fechaAtencion": row["fecha_atencion"].isoformat() if row["fecha_atencion"] else "",
				"horaAtencion": str(row["hora_atencion"])[:5] if row["hora_atencion"] else "",
				"estado": row["estado"],
				"createdAt": row["created_at"].isoformat(sep=" ") if row["created_at"] else "",
			}
			for row in rows
		]
		return jsonify({"ok": True, "data": data}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.post("/api/usuarios")
def create_usuario():
	payload = request.get_json(silent=True) or {}
	required = ["fechaSolicitud", "horaSolicitud", "nombreSolicitante", "tipoSolicitud"]
	for field in required:
		if not payload.get(field):
			return jsonify({"ok": False, "message": f"Falta el campo {field}"}), 400

	try:
		ensure_core_tables()
		solicitante_id = get_or_create_usuario(
			nombre=payload.get("nombreSolicitante", ""),
			area_name=payload.get("area", ""),
		)

		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				INSERT INTO atencion_usuarios (
					id_usuario_solicitante, id_usuario_informatica, tipo_solicitud,
					fecha_solicitud, hora_solicitud, fecha_atencion, hora_atencion
				) VALUES (%s, %s, %s, %s, %s, %s, %s)
				""",
				(
					solicitante_id,
					solicitante_id,
					payload.get("tipoSolicitud"),
					payload.get("fechaSolicitud"),
					payload.get("horaSolicitud"),
					_normalize_optional(payload.get("fechaAtencion")),
					_normalize_optional(payload.get("horaAtencion")),
				),
			)
			new_id = cursor.lastrowid
			cursor.close()

		return jsonify({"ok": True, "id": new_id}), 201
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.put("/api/usuarios/<int:record_id>")
def update_usuario(record_id: int):
	payload = request.get_json(silent=True) or {}
	required = ["fechaSolicitud", "horaSolicitud", "nombreSolicitante", "tipoSolicitud"]
	for field in required:
		if not payload.get(field):
			return jsonify({"ok": False, "message": f"Falta el campo {field}"}), 400

	try:
		ensure_core_tables()
		solicitante_id = get_or_create_usuario(
			nombre=payload.get("nombreSolicitante", ""),
			area_name=payload.get("area", ""),
		)

		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute("SELECT id_atencion, id_usuario_informatica FROM atencion_usuarios WHERE id_atencion=%s", (record_id,))
			existing = cursor.fetchone()
			cursor.close()

			if not existing:
				return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

			cursor = connection.cursor()
			cursor.execute(
				"""
				UPDATE atencion_usuarios
				SET id_usuario_solicitante=%s,
					id_usuario_informatica=%s,
					tipo_solicitud=%s,
					fecha_solicitud=%s,
					hora_solicitud=%s,
					fecha_atencion=%s,
					hora_atencion=%s
				WHERE id_atencion=%s
				""",
				(
					solicitante_id,
					existing["id_usuario_informatica"] or solicitante_id,
					payload.get("tipoSolicitud"),
					payload.get("fechaSolicitud"),
					payload.get("horaSolicitud"),
					_normalize_optional(payload.get("fechaAtencion")),
					_normalize_optional(payload.get("horaAtencion")),
					record_id,
				),
			)
			cursor.close()

		return jsonify({"ok": True, "message": "Registro actualizado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.delete("/api/usuarios/<int:record_id>")
def delete_usuario(record_id: int):
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute("DELETE FROM atencion_usuarios WHERE id_atencion=%s", (record_id,))
			deleted_rows = cursor.rowcount
			cursor.close()

		if deleted_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro eliminado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/correos")
def list_correos():
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT
					t.id_tramite AS id,
					t.tipo_solicitud,
					t.folio_asignado,
					t.fecha,
					t.firma_solicitud,
					created_at,
					u.nombre_completo,
					COALESCE(u.rfc, '') AS rfc,
					COALESCE(u.correo_institucional, '') AS correo_institucional
				FROM tramites_correo t
				JOIN usuarios u ON u.id_usuario = t.id_usuario_solicitante
				ORDER BY t.id_tramite DESC
				"""
			)
			rows = cursor.fetchall()
			cursor.close()

		data = [
			{
				"id": row["id"],
				"movimiento": _display_correo_tipo(row["tipo_solicitud"]),
				"nombreSolicitante": row["nombre_completo"],
				"rfc": row["rfc"],
				"correoInstitucional": row["correo_institucional"],
				"firmaSolicitud": row["firma_solicitud"] or "",
				"folioAsignado": row["folio_asignado"],
				"fecha": row["fecha"].isoformat() if row["fecha"] else "",
				"createdAt": row["created_at"].isoformat(sep=" ") if row["created_at"] else "",
			}
			for row in rows
		]
		return jsonify({"ok": True, "data": data}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.post("/api/correos")
def create_correo():
	payload = request.get_json(silent=True) or {}
	required = ["movimiento", "nombreSolicitante", "rfc", "correoInstitucional"]
	for field in required:
		if not payload.get(field):
			return jsonify({"ok": False, "message": f"Falta el campo {field}"}), 400

	try:
		ensure_core_tables()
		solicitante_id = get_or_create_usuario(
			nombre=payload.get("nombreSolicitante", ""),
			rfc=payload.get("rfc", ""),
			correo=payload.get("correoInstitucional", ""),
		)
		tipo_solicitud = _map_correo_tipo(payload.get("movimiento", ""))

		folio = f"COR-{date.today().strftime('%Y%m%d')}-{solicitante_id}"
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				INSERT INTO tramites_correo (
					id_usuario_solicitante, folio_asignado, tipo_solicitud, fecha, firma_solicitud
				) VALUES (%s, %s, %s, %s, %s)
				""",
				(solicitante_id, folio, tipo_solicitud, date.today().isoformat(), _normalize_optional(payload.get("firmaSolicitud"))),
			)
			new_id = cursor.lastrowid
			cursor.close()

		return jsonify({"ok": True, "id": new_id}), 201
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.put("/api/correos/<int:record_id>")
def update_correo(record_id: int):
	payload = request.get_json(silent=True) or {}
	required = ["movimiento", "nombreSolicitante", "rfc", "correoInstitucional"]
	for field in required:
		if not payload.get(field):
			return jsonify({"ok": False, "message": f"Falta el campo {field}"}), 400

	try:
		ensure_core_tables()
		solicitante_id = get_or_create_usuario(
			nombre=payload.get("nombreSolicitante", ""),
			rfc=payload.get("rfc", ""),
			correo=payload.get("correoInstitucional", ""),
		)
		tipo_solicitud = _map_correo_tipo(payload.get("movimiento", ""))

		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				UPDATE tramites_correo
				SET id_usuario_solicitante=%s,
					tipo_solicitud=%s,
					firma_solicitud=%s
				WHERE id_tramite=%s
				""",
				(solicitante_id, tipo_solicitud, _normalize_optional(payload.get("firmaSolicitud")), record_id),
			)
			updated_rows = cursor.rowcount
			cursor.close()

		if updated_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro actualizado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.delete("/api/correos/<int:record_id>")
def delete_correo(record_id: int):
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute("DELETE FROM tramites_correo WHERE id_tramite=%s", (record_id,))
			deleted_rows = cursor.rowcount
			cursor.close()

		if deleted_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro eliminado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/toners")
def list_toners():
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT
					r.id_requisicion AS id,
					u.nombre_completo,
					r.cantidad,
					r.modelo_impresora,
					r.cartucho,
					r.fecha_entrega,
					r.created_at,
					COALESCE(r.firma_toner_recibido, '') AS firma_toner_recibido
				FROM requisiciones_toner r
				JOIN usuarios u ON u.id_usuario = r.id_usuario_solicitante
				ORDER BY r.id_requisicion DESC
				"""
			)
			rows = cursor.fetchall()
			cursor.close()

		data = [
			{
				"id": row["id"],
				"nombreSolicitante": row["nombre_completo"],
				"cantidad": row["cantidad"],
				"modeloImpresora": row["modelo_impresora"],
				"cartucho": row["cartucho"],
				"fechaEntrega": row["fecha_entrega"].isoformat() if row["fecha_entrega"] else "",
				"firmaRecibido": row["firma_toner_recibido"] or "",
				"createdAt": row["created_at"].isoformat(sep=" ") if row["created_at"] else "",
			}
			for row in rows
		]
		return jsonify({"ok": True, "data": data}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.post("/api/toners")
def create_toner():
	payload = request.get_json(silent=True) or {}
	required = ["nombreSolicitante", "cantidad", "modeloImpresora", "cartucho", "fechaEntrega"]
	for field in required:
		if not payload.get(field):
			return jsonify({"ok": False, "message": f"Falta el campo {field}"}), 400

	try:
		ensure_core_tables()
		solicitante_id = get_or_create_usuario(nombre=payload.get("nombreSolicitante", ""))
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				INSERT INTO requisiciones_toner (
					id_usuario_solicitante, modelo_impresora, cartucho, cantidad, fecha_entrega, firma_toner_recibido
				) VALUES (%s, %s, %s, %s, %s, %s)
				""",
				(
					solicitante_id,
					payload.get("modeloImpresora"),
					payload.get("cartucho"),
					int(payload.get("cantidad")),
					payload.get("fechaEntrega"),
					_normalize_optional(payload.get("firmaRecibido")),
				),
			)
			new_id = cursor.lastrowid
			cursor.close()
		return jsonify({"ok": True, "id": new_id}), 201
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.put("/api/toners/<int:record_id>")
def update_toner(record_id: int):
	payload = request.get_json(silent=True) or {}
	required = ["nombreSolicitante", "cantidad", "modeloImpresora", "cartucho", "fechaEntrega"]
	for field in required:
		if not payload.get(field):
			return jsonify({"ok": False, "message": f"Falta el campo {field}"}), 400

	try:
		ensure_core_tables()
		solicitante_id = get_or_create_usuario(nombre=payload.get("nombreSolicitante", ""))
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				UPDATE requisiciones_toner
				SET id_usuario_solicitante=%s,
					modelo_impresora=%s,
					cartucho=%s,
					cantidad=%s,
					fecha_entrega=%s,
					firma_toner_recibido=%s
				WHERE id_requisicion=%s
				""",
				(
					solicitante_id,
					payload.get("modeloImpresora"),
					payload.get("cartucho"),
					int(payload.get("cantidad")),
					payload.get("fechaEntrega"),
					_normalize_optional(payload.get("firmaRecibido")),
					record_id,
				),
			)
			updated_rows = cursor.rowcount
			cursor.close()

		if updated_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro actualizado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.delete("/api/toners/<int:record_id>")
def delete_toner(record_id: int):
	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute("DELETE FROM requisiciones_toner WHERE id_requisicion=%s", (record_id,))
			deleted_rows = cursor.rowcount
			cursor.close()

		if deleted_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro eliminado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/modulos/<string:module_name>")
def list_module_records(module_name: str):
	if not _is_valid_module(module_name):
		return jsonify({"ok": False, "message": "Modulo no valido"}), 404

	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor(dictionary=True)
			cursor.execute(
				"""
				SELECT id_registro, payload_json, created_at, updated_at
				FROM registros_modulo
				WHERE modulo=%s
				ORDER BY COALESCE(updated_at, created_at) DESC, id_registro DESC
				""",
				(module_name,),
			)
			rows = cursor.fetchall()
			cursor.close()

		data = []
		for row in rows:
			try:
				payload = json.loads(row["payload_json"]) if row["payload_json"] else {}
			except (TypeError, json.JSONDecodeError):
				payload = {}

			if not isinstance(payload, dict):
				payload = {}

			payload["id"] = row["id_registro"]
			payload["createdAt"] = row["created_at"].isoformat(sep=" ") if row["created_at"] else ""
			payload["updatedAt"] = row["updated_at"].isoformat(sep=" ") if row["updated_at"] else ""
			data.append(payload)

		return jsonify({"ok": True, "data": data}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.post("/api/modulos/<string:module_name>")
def create_module_record(module_name: str):
	if not _is_valid_module(module_name):
		return jsonify({"ok": False, "message": "Modulo no valido"}), 404

	payload = request.get_json(silent=True) or {}
	if not isinstance(payload, dict):
		return jsonify({"ok": False, "message": "Payload invalido"}), 400

	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				INSERT INTO registros_modulo (modulo, payload_json)
				VALUES (%s, %s)
				""",
				(module_name, json.dumps(payload, ensure_ascii=False)),
			)
			new_id = cursor.lastrowid
			cursor.close()

		return jsonify({"ok": True, "id": new_id}), 201
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.put("/api/modulos/<string:module_name>/<int:record_id>")
def update_module_record(module_name: str, record_id: int):
	if not _is_valid_module(module_name):
		return jsonify({"ok": False, "message": "Modulo no valido"}), 404

	payload = request.get_json(silent=True) or {}
	if not isinstance(payload, dict):
		return jsonify({"ok": False, "message": "Payload invalido"}), 400

	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"""
				UPDATE registros_modulo
				SET payload_json=%s
				WHERE id_registro=%s AND modulo=%s
				""",
				(json.dumps(payload, ensure_ascii=False), record_id, module_name),
			)
			updated_rows = cursor.rowcount
			cursor.close()

		if updated_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro actualizado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.delete("/api/modulos/<string:module_name>/<int:record_id>")
def delete_module_record(module_name: str, record_id: int):
	if not _is_valid_module(module_name):
		return jsonify({"ok": False, "message": "Modulo no valido"}), 404

	try:
		ensure_core_tables()
		with get_db_connection() as connection:
			cursor = connection.cursor()
			cursor.execute(
				"DELETE FROM registros_modulo WHERE id_registro=%s AND modulo=%s",
				(record_id, module_name),
			)
			deleted_rows = cursor.rowcount
			cursor.close()

		if deleted_rows == 0:
			return jsonify({"ok": False, "message": "Registro no encontrado"}), 404

		return jsonify({"ok": True, "message": "Registro eliminado"}), 200
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/reportes/trimestral")
def report_trimestral():
	try:
		year, quarter, start_date, end_date = _parse_quarter_params(request.args.get("year"), request.args.get("quarter"))
		period_end = end_date - timedelta(days=1)
		ensure_core_tables()
		breakdown, total_general = _get_quarterly_breakdown(start_date, end_date)
		return jsonify(
			{
				"ok": True,
				"year": year,
				"quarter": quarter,
				"periodo": {
					"inicio": start_date.isoformat(),
					"fin": period_end.isoformat(),
					"fin_exclusivo": end_date.isoformat(),
				},
				"totalGeneral": total_general,
				"desglose": breakdown,
			}
		), 200
	except ValueError as err:
		return jsonify({"ok": False, "message": str(err)}), 400
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/reportes/trimestral/pdf")
def report_trimestral_pdf():
	if not REPORTLAB_AVAILABLE:
		return jsonify({"ok": False, "message": "Instala reportlab para generar PDF"}), 500

	try:
		year, quarter, start_date, end_date = _parse_quarter_params(request.args.get("year"), request.args.get("quarter"))
		period_end = end_date - timedelta(days=1)
		ensure_core_tables()
		breakdown, total_general = _get_quarterly_breakdown(start_date, end_date)

		pdf_bytes = _build_quarterly_presentation_pdf(
			title=f"Reporte Trimestral T{quarter} {year}",
			subtitle=f"Periodo: {start_date.isoformat()} a {period_end.isoformat()}",
			breakdown=breakdown,
			total_general=total_general,
		)

		return send_file(
			io.BytesIO(pdf_bytes),
			mimetype="application/pdf",
			as_attachment=True,
			download_name=f"reporte_trimestral_T{quarter}_{year}.pdf",
		)
	except ValueError as err:
		return jsonify({"ok": False, "message": str(err)}), 400
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/api/reportes/formularios/<string:form_name>/pdf")
def report_form_pdf(form_name: str):
	if not REPORTLAB_AVAILABLE:
		return jsonify({"ok": False, "message": "Instala reportlab para generar PDF"}), 500

	try:
		ensure_core_tables()
		title, headers, rows = _get_form_report_table(form_name)
		pdf_bytes = _build_pdf_document(
			title=f"Reporte de Formulario: {title}",
			subtitle=f"Generado el {date.today().isoformat()}",
			headers=headers,
			rows=rows,
		)
		return send_file(
			io.BytesIO(pdf_bytes),
			mimetype="application/pdf",
			as_attachment=True,
			download_name=f"reporte_{form_name}_{date.today().isoformat()}.pdf",
		)
	except ValueError as err:
		return jsonify({"ok": False, "message": str(err)}), 400
	except Error as err:
		return jsonify({"ok": False, "message": str(err)}), 500


@app.get("/<string:page_name>")
def render_page(page_name: str):
	if not page_name.endswith(".html"):
		page_name = f"{page_name}.html"
	return render_template(page_name)


if __name__ == "__main__":
	app.run(debug=True)
