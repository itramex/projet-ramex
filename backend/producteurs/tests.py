from datetime import date, timedelta
from io import BytesIO
import os
import tempfile

import openpyxl
from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from cooperatives.models import Cooperative
from geographie.models import Agence, District, Region
from producteurs.models import Producteur, Dotation, TypeDotation, AGR
from producteurs.import_multi_sheet import ExcelMultiSheetImporter
from producteurs.serializers import DotationSerializer, ProducteurDetailSerializer
from formations.models import Certification, TypeCertification
from parcelles.models import Parcelle
from parcelles.serializers import ParcelleListSerializer


class ProducteurCertificationSummaryTests(TestCase):
    def test_detail_includes_only_unique_certification_names_obtained_this_year(self):
        producteur = Producteur.objects.create(
            code='PCERT',
            nom='Test',
            commune='Commune A',
            sexe='M',
            actif=True,
        )
        current_year = timezone.localdate().year
        certification_types = [
            TypeCertification.objects.create(nom='Bio RAMEX', code='BIO-RAMEX'),
            TypeCertification.objects.create(nom='Fair Trade', code='FAIR-TRADE'),
        ]
        for certification_type in certification_types:
            Certification.objects.create(
                producteur=producteur,
                type_certification=certification_type,
                date_obtention=date(current_year, 2, 1),
                date_expiration=date(current_year + 1, 2, 1),
            )
        Certification.objects.create(
            producteur=producteur,
            type_certification=certification_types[0],
            date_obtention=date(current_year - 1, 2, 1),
            date_expiration=date(current_year, 2, 1),
        )

        data = ProducteurDetailSerializer(producteur).data

        self.assertEqual(data['certifications_cette_annee'], {
            'annee': current_year,
            'noms': ['Bio RAMEX', 'Fair Trade'],
        })


class ProducteurExcelExportTests(TestCase):
    def test_export_returns_workbook_with_all_requested_sections(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='exporter', password='pass', is_staff=True)
        region = Region.objects.create(nom='Région export', code='REG-EXP')
        district = District.objects.create(region=region, nom='District export', code='DIS-EXP')
        agence = Agence.objects.create(nom='Agence export', code='AG-EXP', district=district)
        self.user.profile.agence = agence
        self.user.profile.save()
        cooperative = Cooperative.objects.create(
            code='COOP-EXP',
            nom='Coopérative export',
            commune='Commune export',
            village='Village export',
            agence=agence,
        )
        producteur = Producteur.objects.create(
            code='PEXPORT',
            nom='Producteur',
            commune='Commune export',
            village='Village export',
            sexe='M',
            actif=True,
            cooperative=cooperative,
        )
        AGR.objects.create(producteur=producteur, type_agr='pisciculture', ordre=1)
        Dotation.objects.create(
            producteur=producteur,
            type_dotation='poisson',
            annee=timezone.localdate().year,
            quantite=5,
        )
        self.client.force_authenticate(user=self.user)

        response = self.client.get(f'/api/producteurs/{producteur.id}/export-excel/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response['Content-Type'],
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        workbook = openpyxl.load_workbook(BytesIO(response.content), read_only=True)
        self.assertEqual(workbook.sheetnames, [
            'Fiche Récap', 'Cumulés', 'Général', 'Ménage', 'Coopérative',
            'Environnement', 'Activités', 'Indicateurs sociaux', 'Formations', 'Dotations',
        ])
        self.assertTrue(any(
            'PEXPORT' in row for row in workbook['Général'].iter_rows(values_only=True)
        ))
        self.assertTrue(any(
            'Pisciculture' in row for row in workbook['Activités'].iter_rows(values_only=True)
        ))
        self.assertTrue(any(
            'poisson' in row for row in workbook['Dotations'].iter_rows(values_only=True)
        ))


class DotationApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='tester', password='pass')
        self.client.force_authenticate(user=self.user)
        self.producteur = Producteur.objects.create(
            code='P001',
            nom='Test',
            prenom='Prod',
            commune='Commune A',
            village='Village A',
            sexe='M',
            actif=True
        )
        Dotation.objects.create(producteur=self.producteur, type_dotation='kit_scolaire', annee=2023, quantite=3)
        Dotation.objects.create(producteur=self.producteur, type_dotation='kit_scolaire', annee=2024, quantite=2)
        Dotation.objects.create(producteur=self.producteur, type_dotation='poisson', annee=2024, quantite=1)

    def test_dotation_list_returns_cumulative_aggregates(self):
        response = self.client.get('/api/dotations/', {'producteur': self.producteur.id, 'from_year': 2023, 'to_year': 2024})
        self.assertEqual(response.status_code, 200)
        self.assertIn('cumul_par_type', response.data)
        self.assertEqual(response.data['cumul_par_type'].get('kit_scolaire'), 5)
        self.assertEqual(response.data['cumul_total'], 6)


class TypeDotationApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='type_admin', password='pass', is_staff=True
        )
        self.producteur = Producteur.objects.create(
            code='PT001',
            nom='Test',
            prenom='Producteur',
            commune='Commune A',
            village='Village A',
            sexe='M',
            actif=True,
        )
        self.client.force_authenticate(user=self.admin)

    def test_list_types(self):
        response = self.client.get('/api/types-dotations/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('results', response.data)

    def test_create_and_update_custom_type_and_use_it_for_dotation(self):
        response = self.client.post('/api/types-dotations/', {'nom': 'Matériel agricole'})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        code = response.data['code']
        self.assertEqual(response.data['nom'], 'Matériel agricole')
        self.assertTrue(
            TypeDotation.objects.filter(code=code, actif=True).exists(),
            list(TypeDotation.objects.values('code', 'nom', 'actif')),
        )

        dotation_response = self.client.post('/api/dotations/', {
            'producteur': self.producteur.id,
            'type_dotation': code,
            'annee': 2025,
            'quantite': 2,
            'details': '',
        })
        self.assertEqual(dotation_response.status_code, status.HTTP_201_CREATED, dotation_response.data)
        self.assertEqual(dotation_response.data['type_dotation_nom'], 'Matériel agricole')


        update_response = self.client.patch(
            f"/api/types-dotations/{response.data['id']}/",
            {'nom': 'Outils agricoles'},
        )
        self.assertEqual(update_response.status_code, status.HTTP_200_OK, update_response.data)
        self.assertEqual(update_response.data['nom'], 'Outils agricoles')

        delete_response = self.client.delete(f"/api/types-dotations/{response.data['id']}/")
        self.assertEqual(delete_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(TypeDotation.objects.filter(pk=response.data['id']).exists())

    def test_unused_custom_type_can_be_deleted(self):
        type_dotation = TypeDotation.objects.create(code='materiel', nom='Matériel')
        response = self.client.delete(f'/api/types-dotations/{type_dotation.id}/')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TypeDotation.objects.filter(pk=type_dotation.id).exists())

    def test_predefined_type_cannot_be_deactivated(self):
        type_dotation = TypeDotation.objects.get(code='kit_scolaire')
        response = self.client.patch(
            f'/api/types-dotations/{type_dotation.id}/',
            {'actif': False},
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        type_dotation.refresh_from_db()
        self.assertTrue(type_dotation.actif)

    def test_dotation_with_legacy_type_without_catalog_entry_can_be_serialized(self):
        dotation = Dotation.objects.create(
            producteur=self.producteur,
            type_dotation='ancien_type',
            annee=2025,
            quantite=1,
        )

        data = DotationSerializer(dotation).data

        self.assertEqual(data['type_dotation_nom'], 'ancien_type')

    def test_non_admin_cannot_create_type(self):
        user = User.objects.create_user(username='type_reader', password='pass')
        self.client.force_authenticate(user=user)
        response = self.client.post('/api/types-dotations/', {'nom': 'Type interdit'})
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class ParcelleCultureImportTests(TestCase):
    def test_imports_surface_and_feet_from_vokatra_block_for_detached_parcel(self):
        producteur = Producteur.objects.create(
            code='PX001',
            nom='Test',
            prenom='Producteur',
            commune='Commune A',
            village='Village A',
            sexe='M',
            actif=True,
        )
        workbook = openpyxl.Workbook()
        worksheet = workbook.active
        worksheet.title = 'Parcelle'
        worksheet.append([
            "Laharan'ny mpamboly (Code prod)",
            'GPS Latitude P1',
            'Vokatra 1',
            'Code parcelle',
            "Isan'ny fototra",
            "Velaran'ny tany",
            'Maridrefy',
            'Lanjam-bokatra (manta)',
        ])
        worksheet.append(['PX001', None, 'Café', 'PX001C1', 140, 2500, 'm²', 20])

        with tempfile.TemporaryDirectory() as directory:
            file_path = os.path.join(directory, 'parcelles.xlsx')
            workbook.save(file_path)
            importer = ExcelMultiSheetImporter(file_path)
            importer.import_parcelles()

        parcelle = Parcelle.objects.get(code_parcelle='PX001C1', producteur=producteur)
        self.assertEqual(float(parcelle.dimension_ha), 0.25)
        self.assertEqual(parcelle.nombre_pieds, 140)
        self.assertEqual(parcelle.surfaces_par_culture, {'cafe': 0.25})
        self.assertEqual(parcelle.pieds_par_culture, {'cafe': 140})
        serialized = ParcelleListSerializer(parcelle).data
        self.assertEqual(serialized['surfaces_par_culture'], {'cafe': 0.25})
        self.assertEqual(serialized['pieds_par_culture'], {'cafe': 140})


def _make_producteur_data(**overrides):
    """Payload minimal valide pour créer un producteur."""
    data = {
        'code': 'PX01',
        'nom': 'Rakoto',
        'prenom': 'Jean',
        'commune': 'Commune A',
        'village': 'Village A',
        'sexe': 'M',
        'actif': True,
    }
    data.update(overrides)
    return data


class ProducteurCrudApiTests(TestCase):
    """CRUD producteur : création, lecture, modification, soft delete, restauration."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='admin', password='AdminPass123!', is_staff=True
        )
        self.user = User.objects.create_user(username='basic', password='BasicPass123!')
        self.producteur = Producteur.objects.create(
            code='P001',
            nom='Test',
            prenom='Prod',
            commune='Commune A',
            village='Village A',
            sexe='M',
            actif=True
        )

    def test_create_producteur(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post('/api/producteurs/', _make_producteur_data())
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data['code'], 'PX01')
        self.assertEqual(Producteur.objects.filter(code='PX01').count(), 1)

    def test_create_producteur_with_duplicate_code_rejected(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post('/api/producteurs/', _make_producteur_data(code='P001'))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('code', response.data)

    def test_create_producteur_missing_required_field(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post('/api/producteurs/', _make_producteur_data(nom=''))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_retrieve_producteur_detail(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get(f'/api/producteurs/{self.producteur.id}/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['code'], 'P001')
        self.assertEqual(response.data['nom'], 'Test')

    def test_update_producteur(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.patch(
            f'/api/producteurs/{self.producteur.id}/', {'nom': 'NouveauNom'}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.producteur.refresh_from_db()
        self.assertEqual(self.producteur.nom, 'NouveauNom')

    def test_update_cannot_steal_existing_code(self):
        Producteur.objects.create(
            code='P002', nom='Autre', commune='Commune B', sexe='F', actif=True
        )
        self.client.force_authenticate(user=self.admin)
        response = self.client.patch(
            f'/api/producteurs/{self.producteur.id}/', {'code': 'P002'}
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('code', response.data)

    def test_delete_is_soft_delete(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.delete(
            f'/api/producteurs/{self.producteur.id}/', {'raison': 'Test'}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Toujours en base, mais inactif
        self.assertTrue(Producteur.objects.filter(id=self.producteur.id).exists())
        self.producteur.refresh_from_db()
        self.assertFalse(self.producteur.actif)
        self.assertEqual(self.producteur.desactive_par, self.admin)
        self.assertEqual(self.producteur.raison_desactivation, 'Test')

    def test_delete_already_inactive_returns_400(self):
        self.producteur.soft_delete(user=self.admin, raison='Déjà inactif')
        self.client.force_authenticate(user=self.admin)
        response = self.client.delete(f'/api/producteurs/{self.producteur.id}/')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_restaurer_reactivates_inactive_producteur(self):
        self.producteur.soft_delete(user=self.admin, raison='Inactif')
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(f'/api/producteurs/{self.producteur.id}/restaurer/')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.producteur.refresh_from_db()
        self.assertTrue(self.producteur.actif)
        self.assertIsNone(self.producteur.raison_desactivation)

    def test_restaurer_active_producteur_returns_400(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(f'/api/producteurs/{self.producteur.id}/restaurer/')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_verifier_marks_profile_verified(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(f'/api/producteurs/{self.producteur.id}/verifier/')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.producteur.refresh_from_db()
        self.assertTrue(self.producteur.verifie)
        self.assertEqual(self.producteur.verifie_par, self.admin)

    def test_verifier_already_verified_returns_400(self):
        self.producteur.verifier(user=self.admin)
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(f'/api/producteurs/{self.producteur.id}/verifier/')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class ProducteurPermissionsApiTests(TestCase):
    """IsAdminOrReadOnly : lecture pour tous, écriture pour admin."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='admin', password='AdminPass123!', is_staff=True
        )
        self.user = User.objects.create_user(username='basic', password='BasicPass123!')
        self.producteur = Producteur.objects.create(
            code='P001', nom='Test', commune='Commune A', sexe='M', actif=True
        )

    def test_anonymous_cannot_list(self):
        response = self.client.get('/api/producteurs/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_authenticated_can_read(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get('/api/producteurs/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_non_admin_cannot_create(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post('/api/producteurs/', _make_producteur_data())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_non_admin_cannot_update(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.patch(
            f'/api/producteurs/{self.producteur.id}/', {'nom': 'Hack'}
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.producteur.refresh_from_db()
        self.assertEqual(self.producteur.nom, 'Test')


class ProducteurFilterApiTests(TestCase):
    """Filtres de la liste : actif, sexe, village, recherche, femmes leaders."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='tester', password='pass')
        self.client.force_authenticate(user=self.user)

        Producteur.objects.create(
            code='F001', nom='Ravao', commune='Commune A', village='Andapa',
            sexe='F', femme_leader=True, actif=True
        )
        Producteur.objects.create(
            code='H001', nom='Rakoto', commune='Commune A', village='Sambava',
            sexe='M', femme_leader=False, actif=True
        )
        Producteur.objects.create(
            code='H002', nom='Rasamy', commune='Commune B', village='Andapa',
            sexe='M', femme_leader=False, actif=False
        )

    def _codes(self, response):
        return sorted(p['code'] for p in response.data['results'])

    def test_list_returns_all_producteurs(self):
        response = self.client.get('/api/producteurs/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['F001', 'H001', 'H002'])

    def test_filter_actif_false(self):
        response = self.client.get('/api/producteurs/', {'actif': 'false'})
        self.assertEqual(self._codes(response), ['H002'])

    def test_filter_sexe_f(self):
        response = self.client.get('/api/producteurs/', {'sexe': 'F'})
        self.assertEqual(self._codes(response), ['F001'])

    def test_filter_femme_leader(self):
        response = self.client.get('/api/producteurs/', {'femme_leader': 'true'})
        self.assertEqual(self._codes(response), ['F001'])

    def test_list_includes_mahavelona_membership_year(self):
        from producteurs.serializers import ProducteurListSerializer

        producteur = Producteur.objects.get(code='F001')
        producteur.mahavelona = True
        producteur.mahavelona_annee = 2026

        data = ProducteurListSerializer(producteur).data

        self.assertEqual(data['mahavelona_annee'], 2026)

    def test_filter_village(self):
        response = self.client.get('/api/producteurs/', {'village': 'Andapa'})
        self.assertEqual(self._codes(response), ['F001', 'H002'])

    def test_search_by_code(self):
        response = self.client.get('/api/producteurs/', {'search': 'H001'})
        self.assertEqual(self._codes(response), ['H001'])

    def test_search_by_nom(self):
        response = self.client.get('/api/producteurs/', {'search': 'rakoto'})
        self.assertEqual(self._codes(response), ['H001'])


class MahavelonaProducerListApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='mahavelona-list', password='pass')
        region = Region.objects.create(nom='Région Mahavelona', code='REG-MH')
        district = District.objects.create(
            region=region, nom='District Mahavelona', code='DIS-MH'
        )
        agence = Agence.objects.create(
            nom='Agence Mahavelona', code='AG-MH', district=district
        )
        self.user.profile.agence = agence
        self.user.profile.save()
        self.client.force_authenticate(user=self.user)
        cooperative = Cooperative.objects.create(
            code='COOP-MH',
            nom='Coopérative Mahavelona',
            commune='Commune Mahavelona',
            agence=agence,
        )
        other_agence = Agence.objects.create(
            nom='Autre agence Mahavelona',
            code='AG-MH-OTHER',
            district=district,
        )
        other_cooperative = Cooperative.objects.create(
            code='COOP-MH-OTHER',
            nom='Autre coopérative Mahavelona',
            commune='Commune Mahavelona',
            agence=other_agence,
        )

        Producteur.objects.bulk_create([
            Producteur(
                code=f'MH-{number:03d}',
                nom=f'Producteur {number:03d}',
                commune='Commune Mahavelona',
                village='Village Mahavelona',
                sexe='M',
                actif=True,
                cooperative=cooperative,
                mahavelona=True,
                mahavelona_annee=2026,
            )
            for number in range(1, 22)
        ])
        Producteur.objects.create(
            code='MH-2024',
            nom='Producteur 2024',
            commune='Commune Mahavelona',
            sexe='F',
            actif=True,
            cooperative=cooperative,
            mahavelona=True,
            mahavelona_annee=2024,
        )
        Producteur.objects.create(
            code='MH-UNKNOWN',
            nom='Année inconnue',
            commune='Commune Mahavelona',
            sexe='F',
            actif=True,
            cooperative=cooperative,
            mahavelona=True,
        )
        Producteur.objects.create(
            code='MH-OUTSIDE',
            nom='Hors périmètre agence',
            commune='Commune Mahavelona',
            sexe='F',
            actif=True,
            cooperative=other_cooperative,
            mahavelona=True,
            mahavelona_annee=2026,
        )

    def test_year_endpoint_returns_group_counts(self):
        response = self.client.get(
            '/api/producteurs/mahavelona/annees/',
            {'actif': 'true'},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data['total'], 23)
        self.assertEqual(
            response.data['annees'],
            [
                {'mahavelona_annee': 2026, 'count': 21},
                {'mahavelona_annee': 2024, 'count': 1},
                {'mahavelona_annee': None, 'count': 1},
            ],
        )

    def test_list_filters_year_and_applies_server_sort_and_twenty_item_pagination(self):
        params = {
            'actif': 'true',
            'mahavelona': 'true',
            'mahavelona_annee': '2026',
            'page_size': 20,
            'ordering': '-code',
        }
        first_page = self.client.get('/api/producteurs/', {**params, 'page': 1})
        second_page = self.client.get('/api/producteurs/', {**params, 'page': 2})

        self.assertEqual(first_page.status_code, status.HTTP_200_OK)
        self.assertEqual(first_page.data['count'], 21)
        self.assertEqual(len(first_page.data['results']), 20)
        self.assertEqual(first_page.data['results'][0]['code'], 'MH-021')
        self.assertEqual(second_page.status_code, status.HTTP_200_OK)
        self.assertEqual(len(second_page.data['results']), 1)
        self.assertEqual(second_page.data['results'][0]['code'], 'MH-001')

        unknown_year = self.client.get(
            '/api/producteurs/',
            {
                'actif': 'true',
                'mahavelona': 'true',
                'mahavelona_annee': 'unknown',
            },
        )
        self.assertEqual(unknown_year.data['count'], 1)
        self.assertEqual(unknown_year.data['results'][0]['code'], 'MH-UNKNOWN')


class ProducteurSchoolingStatsTests(TestCase):
    """Le save() recalcule la scolarisation depuis les années de naissance."""

    def test_schooling_rate_computed_from_birth_years(self):
        producteur = Producteur.objects.create(
            code='S001', nom='Parent', commune='Commune A', sexe='M',
            annee_stat_scolarisation=2026,
            annee_naissance_enfant_1=2020,  # 6 ans en 2026 → scolarisable
            annee_naissance_enfant_2=2015,  # 11 ans en 2026 → scolarisable
            continue_ecole_enfant_1=True,
            continue_ecole_enfant_2=False,   # a quitté l'école
        )
        self.assertEqual(producteur.nb_enfants_scolarises, 1)
        self.assertEqual(producteur.nb_enfants_non_scolarises, 1)
        self.assertEqual(float(producteur.taux_scolarisation), 50.0)

    def test_child_out_of_school_age_not_counted(self):
        producteur = Producteur.objects.create(
            code='S002', nom='Parent2', commune='Commune A', sexe='F',
            annee_stat_scolarisation=2026,
            annee_naissance_enfant_1=2000,  # 26 ans → hors [3, 18]
            continue_ecole_enfant_1=True,
        )
        self.assertEqual(producteur.nb_enfants_scolarises, 0)
        self.assertEqual(producteur.nb_enfants_non_scolarises, 0)
        self.assertEqual(float(producteur.taux_scolarisation), 0.0)


class ProducteurStatistiquesApiTests(TestCase):
    """Endpoint /api/producteurs/statistiques/."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='tester', password='pass')
        self.client.force_authenticate(user=self.user)

        Producteur.objects.create(
            code='A001', nom='Actif1', commune='Andapa', village='V1', sexe='M', actif=True
        )
        Producteur.objects.create(
            code='A002', nom='Actif2', commune='Andapa', village='V1', sexe='F',
            actif=True, femme_leader=True
        )
        Producteur.objects.create(
            code='I001', nom='Inactif', commune='Sambava', village='V2', sexe='M', actif=False
        )

    def test_statistics_counts(self):
        response = self.client.get('/api/producteurs/statistiques/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total'], 3)
        self.assertEqual(response.data['actifs'], 2)
        self.assertEqual(response.data['inactifs'], 1)
        self.assertEqual(response.data['femmes_leaders'], 1)

    def test_statistics_par_commune_only_counts_actifs(self):
        response = self.client.get('/api/producteurs/statistiques/')
        par_commune = {row['commune']: row['total'] for row in response.data['par_commune']}
        self.assertEqual(par_commune.get('Andapa'), 2)
        self.assertNotIn('Sambava', par_commune)

class UpdatedSinceSyncApiTests(TestCase):
    """M-23 : filtre `?updated_since=` pour la synchro incrémentale mobile."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='sync', password='pass')
        self.client.force_authenticate(user=self.user)

        self.old = Producteur.objects.create(
            code='Y001', nom='Ancien', commune='Andapa', village='V1', sexe='F', actif=True
        )
        self.recent = Producteur.objects.create(
            code='Y002', nom='Recent', commune='Andapa', village='V1', sexe='M', actif=True
        )
        # auto_now : on vieillit explicitement via update() pour contourner save()
        Producteur.objects.filter(pk=self.old.pk).update(
            date_modification=timezone.now() - timedelta(days=10)
        )

    def _codes(self, response):
        return sorted(row['code'] for row in response.data['results'])

    def test_without_param_returns_all(self):
        response = self.client.get('/api/producteurs/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['Y001', 'Y002'])

    def test_updated_since_returns_only_recent_changes(self):
        response = self.client.get('/api/producteurs/', {
            'updated_since': (timezone.now() - timedelta(days=1)).isoformat(),
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['Y002'])

    def test_depuis_alias_returns_only_recent_changes(self):
        response = self.client.get('/api/producteurs/', {
            'depuis': (timezone.now() - timedelta(days=1)).isoformat(),
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['Y002'])

    def test_invalid_updated_since_returns_400(self):
        response = self.client.get('/api/producteurs/', {'updated_since': 'pas-une-date'})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class DotationUpdatedSinceSyncApiTests(TestCase):
    """M-23 : filtre `?updated_since=` sur les dotations."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='sync2', password='pass')
        self.client.force_authenticate(user=self.user)

        self.producteur = Producteur.objects.create(
            code='Y010', nom='Sync', commune='Andapa', village='V1', sexe='M', actif=True
        )
        self.old = Dotation.objects.create(
            producteur=self.producteur, type_dotation='poisson', annee=2023, quantite=1
        )
        self.recent = Dotation.objects.create(
            producteur=self.producteur, type_dotation='volaille', annee=2024, quantite=2
        )
        Dotation.objects.filter(pk=self.old.pk).update(
            date_modification=timezone.now() - timedelta(days=10)
        )

    def test_updated_since_returns_only_modified_dotations(self):
        response = self.client.get('/api/dotations/', {
            'producteur': self.producteur.id,
            'updated_since': (timezone.now() - timedelta(days=1)).isoformat(),
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in response.data['results']]
        self.assertEqual(ids, [self.recent.id])

    def test_without_param_returns_all(self):
        response = self.client.get('/api/dotations/', {
            'producteur': self.producteur.id,
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = sorted(row['id'] for row in response.data['results'])
        self.assertEqual(ids, sorted([self.old.id, self.recent.id]))


class AGRUpdatedSinceSyncApiTests(TestCase):
    """M-23 : filtre `?updated_since=` sur les AGR."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='sync3', password='pass')
        self.client.force_authenticate(user=self.user)

        self.producteur = Producteur.objects.create(
            code='Y020', nom='Sync AGR', commune='Andapa', village='V1', sexe='F', actif=True
        )
        self.old = AGR.objects.create(
            producteur=self.producteur, type_agr='pisciculture', ordre=1
        )
        self.recent = AGR.objects.create(
            producteur=self.producteur, type_agr='aviculture', ordre=2
        )
        AGR.objects.filter(pk=self.old.pk).update(
            date_modification=timezone.now() - timedelta(days=10)
        )

    def test_updated_since_returns_only_modified_agr(self):
        response = self.client.get('/api/agr/', {
            'updated_since': (timezone.now() - timedelta(days=1)).isoformat(),
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data['results'] if isinstance(response.data, dict) else response.data
        ids = [row['id'] for row in data]
        self.assertEqual(ids, [self.recent.id])



class ProducteurNomCompletTests(TestCase):
    """nom_complet et __str__ ne doivent jamais contenir « None » (prenom nul)."""

    def _make(self, **kwargs):
        data = dict(
            code='PN01', nom='Rakoto', commune='Andapa',
            village='V1', sexe='M', actif=True,
        )
        data.update(kwargs)
        return Producteur.objects.create(**data)

    def test_nom_and_prenom(self):
        p = self._make(nom='Rakoto', prenom='Jean')
        self.assertEqual(p.nom_complet, 'Rakoto Jean')

    def test_prenom_none_omitted(self):
        p = self._make(nom='Rakoto', prenom=None)
        self.assertEqual(p.nom_complet, 'Rakoto')
        self.assertNotIn('None', p.nom_complet)

    def test_nom_blank_keeps_prenom(self):
        p = self._make(code='PN02', nom='', prenom='Jean')
        self.assertEqual(p.nom_complet, 'Jean')
        self.assertNotIn('None', p.nom_complet)

    def test_str_without_none(self):
        p = self._make(nom='Rakoto', prenom=None)
        self.assertNotIn('None', str(p))

    def test_api_list_serialization_without_none(self):
        self._make(nom='Rakoto', prenom=None)
        client = APIClient()
        user = User.objects.create_user(username='nc1', password='pass')
        client.force_authenticate(user=user)
        response = client.get('/api/producteurs/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data['results'] if isinstance(response.data, dict) else response.data
        row = next(r for r in data if r['code'] == 'PN01')
        self.assertEqual(row['nom_complet'], 'Rakoto')
        self.assertNotIn('None', row['nom_complet'])


class AGRListFilterApiTests(TestCase):
    """?producteur= / ?active= / ?type_agr= sur /api/agr/.

    Ces filtres sont appliqués manuellement dans get_queryset : le ViewSet
    redéclare filter_backends sans DjangoFilterBackend, donc filterset_fields
    serait ignoré (le mobile affichait alors la liste globale des AGR)."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='agrflt', password='pass')
        self.client.force_authenticate(user=self.user)
        self.p1 = Producteur.objects.create(
            code='AF01', nom='Uno', commune='Andapa', village='V1', sexe='M', actif=True
        )
        self.p2 = Producteur.objects.create(
            code='AF02', nom='Duo', commune='Andapa', village='V2', sexe='F', actif=True
        )
        self.a1 = AGR.objects.create(producteur=self.p1, type_agr='pisciculture', ordre=1)
        self.a2 = AGR.objects.create(producteur=self.p2, type_agr='aviculture', ordre=1)
        AGR.objects.filter(pk=self.a2.pk).update(active=False)

    def _rows(self, response):
        return response.data['results'] if isinstance(response.data, dict) else response.data

    def test_filter_by_producteur_returns_only_his_agr(self):
        response = self.client.get('/api/agr/', {'producteur': self.p1.id})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([r['id'] for r in self._rows(response)], [self.a1.id])

    def test_filter_by_active_excludes_inactive(self):
        response = self.client.get('/api/agr/', {'active': 'true'})
        ids = [r['id'] for r in self._rows(response)]
        self.assertIn(self.a1.id, ids)
        self.assertNotIn(self.a2.id, ids)

    def test_filter_by_type_agr(self):
        response = self.client.get('/api/agr/', {'type_agr': 'aviculture'})
        ids = [r['id'] for r in self._rows(response)]
        self.assertIn(self.a2.id, ids)
        self.assertNotIn(self.a1.id, ids)


class AGRStatsApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='agrstats', password='pass')
        region = Region.objects.create(nom='Région AGR stats', code='REG-AGR-STATS')
        district = District.objects.create(
            region=region, nom='District AGR stats', code='DIS-AGR-STATS'
        )
        agence = Agence.objects.create(
            nom='Agence AGR stats', code='AG-AGR-STATS', district=district
        )
        self.user.profile.agence = agence
        self.user.profile.save()
        cooperative = Cooperative.objects.create(
            code='COOP-AGR-STATS',
            nom='Coopérative AGR stats',
            commune='Commune AGR stats',
            agence=agence,
        )
        self.producteur = Producteur.objects.create(
            code='P-AGR-STATS',
            nom='Producteur AGR stats',
            commune='Commune AGR stats',
            sexe='M',
            cooperative=cooperative,
        )
        self.client.force_authenticate(user=self.user)

    def test_stats_calculates_revenue_from_quantity_and_price_and_keeps_empty_types(self):
        agr = AGR.objects.create(
            producteur=self.producteur,
            type_agr='aviculture',
            ordre=1,
            quantite_vendue_annuelle=4,
            prix_vente_unitaire=25,
        )
        AGR.objects.filter(pk=agr.pk).update(revenu_annuel_estime=50)

        response = self.client.get('/api/agr/stats/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total_revenue_by_type']['aviculture'], 100.0)
        self.assertEqual(response.data['total_revenue_by_type']['pisciculture'], 0.0)
        self.assertEqual(response.data['total_revenue'], 100.0)
        self.assertEqual(response.data['top_producteurs'][0]['total_revenue'], 100.0)


class ProducteurAgenceFilterApiTests(TestCase):
    """?agence=<id | id,id | none> — filtre d'agence héritée (Option A, P1).

    L'agence n'est pas portée par le producteur mais par sa coopérative
    (producteur.cooperative.agence) : le filtre traverse la FK coopérative.
    Le paramètre reste une intersection avec l'agence assignée au compte;
    les producteurs orphelins sont hors périmètre.
    """

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='agflt', password='pass')
        self.client.force_authenticate(user=self.user)

        from cooperatives.models import Cooperative
        from geographie.models import Agence, District, Region

        region = Region.objects.create(nom='SAVA', code='SAV')
        district = District.objects.create(region=region, nom='Andapa', code='AND')
        self.agence_1 = Agence.objects.create(nom='Agence Nord', district=district, code='AN')
        self.agence_2 = Agence.objects.create(nom='Agence Sud', district=district, code='AS')
        self.user.profile.agence = self.agence_1
        self.user.profile.save()

        coop_1 = Cooperative.objects.create(
            code='CA1', nom='Coop A', commune='Andapa', agence=self.agence_1
        )
        coop_2 = Cooperative.objects.create(
            code='CB2', nom='Coop B', commune='Andapa', agence=self.agence_2
        )
        coop_3 = Cooperative.objects.create(
            code='CC3', nom='Coop C', commune='Andapa'
        )

        self.p1 = Producteur.objects.create(
            code='AG01', nom='Un', commune='Andapa', village='V1', sexe='M',
            actif=True, cooperative=coop_1,
        )
        self.p2 = Producteur.objects.create(
            code='AG02', nom='Deux', commune='Andapa', village='V2', sexe='F',
            actif=True, cooperative=coop_1,
        )
        self.p3 = Producteur.objects.create(
            code='AG03', nom='Trois', commune='Andapa', village='V1', sexe='M',
            actif=True, cooperative=coop_2,
        )
        self.p4 = Producteur.objects.create(
            code='AG04', nom='Quatre', commune='Andapa', village='V3', sexe='F',
            actif=True, cooperative=coop_3,
        )
        self.p5 = Producteur.objects.create(
            code='AG05', nom='Cinq', commune='Andapa', village='V3', sexe='M',
            actif=True,
        )

    def _codes(self, response):
        rows = response.data['results'] if isinstance(response.data, dict) else response.data
        return sorted(r['code'] for r in rows)

    def test_filter_by_agence_id(self):
        response = self.client.get('/api/producteurs/', {'agence': self.agence_1.id})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['AG01', 'AG02'])

    def test_filter_by_none_does_not_expose_orphans_outside_agence(self):
        response = self.client.get('/api/producteurs/', {'agence': 'none'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), [])

    def test_filter_by_multiple_agences(self):
        response = self.client.get(
            '/api/producteurs/',
            {'agence': f'{self.agence_1.id},{self.agence_2.id}'},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['AG01', 'AG02'])

    def test_agence_filter_cumulates_with_village(self):
        response = self.client.get(
            '/api/producteurs/', {'agence': self.agence_1.id, 'village': 'V2'}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), ['AG02'])

    def test_list_exposes_inherited_agence(self):
        response = self.client.get('/api/producteurs/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        rows = response.data['results'] if isinstance(response.data, dict) else response.data
        by_code = {r['code']: r for r in rows}
        self.assertEqual(by_code['AG01']['agence'], self.agence_1.id)
        self.assertEqual(by_code['AG01']['agence_nom'], 'Agence Nord')
        self.assertNotIn('AG04', by_code)  # coop sans agence
        self.assertNotIn('AG05', by_code)  # sans coop

    def test_list_can_order_producteurs_by_name(self):
        response = self.client.get('/api/producteurs/', {'ordering': 'nom'})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        rows = response.data['results'] if isinstance(response.data, dict) else response.data
        self.assertEqual([row['code'] for row in rows], ['AG02', 'AG01'])

    def test_invalid_agence_value_returns_no_rows(self):
        response = self.client.get('/api/producteurs/', {'agence': 'abc'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), [])

    def test_export_csv_contains_agence_column(self):
        response = self.client.get('/api/producteurs/export/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        content = response.content.decode('utf-8')
        header = content.splitlines()[0].split(';')
        self.assertIn('Agence', header)
        self.assertIn('Agence Nord', content)

    def test_agence_filter_intersects_scoping(self):
        # A-11 — un compte scopé sur l'agence 1 qui demande l'agence 2
        # reçoit une liste VIDE : le paramètre n'élargit jamais le scoping.
        scoped = User.objects.create_user(username='scoped1', password='pass')
        scoped.profile.agence = self.agence_1
        scoped.profile.save()
        self.client.force_authenticate(user=scoped)

        response = self.client.get('/api/producteurs/', {'agence': self.agence_2.id})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._codes(response), [])

        response = self.client.get('/api/producteurs/', {'agence': self.agence_1.id})
        self.assertEqual(self._codes(response), ['AG01', 'AG02'])

        # `none` intersecté au scoping : orphelins hors agence exclus
        response = self.client.get('/api/producteurs/', {'agence': 'none'})
        self.assertEqual(self._codes(response), [])


class ProducteurResilienceApiTests(TestCase):
    """GET /api/producteurs/{id}/resilience/ — part vendue, dernière année."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='res1', password='pass')
        self.client.force_authenticate(user=self.user)
        self.p = Producteur.objects.create(
            code='RS01', nom='Res', commune='Andapa', village='V1', sexe='F', actif=True
        )

    def _agr(self, annee, vendue=0, consommee=0, produite=0):
        from history.models import AGRHistory
        return AGRHistory.objects.create(
            producteur=self.p, annee=annee, type_agr='pisciculture', ordre=1,
            quantite_vendue=vendue, quantite_consommee=consommee,
            quantite_produite=produite, revenu_annuel=0,
        )

    def test_resilient_when_majority_sold(self):
        self._agr(2025, vendue=80, consommee=20)
        response = self.client.get(f'/api/producteurs/{self.p.id}/resilience/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['resilient'])
        self.assertEqual(response.data['annee_reference'], 2025)
        self.assertEqual(response.data['taux_vente_reference'], 80.0)

    def test_not_resilient_when_mostly_consumed(self):
        self._agr(2025, vendue=20, consommee=80)
        response = self.client.get(f'/api/producteurs/{self.p.id}/resilience/')
        self.assertFalse(response.data['resilient'])

    def test_latest_year_is_the_reference(self):
        self._agr(2024, vendue=10, consommee=90)   # taux 10 %
        self._agr(2025, vendue=90, consommee=10)   # taux 90 %
        response = self.client.get(f'/api/producteurs/{self.p.id}/resilience/')
        self.assertEqual(response.data['annee_reference'], 2025)
        self.assertTrue(response.data['resilient'])
        self.assertEqual(len(response.data['par_annee']), 2)

    def test_custom_seuil(self):
        self._agr(2025, vendue=80, consommee=20)   # taux 80 %
        response = self.client.get(
            f'/api/producteurs/{self.p.id}/resilience/', {'seuil': 90}
        )
        self.assertFalse(response.data['resilient'])
        self.assertEqual(response.data['seuil'], 90.0)

    def test_no_history_returns_null(self):
        response = self.client.get(f'/api/producteurs/{self.p.id}/resilience/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['resilient'])
        self.assertIsNone(response.data['annee_reference'])


class ProducteurScolarisationCumulsTests(TestCase):
    def test_scolarisation_history_aligns_snapshots_and_school_kits_by_year(self):
        from django.utils import timezone
        from history.models import ProducteurSnapshot
        from producteurs.cumuls import build_cumuls

        annee_actuelle = timezone.localdate().year
        producteur = Producteur.objects.create(
            code='SCOL01',
            nom='Scolarisation',
            commune='Commune Test',
            sexe='F',
            actif=True,
            nb_enfants_scolarises=3,
            nb_enfants_non_scolarises=1,
        )
        ProducteurSnapshot.objects.create(
            producteur=producteur,
            annee=2024,
            code=producteur.code,
            nom=producteur.nom,
            commune=producteur.commune,
            sexe=producteur.sexe,
            nb_enfants_scolarises=2,
            nb_enfants_non_scolarises=1,
            taux_scolarisation=66.67,
        )
        Dotation.objects.create(
            producteur=producteur,
            type_dotation='kit_scolaire',
            annee=2024,
            quantite=2,
        )
        Dotation.objects.create(
            producteur=producteur,
            type_dotation='kit_scolaire',
            annee=annee_actuelle,
            quantite=1,
        )

        historique = build_cumuls(producteur)['scolarisation_par_annee']
        par_annee = {row['annee']: row for row in historique}

        self.assertEqual(list(par_annee), list(range(2024, annee_actuelle + 1)))
        self.assertEqual(par_annee[2024]['enfants_scolarises'], 2)
        self.assertEqual(par_annee[2024]['enfants_non_scolarises'], 1)
        self.assertEqual(par_annee[2024]['enfants_en_age_scolaire'], 3)
        self.assertEqual(par_annee[2024]['taux_scolarisation'], 66.67)
        self.assertTrue(par_annee[2024]['kits_scolaires_recus'])
        self.assertEqual(par_annee[annee_actuelle]['enfants_scolarises'], 3)
        self.assertEqual(par_annee[annee_actuelle]['enfants_non_scolarises'], 1)
        self.assertEqual(par_annee[annee_actuelle]['enfants_en_age_scolaire'], 4)
        self.assertTrue(par_annee[annee_actuelle]['kits_scolaires_recus'])
        if annee_actuelle > 2025:
            self.assertEqual(par_annee[2025]['enfants_en_age_scolaire'], 0)
            self.assertFalse(par_annee[2025]['kits_scolaires_recus'])

