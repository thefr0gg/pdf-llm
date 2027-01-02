import unittest
from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine

from backend.database.conn import Database

ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


class AlembicUrlTests(unittest.TestCase):
    def test_credentials_with_percent_encoded_characters_survive_the_config(self):
        # Alembic's config parser reads "%" as interpolation syntax.
        database = Database("we@pp", "p@ss%w/rd", "pdfllm-db", "db", 5432)
        url = create_engine(database.database_uri).url
        rendered = url.render_as_string(hide_password=False)

        config = Config(str(ALEMBIC_INI))
        config.set_main_option("sqlalchemy.url", rendered.replace("%", "%%"))

        self.assertEqual(config.get_main_option("sqlalchemy.url"), rendered)

    def test_the_unescaped_url_is_what_failed(self):
        database = Database("webapp", "p%w", "pdfllm-db", "db", 5432)
        rendered = create_engine(database.database_uri).url.render_as_string(
            hide_password=False
        )
        with self.assertRaises(ValueError):
            Config(str(ALEMBIC_INI)).set_main_option("sqlalchemy.url", rendered)


if __name__ == "__main__":
    unittest.main()
