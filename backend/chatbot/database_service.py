from django.db.models import Count, Q
from producteurs.models import Producteur
from typing import Dict, Any

_UNSCOPED = object()

class DatabaseService:
    """Service pour exécuter des requêtes dans la base de données"""

    @staticmethod
    def _producteurs(agence_id=_UNSCOPED):
        queryset = Producteur.objects.all()
        if agence_id is _UNSCOPED:
            return queryset
        if agence_id is None:
            return queryset.none()
        return queryset.filter(cooperative__agence_id=agence_id)
    
    @staticmethod
    def count_producteurs(agence_id=_UNSCOPED) -> int:
        """Compte tous les producteurs"""
        return DatabaseService._producteurs(agence_id).count()
    
    @staticmethod
    def count_producteurs_actifs(agence_id=_UNSCOPED) -> int:
        """Compte les producteurs actifs"""
        return DatabaseService._producteurs(agence_id).filter(actif=True).count()
    
    @staticmethod
    def count_producteurs_inactifs(agence_id=_UNSCOPED) -> int:
        """Compte les producteurs inactifs"""
        return DatabaseService._producteurs(agence_id).filter(actif=False).count()
    
    @staticmethod
    def list_villages(agence_id=_UNSCOPED) -> list:
        """Liste tous les villages uniques"""
        # order_by() neutralise le Meta.ordering du modèle : sans lui, Django
        # ajoute les colonnes d'ordre au SELECT DISTINCT et les doublons survivent.
        villages = DatabaseService._producteurs(agence_id).order_by().values_list(
            'village', flat=True
        ).distinct()
        return list(villages)
    
    @staticmethod
    def search_producteur_by_name(name: str, agence_id=_UNSCOPED) -> list:
        """Recherche un producteur par nom"""
        producteurs = DatabaseService._producteurs(agence_id).filter(
            Q(nom__icontains=name) | Q(prenom__icontains=name)
        )
        return list(producteurs.values('code', 'nom', 'prenom', 'telephone', 'village'))
    
    @staticmethod
    def get_statistics(agence_id=_UNSCOPED) -> Dict[str, Any]:
        """Retourne des statistiques générales"""
        producteurs = DatabaseService._producteurs(agence_id)
        total = producteurs.count()
        actifs = producteurs.filter(actif=True).count()
        inactifs = producteurs.filter(actif=False).count()
        
        villages = producteurs.values('village').annotate(
            count=Count('id')
        ).order_by('-count')[:5]
        
        return {
            'total_producteurs': total,
            'producteurs_actifs': actifs,
            'producteurs_inactifs': inactifs,
            'pourcentage_actifs': round((actifs / total * 100) if total > 0 else 0, 2),
            'top_villages': list(villages)
        }
    
    @staticmethod
    def count_producteurs_par_village(village: str, agence_id=_UNSCOPED) -> int:
        """Compte les producteurs d'un village (recherche insensible à la casse)"""
        if not village:
            return 0
        return DatabaseService._producteurs(agence_id).filter(
            village__icontains=village
        ).count()
    
    @staticmethod
    def count_producteurs_par_sexe(sexe: str, agence_id=_UNSCOPED) -> int:
        """Compte les producteurs par genre ('M' ou 'F')"""
        return DatabaseService._producteurs(agence_id).filter(sexe=sexe).count()
    
    @staticmethod
    def list_producteurs_par_village(village: str, agence_id=_UNSCOPED) -> list:
        """Liste les producteurs d'un village (recherche insensible à la casse)"""
        if not village:
            return []
        producteurs = DatabaseService._producteurs(agence_id).filter(
            village__icontains=village
        )
        return list(producteurs.values('code', 'nom', 'prenom', 'telephone', 'village'))
    
    @staticmethod
    def list_producteurs(limit: int = 10, agence_id=_UNSCOPED) -> list:
        """Liste les premiers producteurs (10 par défaut)"""
        return list(
            DatabaseService._producteurs(agence_id).values(
                'code', 'nom', 'prenom', 'telephone', 'village'
            )[:limit]
        )
