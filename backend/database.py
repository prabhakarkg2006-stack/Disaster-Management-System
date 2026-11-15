
import sqlite3
from pathlib import Path
from werkzeug.security import generate_password_hash

DATABASE_PATH = Path(__file__).resolve().parent / "disaster.db"


def get_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def add_missing_columns(connection, table_name, columns):
    existing_columns = {
        row["name"]
        for row in connection.execute(
            f"PRAGMA table_info({table_name})"
        ).fetchall()
    }

    for column_name, column_definition in columns.items():
        if column_name not in existing_columns:
            connection.execute(
                f"ALTER TABLE {table_name} ADD COLUMN "
                f"{column_name} {column_definition}"
            )


def initialize_database():
    with get_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS admins (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL
            )
        """)

        connection.execute("""
            CREATE TABLE IF NOT EXISTS disasters (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                disaster_name TEXT NOT NULL,
                disaster_type TEXT NOT NULL,
                location TEXT NOT NULL,
                severity TEXT NOT NULL,
                description TEXT,
                status TEXT NOT NULL DEFAULT 'Active',
                reported_date TEXT NOT NULL
            )
        """)

        connection.execute("""
            CREATE TABLE IF NOT EXISTS locations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                location_name TEXT NOT NULL,
                district TEXT NOT NULL,
                state TEXT NOT NULL,
                affected_population INTEGER NOT NULL DEFAULT 0,
                shelter_capacity INTEGER NOT NULL DEFAULT 0,
                shelter_available INTEGER NOT NULL DEFAULT 0,
                reported_date TEXT NOT NULL
            )
        """)

        add_missing_columns(connection, "locations", {
            "location_name": "TEXT",
            "district": "TEXT",
            "state": "TEXT",
            "affected_population": "INTEGER NOT NULL DEFAULT 0",
            "shelter_capacity": "INTEGER NOT NULL DEFAULT 0",
            "shelter_available": "INTEGER NOT NULL DEFAULT 0",
            "reported_date": "TEXT"
        })

        admin = connection.execute(
            "SELECT id FROM admins WHERE username = ?",
            ("admin",)
        ).fetchone()

        if admin is None:
            connection.execute(
                """
                INSERT INTO admins (username, password_hash)
                VALUES (?, ?)
                """,
                ("admin", generate_password_hash("Admin@123"))
            )

        connection.commit()
