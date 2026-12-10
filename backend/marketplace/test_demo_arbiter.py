from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client, TestCase, override_settings

from .models import Wallet


@override_settings(
    DEBUG=True, BLOCK_TRADE_CHAIN_ID=31337, BLOCK_TRADE_MANAGED_WALLETS=True,
    BLOCK_TRADE_DEMO_ARBITER=True, BLOCK_TRADE_CONTRACT_ADDRESS="",
)
class DemoArbiterTests(TestCase):
    def test_startup_reuses_demo_account_and_wallet(self):
        for _ in range(2):
            call_command("seed_demo_arbiter", startup=True, stdout=StringIO())

        user = get_user_model().objects.get(username="admin")
        self.assertTrue(user.check_password("admin"))
        self.assertTrue(user.is_staff and user.is_superuser)
        wallet = Wallet.objects.get(user=user)
        self.assertTrue(wallet.encrypted_key)
        client = Client()
        login = {"email": "admin", "password": "admin"}
        response = client.post("/api/v1/auth/login/", login, content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["user"]["wallet_address"], wallet.address)
        self.assertEqual(client.get("/admin/").status_code, 200)

        with self.settings(BLOCK_TRADE_DEMO_ARBITER=False):
            self.assertEqual(client.get("/api/v1/auth/session/").json(), {"user": None})
            self.assertEqual(client.get("/api/v1/wallet/activity/").status_code, 401)
            self.assertEqual(client.post("/api/v1/auth/login/", login, content_type="application/json").status_code, 401)
            self.assertRedirects(client.get("/admin/"), "/admin/login/?next=/admin/")
            self.assertFalse(Client().login(username="admin", password="admin"))

    def test_startup_promotes_the_existing_demo_account(self):
        call_command("seed_demo_arbiter", startup=True, stdout=StringIO())
        user = get_user_model().objects.get(username="admin")
        wallet_address = Wallet.objects.get(user=user).address
        user.is_staff = user.is_superuser = False
        user.set_password("Senha-de-demonstracao-personalizada")
        user.save(update_fields=["is_staff", "is_superuser", "password"])

        call_command("seed_demo_arbiter", startup=True, stdout=StringIO())

        user.refresh_from_db()
        self.assertTrue(user.is_staff and user.is_superuser)
        self.assertTrue(user.check_password("Senha-de-demonstracao-personalizada"))
        self.assertEqual(Wallet.objects.get(user=user).address, wallet_address)

    def test_seed_preserves_an_existing_django_admin(self):
        user = get_user_model().objects.create_superuser(
            "admin", "operations@example.invalid", "Another-Password-only-for-tests",
        )
        with self.assertRaises(CommandError):
            call_command("seed_demo_arbiter", stdout=StringIO())
        user.refresh_from_db()
        self.assertTrue(user.check_password("Another-Password-only-for-tests"))
        self.assertFalse(Wallet.objects.filter(user=user).exists())
        with self.settings(BLOCK_TRADE_DEMO_ARBITER=False):
            self.assertTrue(Client().login(username="admin", password="Another-Password-only-for-tests"))
