from django.urls import path

from . import accounts, listings, views

urlpatterns = [
    path("health/", views.health),
    path("chain/", views.chain_status),
    path("auth/session/", accounts.session),
    path("auth/register/", accounts.register),
    path("auth/login/", accounts.sign_in),
    path("auth/logout/", accounts.sign_out),
    path("wallet/challenge/", accounts.wallet_challenge),
    path("wallet/verify/", accounts.wallet_verify),
    path("wallet/balance/", views.balance),
    path("listings/", listings.listings),
    path("listings/<uuid:draft_id>/", listings.listing_detail),
    path("listings/<uuid:draft_id>/photo/", listings.listing_photo),
    path("listings/<uuid:draft_id>/publication/", listings.listing_publication),
    path("orders/", views.orders),
    path("orders/<str:order_id>/", views.order_detail),
    path("orders/<str:order_id>/evidence/", views.evidence),
    path("arbitration/disputes/", views.arbitration),
]
