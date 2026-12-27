import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from fastapi import HTTPException

from backend.auth.auth import Auth
from backend.database.tables import User

from tests.test_accounts import make_sessions


class AccessTokenTests(unittest.TestCase):
    def setUp(self):
        self.db = make_sessions()()
        self.addCleanup(self.db.close)
        self.auth = Auth(db=self.db)

    def _user_for(self, token):
        return self.auth.get_current_user(
            SimpleNamespace(cookies={"access_token": token})
        )

    def test_a_refresh_token_is_not_an_access_token(self):
        refresh = self.auth.create_refresh_token("u1", "laptop")

        with self.assertRaises(HTTPException):
            self._user_for(refresh)

    def test_a_token_does_not_carry_over_to_a_recreated_account(self):
        token = self.auth.create_access_token("u1", [])
        self.assertEqual(self._user_for(token).matricule, "u1")
        self.db.delete(self.db.get(User, "u1"))
        self.db.commit()
        later = datetime.now(timezone.utc) + timedelta(seconds=2)
        self.db.add(User(matricule="u1", password_hash="y", created_at=later))
        self.db.commit()

        with self.assertRaises(HTTPException):
            self._user_for(token)


if __name__ == "__main__":
    unittest.main()
