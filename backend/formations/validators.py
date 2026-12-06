import os

from django.core.exceptions import ValidationError


PIECE_JOINTE_EXTENSIONS = (
    '.pdf', '.jpg', '.jpeg', '.png', '.webp', '.doc', '.docx', '.xls', '.xlsx',
)
PIECE_JOINTE_TAILLE_MAX = 10 * 1024 * 1024


def valider_piece_jointe(fichier):
    if fichier is None:
        raise ValidationError("Aucun fichier reçu (champ attendu : 'fichier').")
    if fichier.size > PIECE_JOINTE_TAILLE_MAX:
        raise ValidationError('Fichier trop volumineux (maximum 10 Mo).')
    extension = os.path.splitext(fichier.name or '')[1].lower()
    if extension not in PIECE_JOINTE_EXTENSIONS:
        raise ValidationError(
            'Type de fichier non autorisé. Formats acceptés : PDF, images, Word, Excel.'
        )
