from rest_framework import serializers
from django.core.exceptions import ValidationError as DjangoValidationError
from users.permissions import get_user_agence
from .validators import valider_piece_jointe
from .models import (
    TypeFormation, Formation, TypeCertification, Certification,
    AuditCertification, NonConformite, ProducteurPieceJointe,
    ActiviteCertification,
)


class TypeFormationSerializer(serializers.ModelSerializer):
    class Meta:
        model = TypeFormation
        fields = '__all__'


class FormationSerializer(serializers.ModelSerializer):
    producteur_nom = serializers.CharField(source='producteur.nom_complet', read_only=True)
    producteur_code = serializers.CharField(source='producteur.code', read_only=True)
    type_formation_nom = serializers.CharField(source='type_formation.nom', read_only=True)
    
    class Meta:
        model = Formation
        fields = '__all__'
        read_only_fields = ('date_enregistrement', 'enregistre_par')


class FormationListSerializer(serializers.ModelSerializer):
    """Serializer simplifié pour les listes"""
    producteur_nom = serializers.CharField(source='producteur.nom_complet', read_only=True)
    producteur_code = serializers.CharField(source='producteur.code', read_only=True)
    type_formation_nom = serializers.CharField(source='type_formation.nom', read_only=True)
    
    class Meta:
        model = Formation
        fields = ('id', 'producteur', 'producteur_nom', 'producteur_code', 
                  'type_formation', 'type_formation_nom', 'date_formation', 
                  'lieu', 'organisme', 'certificat_obtenu')


class TypeCertificationSerializer(serializers.ModelSerializer):
    niveau_display = serializers.CharField(source='get_niveau_display', read_only=True)
    
    class Meta:
        model = TypeCertification
        fields = '__all__'


class CertificationSerializer(serializers.ModelSerializer):
    producteur_nom = serializers.SerializerMethodField()
    producteur_code = serializers.SerializerMethodField()
    cooperative_nom = serializers.CharField(source='cooperative.nom', read_only=True, default='')
    type_certification_nom = serializers.CharField(source='type_certification.nom', read_only=True)
    type_certification_code = serializers.CharField(source='type_certification.code', read_only=True)
    statut_display = serializers.CharField(source='get_statut_display', read_only=True)
    est_valide = serializers.BooleanField(read_only=True)
    niveau_certification_display = serializers.CharField(source='type_certification.get_niveau_display', read_only=True)
    entite_label = serializers.CharField(read_only=True)
    fichier_certificat_url = serializers.SerializerMethodField()

    class Meta:
        model = Certification
        fields = (
            'id', 'producteur', 'producteur_nom', 'producteur_code',
            'cooperative', 'cooperative_nom',
            'type_certification', 'type_certification_nom', 'type_certification_code',
            'numero_certificat', 'date_obtention', 'date_expiration',
            'statut', 'statut_display', 'est_valide', 'niveau_certification_display',
            'entite_label', 'fichier_certificat', 'fichier_certificat_url',
        )
        read_only_fields = ('date_enregistrement', 'enregistre_par', 'date_modification', 'modifie_par')

    def get_producteur_nom(self, obj):
        return obj.producteur.nom_complet if obj.producteur else None

    def get_producteur_code(self, obj):
        return obj.producteur.code if obj.producteur else None

    def get_fichier_certificat_url(self, obj):
        """URL absolue du certificat joint (pièce jointe #20)."""
        if not obj.fichier_certificat:
            return None
        request = self.context.get('request')
        url = obj.fichier_certificat.url
        if request:
            return request.build_absolute_uri(url)
        return url

    def validate(self, attrs):
        """Au moins un producteur OU une coopérative doit être renseigné."""
        producteur = attrs.get('producteur')
        cooperative = attrs.get('cooperative')
        if not producteur and not cooperative:
            raise serializers.ValidationError(
                "Une certification doit être attachée à un producteur ou à une coopérative."
            )
        return attrs


class CertificationListSerializer(serializers.ModelSerializer):
    """Serialiseur simplifié pour les listes"""
    producteur_nom = serializers.SerializerMethodField()
    producteur_code = serializers.SerializerMethodField()
    fichier_certificat_url = serializers.SerializerMethodField()
    cooperative_nom = serializers.CharField(source='cooperative.nom', read_only=True, default='')
    type_certification_nom = serializers.CharField(source='type_certification.nom', read_only=True)
    type_certification_code = serializers.CharField(source='type_certification.code', read_only=True)
    statut_display = serializers.CharField(source='get_statut_display', read_only=True)
    est_valide = serializers.BooleanField(read_only=True)
    niveau_certification_display = serializers.CharField(source='type_certification.get_niveau_display', read_only=True)
    entite_label = serializers.CharField(read_only=True)

    class Meta:
        model = Certification
        fields = (
            'id', 'producteur', 'producteur_nom', 'producteur_code',
            'cooperative', 'cooperative_nom',
            'type_certification', 'type_certification_nom', 'type_certification_code',
            'numero_certificat', 'date_obtention', 'date_expiration',
            'statut', 'statut_display', 'est_valide', 'niveau_certification_display',
            'entite_label', 'fichier_certificat', 'fichier_certificat_url',
        )

    def get_producteur_nom(self, obj):
        return obj.producteur.nom_complet if obj.producteur else None

    def get_producteur_code(self, obj):
        return obj.producteur.code if obj.producteur else None

    def get_fichier_certificat_url(self, obj):
        if not obj.fichier_certificat:
            return None
        url = obj.fichier_certificat.url
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url


class AuditCertificationSerializer(serializers.ModelSerializer):
    type_certification_nom = serializers.CharField(source='type_certification.nom', read_only=True)
    type_certification_code = serializers.CharField(source='type_certification.code', read_only=True)
    resultat_display = serializers.CharField(source='get_resultat_display', read_only=True)
    nb_nonconformites = serializers.IntegerField(read_only=True)
    rapport_fichier_url = serializers.SerializerMethodField()

    class Meta:
        model = AuditCertification
        fields = '__all__'

    def get_rapport_fichier_url(self, obj):
        """URL du rapport d'audit joint (pièce jointe #20)."""
        if not obj.rapport_fichier:
            return None
        request = self.context.get('request')
        url = obj.rapport_fichier.url
        if request:
            return request.build_absolute_uri(url)
        return url


class NonConformiteSerializer(serializers.ModelSerializer):
    audit_info = AuditCertificationSerializer(source='audit', read_only=True)
    producteur_code = serializers.CharField(source='producteur.code', read_only=True)
    producteur_nom = serializers.CharField(source='producteur.nom_complet', read_only=True)
    type_display = serializers.CharField(source='get_type_display', read_only=True)
    statut_display = serializers.CharField(source='get_statut_display', read_only=True)
    fichier_preuve_url = serializers.SerializerMethodField()

    class Meta:
        model = NonConformite
        fields = '__all__'

    def get_fichier_preuve_url(self, obj):
        """URL de la preuve jointe à la non-conformité (#20)."""
        if not obj.fichier_preuve:
            return None
        request = self.context.get('request')
        url = obj.fichier_preuve.url
        if request:
            return request.build_absolute_uri(url)
        return url


class ProducteurPieceJointeSerializer(serializers.ModelSerializer):
    producteur_code = serializers.CharField(source='producteur.code', read_only=True)
    producteur_nom = serializers.CharField(source='producteur.nom_complet', read_only=True)
    type_piece_display = serializers.CharField(source='get_type_piece_display', read_only=True)
    fichier_url = serializers.SerializerMethodField()

    class Meta:
        model = ProducteurPieceJointe
        fields = (
            'id', 'producteur', 'producteur_code', 'producteur_nom',
            'type_piece', 'type_piece_display', 'fichier', 'fichier_url',
            'date_ajout', 'ajoute_par',
        )
        read_only_fields = ('date_ajout', 'ajoute_par')

    def validate_producteur(self, producteur):
        request = self.context.get('request')
        agence = get_user_agence(request.user) if request else None
        if (
            not agence
            or not producteur.cooperative_id
            or producteur.cooperative.agence_id != agence.id
        ):
            raise serializers.ValidationError(
                "Ce producteur n'est pas rattaché à votre agence."
            )
        return producteur

    def validate_fichier(self, fichier):
        try:
            valider_piece_jointe(fichier)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages[0]) from error
        return fichier

    def get_fichier_url(self, obj):
        if not obj.fichier:
            return None
        url = obj.fichier.url
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url


class ActiviteCertificationSerializer(serializers.ModelSerializer):
    type_activite_display = serializers.CharField(source='get_type_activite_display', read_only=True)
    type_certification_nom = serializers.CharField(source='type_certification.nom', read_only=True)
    cooperative_nom = serializers.CharField(source='cooperative.nom', read_only=True, default='')
    producteur_nom = serializers.SerializerMethodField()
    producteur_code = serializers.SerializerMethodField()
    responsable_nom = serializers.SerializerMethodField()

    class Meta:
        model = ActiviteCertification
        fields = (
            'id', 'type_activite', 'type_activite_display', 'date',
            'type_certification', 'type_certification_nom',
            'cooperative', 'cooperative_nom',
            'producteur', 'producteur_nom', 'producteur_code',
            'description', 'resultat', 'nombre_participants', 'notes',
            'responsable', 'responsable_nom',
            'date_creation', 'cree_par',
        )
        read_only_fields = ('date_creation', 'cree_par')

    def get_producteur_nom(self, obj):
        return obj.producteur.nom_complet if obj.producteur else None

    def get_producteur_code(self, obj):
        return obj.producteur.code if obj.producteur else None

    def get_responsable_nom(self, obj):
        if obj.responsable:
            return obj.responsable.get_full_name() or obj.responsable.username
        return None
