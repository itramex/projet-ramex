from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from geographie.models import Agence
from .permissions import is_admin


class AgenceJWTAuthentication(JWTAuthentication):
    """Expose the agence sélectionnée lors du login pour le périmètre de la requête."""

    def authenticate(self, request):
        authenticated = super().authenticate(request)
        if authenticated is None:
            return None

        user, token = authenticated
        agence_id = token.get('agence_id')
        if agence_id is None:
            return user, token

        try:
            agence = Agence.objects.get(pk=agence_id, actif=True)
        except (Agence.DoesNotExist, TypeError, ValueError):
            raise AuthenticationFailed("L'agence de cette session n'est plus active.")

        profile = getattr(user, 'profile', None)
        if profile and not profile.actif:
            raise AuthenticationFailed("Ce compte est inactif.")
        if not is_admin(user) and (
            profile is None or profile.agence_id != agence.id
        ):
            raise AuthenticationFailed("Cette agence n'est plus attribuée à ce compte.")

        user._active_agence = agence
        return user, token
