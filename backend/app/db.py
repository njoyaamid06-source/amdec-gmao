from contextlib import contextmanager

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import DATABASE_URL

pool = ConnectionPool(DATABASE_URL, min_size=1, max_size=10, kwargs={"row_factory": dict_row}, open=False)


def open_pool() -> None:
    pool.open()


def close_pool() -> None:
    pool.close()


@contextmanager
def tenant_connection(org_id):
    """Transaction liée à une organisation : la RLS filtre tout automatiquement.
    Commit à la sortie normale, rollback si exception."""
    with pool.connection() as conn:
        conn.execute("SELECT set_config('app.current_org', %s, true)", (str(org_id),))
        yield conn


@contextmanager
def anon_connection():
    """Pour les fonctions SECURITY DEFINER (inscription, connexion, QR public)."""
    with pool.connection() as conn:
        yield conn
