
import os
import csv
import io
import sqlite3
from datetime import date, datetime
from functools import wraps

from flask import (
    Flask, render_template, request, redirect,
    url_for, session, jsonify, Response
)
from werkzeug.security import check_password_hash

# Import database initialization from database.py
from database import initialize_database


# --------------------------------------------------
# APPLICATION CONFIGURATION
# --------------------------------------------------

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATABASE_PATH = os.path.join(BASE_DIR, "disaster.db")

app = Flask(
    __name__,
    template_folder="../frontend/templates",
    static_folder="../frontend/static"
)

app.secret_key = os.environ.get(
    "SECRET_KEY",
    "development-secret-change-before-deployment"
)


# --------------------------------------------------
# DATABASE CONNECTION
# --------------------------------------------------

def get_db_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def get_database():
    return get_db_connection()


# --------------------------------------------------
# ADDITIONAL DATABASE TABLES
# --------------------------------------------------

def ensure_database_tables():
    connection = get_db_connection()

    connection.execute("""
        CREATE TABLE IF NOT EXISTS locations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            location_name TEXT NOT NULL DEFAULT '',
            district TEXT NOT NULL DEFAULT '',
            state TEXT NOT NULL DEFAULT '',
            affected_population INTEGER NOT NULL DEFAULT 0,
            shelter_capacity INTEGER NOT NULL DEFAULT 0,
            shelter_available INTEGER NOT NULL DEFAULT 0,
            reported_date TEXT NOT NULL DEFAULT ''
        )
    """)

    columns = {
        row["name"]
        for row in connection.execute(
            "PRAGMA table_info(locations)"
        ).fetchall()
    }

    required = {
        "location_name": "TEXT NOT NULL DEFAULT ''",
        "district": "TEXT NOT NULL DEFAULT ''",
        "state": "TEXT NOT NULL DEFAULT ''",
        "affected_population": "INTEGER NOT NULL DEFAULT 0",
        "shelter_capacity": "INTEGER NOT NULL DEFAULT 0",
        "shelter_available": "INTEGER NOT NULL DEFAULT 0",
        "reported_date": "TEXT NOT NULL DEFAULT ''"
    }

    for name, definition in required.items():
        if name not in columns:
            connection.execute(
                f"ALTER TABLE locations ADD COLUMN {name} {definition}"
            )

    connection.execute("""
        CREATE TABLE IF NOT EXISTS activity_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            action TEXT NOT NULL,
            module TEXT NOT NULL,
            details TEXT NOT NULL,
            activity_time TEXT NOT NULL
        )
    """)

    connection.commit()
    connection.close()


# --------------------------------------------------
# ACTIVITY LOGGING
# --------------------------------------------------

def log_activity(action, module, details):
    username = session.get("username", "admin")
    connection = get_database()

    connection.execute("""
        INSERT INTO activity_logs
        (username, action, module, details, activity_time)
        VALUES (?, ?, ?, ?, ?)
    """, (
        username,
        action,
        module,
        details,
        datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    ))

    connection.commit()
    connection.close()


# --------------------------------------------------
# DATABASE INITIALIZATION
# --------------------------------------------------

# First create admins, disasters, and locations tables.
initialize_database()

# Then create activity_logs and ensure location columns exist.
ensure_database_tables()


# --------------------------------------------------
# AUTHENTICATION DECORATORS
# --------------------------------------------------

def admin_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "admin_id" not in session:
            return redirect(url_for("login"))

        return function(*args, **kwargs)

    return wrapper


def api_admin_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "admin_id" not in session:
            return jsonify({
                "success": False,
                "message": "Please log in."
            }), 401

        return function(*args, **kwargs)

    return wrapper


# --------------------------------------------------
# HOME PAGE
# --------------------------------------------------

@app.route("/")
def index():
    if "admin_id" in session:
        return redirect(url_for("dashboard"))

    return redirect(url_for("login"))


# --------------------------------------------------
# LOGIN
# --------------------------------------------------

@app.route("/login", methods=["GET", "POST"])
def login():
    error = None

    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")

        connection = get_database()

        admin = connection.execute(
            "SELECT * FROM admins WHERE username = ?",
            (username,)
        ).fetchone()

        connection.close()

        if admin and check_password_hash(
            admin["password_hash"], password
        ):
            session["admin_id"] = admin["id"]
            session["username"] = admin["username"]

            log_activity(
                "Login",
                "Authentication",
                "Administrator logged in"
            )

            return redirect(url_for("dashboard"))

        error = "Invalid username or password."

    return render_template("login.html", error=error)


# --------------------------------------------------
# LOGOUT
# --------------------------------------------------

@app.route("/logout")
def logout():
    if "admin_id" in session:
        log_activity(
            "Logout",
            "Authentication",
            "Administrator logged out"
        )

    session.clear()

    return redirect(url_for("login"))


# --------------------------------------------------
# DASHBOARD PAGE
# --------------------------------------------------

@app.route("/dashboard")
@admin_required
def dashboard():
    return render_template("dashboard.html")


# --------------------------------------------------
# DASHBOARD API
# --------------------------------------------------

@app.route("/api/dashboard")
@api_admin_required
def dashboard_data():
    connection = get_database()

    total = connection.execute(
        "SELECT COUNT(*) FROM disasters"
    ).fetchone()[0]

    active = connection.execute(
        "SELECT COUNT(*) FROM disasters WHERE status = 'Active'"
    ).fetchone()[0]

    resolved = connection.execute(
        "SELECT COUNT(*) FROM disasters WHERE status = 'Resolved'"
    ).fetchone()[0]

    locations_count = connection.execute(
        "SELECT COUNT(*) FROM locations"
    ).fetchone()[0]

    recent = connection.execute("""
        SELECT * FROM disasters
        ORDER BY id DESC
        LIMIT 5
    """).fetchall()

    types = connection.execute("""
        SELECT disaster_type, COUNT(*) AS total
        FROM disasters
        GROUP BY disaster_type
    """).fetchall()

    monthly = connection.execute("""
        SELECT substr(reported_date, 1, 7) AS month,
               COUNT(*) AS total
        FROM disasters
        WHERE reported_date IS NOT NULL
        AND reported_date != ''
        GROUP BY month
        ORDER BY month
    """).fetchall()

    connection.close()

    return jsonify({
        "total_disasters": total,
        "active_disasters": active,
        "resolved_disasters": resolved,
        "affected_locations": locations_count,
        "recent_disasters": [dict(row) for row in recent],
        "disaster_types": [dict(row) for row in types],
        "monthly_disasters": [dict(row) for row in monthly]
    })


# --------------------------------------------------
# DISASTER MANAGEMENT PAGE
# --------------------------------------------------

@app.route("/disasters")
@admin_required
def disasters_page():
    return render_template("disasters.html")


# --------------------------------------------------
# DISASTER MANAGEMENT API
# --------------------------------------------------

@app.route("/api/disasters", methods=["GET", "POST"])
@api_admin_required
def disasters_api():
    connection = get_database()

    if request.method == "GET":
        rows = connection.execute(
            "SELECT * FROM disasters ORDER BY id DESC"
        ).fetchall()

        connection.close()

        return jsonify([dict(row) for row in rows])

    data = request.get_json(silent=True) or {}

    name = str(data.get("disaster_name", "")).strip()
    disaster_type = str(data.get("disaster_type", "")).strip()
    location = str(data.get("location", "")).strip()
    severity = str(data.get("severity", "")).strip()
    description = str(data.get("description", "")).strip()
    status = str(data.get("status", "Active")).strip()
    reported_date = str(data.get("reported_date", "")).strip()

    if not all([
        name, disaster_type, location, severity, reported_date
    ]):
        connection.close()

        return jsonify({
            "success": False,
            "message": "Please fill in all required fields."
        }), 400

    if disaster_type not in [
        "Flood", "Cyclone", "Earthquake",
        "Fire", "Landslide", "Other"
    ]:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid disaster type."
        }), 400

    if severity not in ["Low", "Medium", "High", "Critical"]:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid severity."
        }), 400

    if status not in ["Active", "Resolved"]:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid status."
        }), 400

    try:
        date.fromisoformat(reported_date)
    except ValueError:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid date."
        }), 400

    connection.execute("""
        INSERT INTO disasters
        (disaster_name, disaster_type, location, severity,
         description, status, reported_date)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        name,
        disaster_type,
        location,
        severity,
        description,
        status,
        reported_date
    ))

    connection.commit()
    connection.close()

    log_activity(
        "Added",
        "Disasters",
        f"Added disaster: {name}"
    )

    return jsonify({
        "success": True,
        "message": "Disaster record added successfully."
    }), 201


# --------------------------------------------------
# UPDATE AND DELETE DISASTER
# --------------------------------------------------

@app.route(
    "/api/disasters/<int:disaster_id>",
    methods=["PUT", "DELETE"]
)
@api_admin_required
def disaster_detail_api(disaster_id):
    connection = get_database()

    existing = connection.execute(
        "SELECT * FROM disasters WHERE id = ?",
        (disaster_id,)
    ).fetchone()

    if not existing:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Disaster record not found."
        }), 404

    if request.method == "DELETE":
        name = existing["disaster_name"]

        connection.execute(
            "DELETE FROM disasters WHERE id = ?",
            (disaster_id,)
        )

        connection.commit()
        connection.close()

        log_activity(
            "Deleted",
            "Disasters",
            f"Deleted disaster: {name}"
        )

        return jsonify({
            "success": True,
            "message": "Disaster record deleted."
        })

    data = request.get_json(silent=True) or {}

    name = str(data.get("disaster_name", "")).strip()
    disaster_type = str(data.get("disaster_type", "")).strip()
    location = str(data.get("location", "")).strip()
    severity = str(data.get("severity", "")).strip()
    description = str(data.get("description", "")).strip()
    status = str(data.get("status", "Active")).strip()
    reported_date = str(data.get("reported_date", "")).strip()

    if not all([
        name, disaster_type, location, severity, reported_date
    ]):
        connection.close()

        return jsonify({
            "success": False,
            "message": "Please fill in all required fields."
        }), 400

    if (
        disaster_type not in [
            "Flood", "Cyclone", "Earthquake",
            "Fire", "Landslide", "Other"
        ]
        or severity not in ["Low", "Medium", "High", "Critical"]
        or status not in ["Active", "Resolved"]
    ):
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid disaster type, severity, or status."
        }), 400

    try:
        date.fromisoformat(reported_date)
    except ValueError:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid date."
        }), 400

    connection.execute("""
        UPDATE disasters
        SET disaster_name = ?,
            disaster_type = ?,
            location = ?,
            severity = ?,
            description = ?,
            status = ?,
            reported_date = ?
        WHERE id = ?
    """, (
        name,
        disaster_type,
        location,
        severity,
        description,
        status,
        reported_date,
        disaster_id
    ))

    connection.commit()
    connection.close()

    log_activity(
        "Updated",
        "Disasters",
        f"Updated disaster: {name}"
    )

    return jsonify({
        "success": True,
        "message": "Disaster record updated."
    })


# --------------------------------------------------
# LOCATION MANAGEMENT PAGE
# --------------------------------------------------

@app.route("/locations")
@admin_required
def locations_page():
    return render_template("locations.html")


# --------------------------------------------------
# LOCATION VALIDATION
# --------------------------------------------------

def validate_location_data(data):
    name = str(data.get("location_name", "")).strip()
    district = str(data.get("district", "")).strip()
    state = str(data.get("state", "")).strip()
    reported_date = str(data.get("reported_date", "")).strip()

    try:
        population = int(data.get("affected_population", 0))
        capacity = int(data.get("shelter_capacity", 0))
        available = int(data.get("shelter_available", 0))

    except (TypeError, ValueError):
        return None, (
            "Population and shelter values must be whole numbers."
        )

    if not all([name, district, state, reported_date]):
        return None, "Please fill in all required fields."

    if min(population, capacity, available) < 0:
        return None, "Numbers cannot be negative."

    if available > capacity:
        return None, "Available spaces cannot exceed total capacity."

    try:
        date.fromisoformat(reported_date)
    except ValueError:
        return None, "Enter a valid reported date."

    return {
        "location_name": name,
        "district": district,
        "state": state,
        "affected_population": population,
        "shelter_capacity": capacity,
        "shelter_available": available,
        "reported_date": reported_date
    }, None


# --------------------------------------------------
# LOCATION MANAGEMENT API
# --------------------------------------------------

@app.route("/api/locations", methods=["GET", "POST"])
@api_admin_required
def locations_api():
    connection = get_database()

    if request.method == "GET":
        rows = connection.execute("""
            SELECT id, location_name, district, state,
                   affected_population, shelter_capacity,
                   shelter_available, reported_date
            FROM locations
            ORDER BY id DESC
        """).fetchall()

        connection.close()

        return jsonify([dict(row) for row in rows])

    data = request.get_json(silent=True) or {}

    location, error = validate_location_data(data)

    if error:
        connection.close()

        return jsonify({
            "success": False,
            "message": error
        }), 400

    connection.execute("""
        INSERT INTO locations
        (location_name, district, state, affected_population,
         shelter_capacity, shelter_available, reported_date)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        location["location_name"],
        location["district"],
        location["state"],
        location["affected_population"],
        location["shelter_capacity"],
        location["shelter_available"],
        location["reported_date"]
    ))

    connection.commit()
    connection.close()

    log_activity(
        "Added",
        "Locations",
        f"Added location: {location['location_name']}"
    )

    return jsonify({
        "success": True,
        "message": "Location added successfully."
    }), 201


# --------------------------------------------------
# UPDATE AND DELETE LOCATION
# --------------------------------------------------

@app.route(
    "/api/locations/<int:location_id>",
    methods=["PUT", "DELETE"]
)
@api_admin_required
def location_detail_api(location_id):
    connection = get_database()

    existing = connection.execute(
        "SELECT * FROM locations WHERE id = ?",
        (location_id,)
    ).fetchone()

    if not existing:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Location not found."
        }), 404

    if request.method == "DELETE":
        name = existing["location_name"]

        connection.execute(
            "DELETE FROM locations WHERE id = ?",
            (location_id,)
        )

        connection.commit()
        connection.close()

        log_activity(
            "Deleted",
            "Locations",
            f"Deleted location: {name}"
        )

        return jsonify({
            "success": True,
            "message": "Location deleted successfully."
        })

    data = request.get_json(silent=True) or {}

    location, error = validate_location_data(data)

    if error:
        connection.close()

        return jsonify({
            "success": False,
            "message": error
        }), 400

    connection.execute("""
        UPDATE locations
        SET location_name = ?,
            district = ?,
            state = ?,
            affected_population = ?,
            shelter_capacity = ?,
            shelter_available = ?,
            reported_date = ?
        WHERE id = ?
    """, (
        location["location_name"],
        location["district"],
        location["state"],
        location["affected_population"],
        location["shelter_capacity"],
        location["shelter_available"],
        location["reported_date"],
        location_id
    ))

    connection.commit()
    connection.close()

    log_activity(
        "Updated",
        "Locations",
        f"Updated location: {location['location_name']}"
    )

    return jsonify({
        "success": True,
        "message": "Location updated successfully."
    })


# --------------------------------------------------
# REPORTS PAGE
# --------------------------------------------------

@app.route("/reports")
@admin_required
def reports_page():
    return render_template("reports.html")


# --------------------------------------------------
# REPORTS API
# --------------------------------------------------

@app.route("/api/reports")
@api_admin_required
def reports_api():
    connection = get_database()

    disaster_total = connection.execute(
        "SELECT COUNT(*) FROM disasters"
    ).fetchone()[0]

    active_total = connection.execute(
        "SELECT COUNT(*) FROM disasters WHERE status = 'Active'"
    ).fetchone()[0]

    resolved_total = connection.execute(
        "SELECT COUNT(*) FROM disasters WHERE status = 'Resolved'"
    ).fetchone()[0]

    location_total = connection.execute(
        "SELECT COUNT(*) FROM locations"
    ).fetchone()[0]

    population_total = connection.execute(
        "SELECT COALESCE(SUM(affected_population), 0) FROM locations"
    ).fetchone()[0]

    shelter_capacity = connection.execute(
        "SELECT COALESCE(SUM(shelter_capacity), 0) FROM locations"
    ).fetchone()[0]

    shelter_available = connection.execute(
        "SELECT COALESCE(SUM(shelter_available), 0) FROM locations"
    ).fetchone()[0]

    by_type = connection.execute("""
        SELECT disaster_type, COUNT(*) AS total
        FROM disasters
        GROUP BY disaster_type
        ORDER BY total DESC
    """).fetchall()

    by_severity = connection.execute("""
        SELECT severity, COUNT(*) AS total
        FROM disasters
        GROUP BY severity
        ORDER BY total DESC
    """).fetchall()

    disaster_rows = connection.execute("""
        SELECT disaster_name, disaster_type, location,
               severity, status, reported_date
        FROM disasters
        ORDER BY reported_date DESC, id DESC
    """).fetchall()

    location_rows = connection.execute("""
        SELECT location_name, district, state,
               affected_population, shelter_capacity,
               shelter_available, reported_date
        FROM locations
        ORDER BY reported_date DESC, id DESC
    """).fetchall()

    connection.close()

    return jsonify({
        "summary": {
            "total_disasters": disaster_total,
            "active_disasters": active_total,
            "resolved_disasters": resolved_total,
            "total_locations": location_total,
            "affected_population": population_total,
            "shelter_capacity": shelter_capacity,
            "shelter_available": shelter_available
        },
        "by_type": [dict(row) for row in by_type],
        "by_severity": [dict(row) for row in by_severity],
        "disasters": [dict(row) for row in disaster_rows],
        "locations": [dict(row) for row in location_rows]
    })


# --------------------------------------------------
# CSV REPORT EXPORT
# --------------------------------------------------

@app.route("/api/reports/export/<report_type>")
@admin_required
def export_report(report_type):
    connection = get_database()

    if report_type == "disasters":
        rows = connection.execute("""
            SELECT disaster_name, disaster_type, location,
                   severity, status, reported_date
            FROM disasters
            ORDER BY id DESC
        """).fetchall()

        headers = [
            "Disaster Name",
            "Type",
            "Location",
            "Severity",
            "Status",
            "Reported Date"
        ]

    elif report_type == "locations":
        rows = connection.execute("""
            SELECT location_name, district, state,
                   affected_population, shelter_capacity,
                   shelter_available, reported_date
            FROM locations
            ORDER BY id DESC
        """).fetchall()

        headers = [
            "Location",
            "District",
            "State",
            "Affected Population",
            "Shelter Capacity",
            "Available Shelter Spaces",
            "Reported Date"
        ]

    else:
        connection.close()

        return jsonify({
            "success": False,
            "message": "Invalid report type."
        }), 400

    connection.close()

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(headers)

    for row in rows:
        writer.writerow(list(row))

    filename = f"{report_type}_report.csv"

    return Response(
        "\ufeff" + output.getvalue(),
        mimetype="text/csv",
        headers={
            "Content-Disposition": (
                f"attachment; filename={filename}"
            )
        }
    )


# --------------------------------------------------
# ACTIVITY HISTORY API
# --------------------------------------------------

@app.route("/api/history")
@api_admin_required
def history_api():
    action = request.args.get("action", "").strip()

    connection = get_database()

    if action:
        rows = connection.execute("""
            SELECT * FROM activity_logs
            WHERE action = ?
            ORDER BY id DESC
            LIMIT 200
        """, (action,)).fetchall()

    else:
        rows = connection.execute("""
            SELECT * FROM activity_logs
            ORDER BY id DESC
            LIMIT 200
        """).fetchall()

    connection.close()

    return jsonify([dict(row) for row in rows])


# --------------------------------------------------
# HEALTH CHECK
# --------------------------------------------------

@app.route("/api/health")
def health():
    return jsonify({
        "success": True,
        "message": "Disaster Management System backend is running."
    })


# --------------------------------------------------
# RUN APPLICATION
# --------------------------------------------------

if __name__ == "__main__":
    app.run(debug=True)
