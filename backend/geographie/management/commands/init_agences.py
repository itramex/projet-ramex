"""Initialise les six agences districtales et migre les anciennes affectations.

Usage : python manage.py init_agences
"""
from django.db import transaction
from django.core.management.base import BaseCommand

from cooperatives.models import Cooperative
from geographie.models import Agence, District, Region
from users.models import UserProfile


AGENCES = [
    {
        'code': 'WMN',
        'nom': 'WMN',
        'region': 'Analanjirofo',
        'region_code': 'ANJ',
        'district_code': 'MRT',
        'district': 'Maroantsetra',
    },
    {
        'code': 'SBV',
        'nom': 'SBV',
        'region': 'SAVA',
        'region_code': 'SAVA',
        'district_code': 'SMB',
        'district': 'Sambava',
    },
    {
        'code': 'APA',
        'nom': 'APA',
        'region': 'SAVA',
        'region_code': 'SAVA',
        'district_code': 'AND',
        'district': 'Andapa',
    },
    {
        'code': 'ANM',
        'nom': 'ANM',
        'region': 'SAVA',
        'region_code': 'SAVA',
        'district_code': 'ANT',
        'district': 'Antalaha',
    },
    {
        'code': 'MNA',
        'nom': 'MNA',
        'region': 'Analanjirofo',
        'region_code': 'ANJ',
        'district_code': 'MNR',
        'district': 'Mananara',
    },
    {
        'code': 'AMB',
        'nom': 'AMB',
        'region': 'Diana',
        'region_code': 'DIA',
        'district_code': 'AMB',
        'district': 'Ambanja',
    },
]

ANCIENNES_AGENCES = ['AG-SMV', 'AG-VHR', 'AG-ANT', 'AG-AND']


class Command(BaseCommand):
    help = "Initialise les agences WMN, SBV, APA, ANM, MNA et AMB."

    @transaction.atomic
    def handle(self, *args, **options):
        agences = {}
        for spec in AGENCES:
            region, _ = Region.objects.get_or_create(
                nom=spec['region'],
                defaults={'code': spec['region_code'], 'actif': True},
            )
            district, _ = District.objects.get_or_create(
                region=region,
                nom=spec['district'],
                defaults={'code': spec['district_code'], 'actif': True},
            )
            agence, created = Agence.objects.get_or_create(
                code=spec['code'],
                defaults={
                    'nom': spec['nom'],
                    'district': district,
                    'actif': True,
                },
            )
            if not created and (
                agence.nom != spec['nom'] or agence.district_id != district.id
            ):
                agence.nom = spec['nom']
                agence.district = district
                agence.save(update_fields=['nom', 'district'])
            agences[spec['code']] = agence
            state = self.style.SUCCESS('cree') if created else 'deja existant'
            self.stdout.write(f"Agence {spec['code']} : {state}")

        anciennes = Agence.objects.filter(code__in=ANCIENNES_AGENCES)
        if anciennes.exists():
            # Au premier passage, toutes les données importées avec les anciennes
            # agences appartiennent à WMN. Les passages suivants ne les écrasent pas.
            Cooperative.objects.all().update(agence=agences['WMN'])
            UserProfile.objects.filter(agence__in=anciennes).update(
                agence=agences['WMN']
            )
            anciennes.delete()
            self.stdout.write("Anciennes agences supprimées après migration des rattachements.")

        total = Agence.objects.count()
        self.stdout.write(self.style.SUCCESS(
            f"Termine : {total} agence(s), {Cooperative.objects.filter(agence=agences['WMN']).count()} "
            "cooperative(s) rattachee(s) a WMN."
        ))
