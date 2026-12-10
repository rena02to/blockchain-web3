from django.contrib.auth.backends import ModelBackend

from marketplace.demo_arbiter import can_use_account


class BlockTradeBackend(ModelBackend):
    def user_can_authenticate(self, user):
        return super().user_can_authenticate(user) and can_use_account(user)
