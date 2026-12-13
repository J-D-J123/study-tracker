"""Export active MySQL table definitions without reading account or study data.

Uses the same HOURGLASS_DB_* environment variables as the application.
Run: .venv/bin/python backend/export_schema.py > /tmp/hourglass-active-schema.sql
"""

from db import connect


def export_schema(connection):
    cursor = connection.cursor()
    try:
        cursor.execute("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")
        tables = [row[0] for row in cursor.fetchall()]
        definitions = []
        for table in sorted(tables):
            quoted = table.replace('`', '``')
            cursor.execute(f"SHOW CREATE TABLE `{quoted}`")
            definitions.append(cursor.fetchone()[1] + ';')
        return '\n\n'.join(definitions) + '\n'
    finally:
        cursor.close()


if __name__ == '__main__':
    connection = connect()
    try:
        print(export_schema(connection), end='')
    finally:
        connection.close()
