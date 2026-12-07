from contextlib import contextmanager
from typing import Iterator

from psycopg import Connection
from psycopg.rows import DictRow, dict_row

from .config import settings


@contextmanager
def get_connection() -> Iterator[Connection[DictRow]]:
    """Yield a dict-row connection, committing on success and rolling back on error."""
    connection = Connection[DictRow].connect(
        settings.database_url,
        row_factory=dict_row,
    )
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
