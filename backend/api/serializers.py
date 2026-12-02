from rest_framework import serializers
from geographie.models import Agence
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from users.permissions import is_admin


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Custom JWT serializer to include user role and profile info"""
    agence_id = serializers.IntegerField(write_only=True, required=True)
    
    def validate(self, attrs):
        data = super().validate(attrs)
        user = self.user
        if hasattr(user, 'profile') and not user.profile.actif:
            raise serializers.ValidationError({'detail': "Ce compte est inactif."})

        agences = Agence.objects.filter(pk=attrs['agence_id'], actif=True)
        if not is_admin(user):
            agences = agences.filter(users__actif=True, users__user=user)
        agence = agences.first()
        if agence is None:
            raise serializers.ValidationError(
                {'agence_id': "Cette agence n'est pas attribuée à ce compte ou est inactive."}
            )

        # Conserver le périmètre choisi dans le refresh et l'access token.
        refresh = RefreshToken(data['refresh'])
        refresh['agence_id'] = agence.pk
        data['refresh'] = str(refresh)
        data['access'] = str(refresh.access_token)

        data['user'] = {
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'is_staff': user.is_staff,
            'is_superuser': user.is_superuser,
        }
        
        # Add profile info
        if hasattr(user, 'profile'):
            data['user']['role'] = user.profile.role
            data['user']['telephone'] = user.profile.telephone
            data['user']['poste'] = user.profile.poste
            if user.profile.cooperative:
                data['user']['cooperative'] = {
                    'id': user.profile.cooperative.id,
                    'nom': user.profile.cooperative.nom,
                    'code': user.profile.cooperative.code,
                }
            if agence:
                data['user']['agence'] = {
                    'id': agence.id,
                    'nom': agence.nom,
                }
        else:
            # Default role if no profile
            data['user']['role'] = 'animateur'
        
        # Determine role_display based on superuser/staff status first
        if user.is_superuser or user.is_staff:
            data['user']['role_display'] = 'Administrateur'
        elif hasattr(user, 'profile'):
            data['user']['role_display'] = user.profile.get_role_display()
        else:
            data['user']['role_display'] = 'Visualiseur'

        # #29 — Indicateur de confidentialité par agence (bandeau frontend)
        from users.permissions import can_see_all_data
        data['user']['see_all_data'] = can_see_all_data(user)

        return data
