import importlib.util
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "deploy.py"
spec = importlib.util.spec_from_file_location("deploy_script", SCRIPT)
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class DeployScriptTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        (self.root / "frontend").mkdir()
        (self.root / ".env.example").write_text(
            "# template\nSECRET_KEY=change-me-in-prod\nRAG_ENABLED=true\n",
            encoding="utf-8",
        )

    def run_script(self, arguments=("--no-prompt",), answer=lambda label: ""):
        with (
            patch.object(deploy, "ROOT", self.root),
            patch("sys.argv", ["deploy.py", *arguments]),
            patch("builtins.input", answer),
            patch.object(deploy.subprocess, "run") as run,
            patch("builtins.print"),
        ):
            run.return_value.returncode = 0
            deploy.main()
        return (self.root / ".env").read_text(encoding="utf-8")

    def test_redeploying_keeps_the_existing_settings(self):
        original = (
            "# mine\nSECRET_KEY=keep-this\nHF_TOKEN=abc\n"
            "LLAMA_IMAGE=custom:cuda # GPU host\nLLAMA_N_GPU_LAYERS=-1\n"
            "COMPOSE_FILE=docker-compose.yml;docker-compose.gpu.yml\n"
        )
        (self.root / ".env").write_text(original, encoding="utf-8")

        written = self.run_script()

        self.assertTrue(written.startswith(original), written)
        self.assertEqual((self.root / ".env.bak").read_text(encoding="utf-8"), original)

    @unittest.skipIf(os.name == "nt", "Windows has no POSIX file modes")
    def test_files_with_secrets_are_private(self):
        (self.root / ".env").write_text("SECRET_KEY=keep-this\n", encoding="utf-8")
        os.chmod(self.root / ".env", 0o644)

        self.run_script()

        for name in (".env", ".env.bak"):
            self.assertEqual((self.root / name).stat().st_mode & 0o777, 0o600, name)

    def test_a_first_deployment_replaces_the_placeholder_secret(self):
        written = self.run_script()

        values = deploy.read_env(self.root / ".env")
        self.assertEqual(len(values["SECRET_KEY"]), 64)
        self.assertEqual(values["RAG_ENABLED"], "true")
        self.assertIn("# template", written)

    def test_a_cpu_host_gets_no_gpu_settings(self):
        (self.root / ".env.example").write_text(
            "COMPOSE_FILE=docker-compose.yml,docker-compose.gpu.yml\n", encoding="utf-8"
        )

        self.run_script((), lambda label: "0" if "GPU layers" in label else "")

        values = deploy.read_env(self.root / ".env")
        self.assertNotIn("COMPOSE_FILE", values)
        self.assertEqual(values["LLAMA_IMAGE"], "ghcr.io/ggml-org/llama.cpp:server")


    def test_the_served_frontend_origin_is_always_allowed(self):
        (self.root / ".env").write_text(
            "CORS_ORIGINS=http://localhost:5173\nFRONTEND_EXTERNAL_PORT=3000\n",
            encoding="utf-8",
        )
        env = self.run_script()
        origins = dict(
            line.split("=", 1) for line in env.splitlines() if "=" in line
        )["CORS_ORIGINS"]
        self.assertEqual(origins, "http://localhost:5173,http://localhost:3000")

    def test_an_origin_already_listed_is_not_added_twice(self):
        self.assertEqual(
            deploy.with_origin("http://a:1, http://localhost:3000/", "http://localhost:3000"),
            "http://a:1,http://localhost:3000/",
        )


class DatabaseCredentialTests(unittest.TestCase):
    env = {"DB_USER": "alice", "DB_PASSWORD": "it's", "DB_NAME": "docs"}

    def test_a_new_password_alone_alters_the_role(self):
        sql = deploy.credential_sync_sql(
            "alice", "docs", {**self.env, "DB_PASSWORD": "p'w"}
        )
        self.assertIn("""ALTER ROLE "alice" PASSWORD 'p''w';""", sql)
        self.assertNotIn("RENAME", sql)

    def test_a_new_user_and_database_are_created_and_renamed(self):
        sql = deploy.credential_sync_sql("webapp", "webapp", self.env)
        self.assertIn("""CREATE ROLE "alice" SUPERUSER LOGIN PASSWORD 'it''s'""", sql)
        self.assertIn('ALTER DATABASE "webapp" RENAME TO "docs";', sql)
        self.assertIn('ALTER DATABASE "docs" OWNER TO "alice";', sql)

    def test_identifiers_cannot_break_out_of_their_quotes(self):
        sql = deploy.credential_sync_sql(
            "webapp", "webapp", {**self.env, "DB_NAME": 'a"; DROP DATABASE x; --'}
        )
        self.assertIn('"a""; DROP DATABASE x; --"', sql)


if __name__ == "__main__":
    unittest.main()
