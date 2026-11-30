import uuid

from django.conf import settings
from django.db import models


class Wallet(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    address = models.CharField(max_length=42, unique=True)
    encrypted_key = models.JSONField(null=True, editable=False)


class WalletChallenge(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    session_key = models.CharField(max_length=40)
    address = models.CharField(max_length=42)
    message = models.TextField()
    expires_at = models.DateTimeField()


class Deployment(models.Model):
    chain_id = models.PositiveBigIntegerField()
    address = models.CharField(max_length=42)
    deploy_block = models.PositiveBigIntegerField()
    indexed_block = models.PositiveBigIntegerField(null=True)
    indexed_hash = models.CharField(max_length=66, blank=True)
    owner = models.CharField(max_length=42, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["chain_id", "address"], name="deployment_identity"),
        ]


class WalletAction(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    deployment = models.ForeignKey(Deployment, on_delete=models.PROTECT)
    wallet = models.ForeignKey(Wallet, on_delete=models.PROTECT)
    kind = models.CharField(max_length=16)
    arguments = models.JSONField()
    tx_hash = models.CharField(max_length=66, blank=True)
    raw_transaction = models.TextField(blank=True, editable=False)
    sender = models.CharField(max_length=42)
    nonce = models.PositiveBigIntegerField()
    start_block = models.PositiveBigIntegerField()
    mined_block = models.PositiveBigIntegerField(null=True)
    mined_hash = models.CharField(max_length=66, blank=True)
    succeeded = models.BooleanField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["deployment", "wallet", "kind", "created_at"]),
            models.Index(fields=["deployment", "sender", "succeeded"]),
        ]


class ListingDraft(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    deployment = models.ForeignKey(Deployment, on_delete=models.PROTECT)
    seller = models.ForeignKey(Wallet, on_delete=models.PROTECT)
    title = models.CharField(max_length=120)
    description = models.TextField()
    category = models.CharField(max_length=32)
    condition = models.CharField(max_length=20)
    city = models.CharField(max_length=80)
    photo = models.ImageField(upload_to="listings/", blank=True)
    expected_price_wei = models.CharField(max_length=78)
    publication_tx = models.CharField(max_length=66, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["deployment", "seller", "publication_tx"], name="draft_publication_identity"
            ),
        ]


class ChainEvent(models.Model):
    deployment = models.ForeignKey(Deployment, on_delete=models.CASCADE)
    block_number = models.PositiveBigIntegerField()
    block_hash = models.CharField(max_length=66)
    tx_hash = models.CharField(max_length=66)
    log_index = models.PositiveBigIntegerField()
    name = models.CharField(max_length=40)
    payload = models.JSONField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["deployment", "tx_hash", "log_index"], name="chain_event_identity"
            ),
        ]
        indexes = [models.Index(fields=["deployment", "block_number", "log_index"])]


class ChainListing(models.Model):
    class Status(models.TextChoices):
        AVAILABLE = "available"
        RESERVED = "reserved"
        SOLD = "sold"
        CANCELLED = "cancelled"

    deployment = models.ForeignKey(Deployment, on_delete=models.CASCADE)
    onchain_id = models.CharField(max_length=78)
    seller = models.CharField(max_length=42)
    initial_price_wei = models.CharField(max_length=78)
    price_wei = models.CharField(max_length=78)
    status = models.CharField(max_length=12, choices=Status)
    creation_tx = models.CharField(max_length=66)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["deployment", "onchain_id"], name="chain_listing_identity"),
        ]
        indexes = [models.Index(fields=["deployment", "seller", "creation_tx"])]


class ChainOrder(models.Model):
    class Status(models.TextChoices):
        CUSTODY = "custody"
        DISPUTED = "disputed"
        RELEASED = "released"
        REFUNDED = "refunded"

    deployment = models.ForeignKey(Deployment, on_delete=models.CASCADE)
    onchain_id = models.CharField(max_length=78)
    listing = models.ForeignKey(ChainListing, on_delete=models.CASCADE)
    buyer = models.CharField(max_length=42)
    seller = models.CharField(max_length=42)
    price_wei = models.CharField(max_length=78)
    status = models.CharField(max_length=12, choices=Status)
    creation_tx = models.CharField(max_length=66)
    creation_log_index = models.PositiveBigIntegerField()
    created_block = models.PositiveBigIntegerField()
    evidence_hash = models.CharField(max_length=66, blank=True)
    dispute_opener = models.CharField(max_length=42, blank=True)
    resolution_admin = models.CharField(max_length=42, blank=True)
    settlement_tx = models.CharField(max_length=66, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["deployment", "onchain_id"], name="chain_order_identity"),
        ]
        indexes = [
            models.Index(fields=["deployment", "buyer"]),
            models.Index(fields=["deployment", "seller"]),
        ]


class ClaimBalance(models.Model):
    deployment = models.ForeignKey(Deployment, on_delete=models.CASCADE)
    address = models.CharField(max_length=42)
    amount_wei = models.CharField(max_length=78)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["deployment", "address"], name="claim_balance_identity"),
        ]


class Evidence(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    deployment = models.ForeignKey(Deployment, on_delete=models.PROTECT)
    order_id = models.CharField(max_length=78)
    order_creation_tx = models.CharField(max_length=66)
    order_creation_log_index = models.PositiveBigIntegerField()
    author = models.ForeignKey(Wallet, on_delete=models.PROTECT)
    content = models.TextField()
    digest = models.CharField(max_length=66, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
