from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    TypeFormationViewSet, FormationViewSet,
    TypeCertificationViewSet, CertificationViewSet,
    AuditCertificationViewSet, NonConformiteViewSet,
    ProducteurPieceJointeViewSet, ActiviteCertificationViewSet,
)

router = DefaultRouter()
router.register(r'types-formations', TypeFormationViewSet, basename='type-formation')
router.register(r'formations', FormationViewSet, basename='formation')
router.register(r'types-certifications', TypeCertificationViewSet, basename='type-certification')
router.register(r'certifications', CertificationViewSet, basename='certification')
router.register(r'audits', AuditCertificationViewSet, basename='audit-certification')
router.register(r'nonconformites', NonConformiteViewSet, basename='nonconformite')
router.register(
    r'pieces-jointes-producteurs',
    ProducteurPieceJointeViewSet,
    basename='piece-jointe-producteur',
)
router.register(r'activites-certifications', ActiviteCertificationViewSet, basename='activite-certification')

urlpatterns = [
    path('', include(router.urls)),
]
