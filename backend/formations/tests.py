from datetime import date, timedelta
from tempfile import TemporaryDirectory

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from formations.models import (
    TypeFormation, Formation, TypeCertification, Certification,
    AuditCertification, NonConformite, ProducteurPieceJointe,
    ActiviteCertification,
)
from producteurs.models import Producteur
from cooperatives.models import Cooperative


class FormationsBaseTestCase(TestCase):
    """Données communes : utilisateur habilité (animateur par défaut), producteur, catalogue."""

    def setUp(self):
        self.client = APIClient()
        # Rôle par défaut via signal : animateur → CanManageCertificationDD OK
        self.user = User.objects.create_user(username='tester', password='pass')
        self.client.force_authenticate(user=self.user)

        self.producteur = Producteur.objects.create(
            code='FP01', nom='Rakoto', commune='Sambava', sexe='M', actif=True
        )
        self.coop = Cooperative.objects.create(
            code='FCOOP1', nom='Coop Sava', commune='Sambava'
        )
        self.type_formation = TypeFormation.objects.create(
            nom='Formation Récolte Durable', duree_jours=2
        )
        self.type_cert = TypeCertification.objects.create(
            nom='Rainforest Alliance', code='RA', niveau='rainforest',
            duree_validite_ans=3,
        )


class TypeFormationApiTests(FormationsBaseTestCase):
    def test_list_only_actif(self):
        TypeFormation.objects.create(nom='Ancienne formation', actif=False)
        response = self.client.get('/api/formations/types-formations/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data.get('results', response.data)
        noms = [t['nom'] for t in data]
        self.assertEqual(len(data), 1)
        self.assertNotIn('Ancienne formation', noms)

    def test_create_type_formation(self):
        response = self.client.post('/api/formations/types-formations/', {
            'nom': 'Formation Compostage', 'duree_jours': 1,
        })
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)

    def test_duplicate_nom_rejected(self):
        response = self.client.post('/api/formations/types-formations/', {
            'nom': 'Formation Récolte Durable',
        })
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class FormationApiTests(FormationsBaseTestCase):
    def _payload(self, **overrides):
        data = {
            'producteur': self.producteur.id,
            'type_formation': self.type_formation.id,
            'date_formation': '2026-05-10',
            'lieu': 'Sambava',
            'organisme': 'RAMEX',
            'certificat_obtenu': True,
        }
        data.update(overrides)
        return data

    def test_create_formation(self):
        response = self.client.post('/api/formations/formations/', self._payload())
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertTrue(Formation.objects.filter(producteur=self.producteur).exists())

    def test_filter_by_producteur_and_certificat(self):
        self.client.post('/api/formations/formations/', self._payload())
        self.client.post(
            '/api/formations/formations/',
            self._payload(date_formation='2026-05-20', certificat_obtenu=False)
        )

        response = self.client.get('/api/formations/formations/', {
            'producteur': self.producteur.id, 'certificat_obtenu': 'true',
        })
        data = response.data.get('results', response.data)
        self.assertEqual(len(data), 1)
        self.assertTrue(data[0]['certificat_obtenu'])

    def test_filter_by_date_range(self):
        self.client.post('/api/formations/formations/', self._payload())
        self.client.post(
            '/api/formations/formations/',
            self._payload(date_formation='2026-05-20')
        )
        response = self.client.get('/api/formations/formations/', {
            'date_formation__gte': '2026-05-15',
            'date_formation__lte': '2026-05-31',
        })
        data = response.data.get('results', response.data)
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]['date_formation'], '2026-05-20')

    def test_list_can_order_by_location(self):
        from geographie.models import Agence, District, Region

        region = Region.objects.create(nom='SAVA', code='SAV')
        district = District.objects.create(region=region, nom='Andapa', code='AND')
        agence = Agence.objects.create(nom='Agence Nord', district=district, code='AN')
        self.user.profile.agence = agence
        self.user.profile.save()
        self.coop.agence = agence
        self.coop.save()
        self.producteur.cooperative = self.coop
        self.producteur.save()

        Formation.objects.create(
            producteur=self.producteur,
            type_formation=self.type_formation,
            date_formation=date(2026, 5, 10),
            lieu='Zanatsara',
            organisme='RAMEX',
        )
        Formation.objects.create(
            producteur=self.producteur,
            type_formation=self.type_formation,
            date_formation=date(2026, 5, 10),
            lieu='Andapa',
            organisme='RAMEX',
        )

        response = self.client.get('/api/formations/formations/', {'ordering': 'lieu'})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data.get('results', response.data)
        self.assertEqual([row['lieu'] for row in data], ['Andapa', 'Zanatsara'])

    def test_statistiques(self):
        self.client.post('/api/formations/formations/', self._payload())
        response = self.client.get('/api/formations/formations/statistiques/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total_formations'], 1)
        self.assertEqual(response.data['producteurs_formes'], 1)
        self.assertEqual(response.data['avec_certificat'], 1)

    def test_par_producteur_requires_param(self):
        response = self.client.get('/api/formations/formations/par_producteur/')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_par_producteur_returns_only_his_formations(self):
        self.client.post('/api/formations/formations/', self._payload())
        other = Producteur.objects.create(
            code='FP02', nom='Ravao', commune='Andapa', sexe='F', actif=True
        )
        response = self.client.get(
            '/api/formations/formations/par_producteur/',
            {'producteur_id': other.id},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 0)


class CertificationApiTests(FormationsBaseTestCase):
    def _payload(self, **overrides):
        data = {
            'producteur': self.producteur.id,
            'type_certification': self.type_cert.id,
            'numero_certificat': 'RA-2026-001',
            'date_obtention': '2026-01-15',
            'date_expiration': '2028-01-15',
            'statut': 'valide',
        }
        data.update(overrides)
        return data

    def test_create_certification_for_producteur(self):
        response = self.client.post('/api/formations/certifications/', self._payload())
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertTrue(
            Certification.objects.filter(producteur=self.producteur).exists()
        )

    def test_create_without_producteur_and_cooperative_rejected(self):
        payload = self._payload()
        del payload['producteur']
        response = self.client.post('/api/formations/certifications/', payload)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_create_for_cooperative_only(self):
        payload = self._payload()
        del payload['producteur']
        payload['cooperative'] = self.coop.id
        response = self.client.post('/api/formations/certifications/', payload)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)

    def test_expired_certification_auto_updates_statut(self):
        # Date d'expiration passée + statut 'valide' → save() force 'expire'
        response = self.client.post('/api/formations/certifications/', self._payload(
            date_obtention='2023-01-15',
            date_expiration='2024-01-15',
        ))
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        cert = Certification.objects.get(numero_certificat='RA-2026-001')
        self.assertEqual(cert.statut, 'expire')

    def test_filter_by_statut(self):
        self.client.post('/api/formations/certifications/', self._payload())
        response = self.client.get(
            '/api/formations/certifications/', {'statut': 'valide'}
        )
        data = response.data.get('results', response.data)
        self.assertEqual(len(data), 1)

    def test_list_includes_certification_file_url(self):
        from geographie.models import Agence, District, Region

        region = Region.objects.create(nom='SAVA', code='SAV')
        district = District.objects.create(region=region, nom='Andapa', code='AND')
        agence = Agence.objects.create(nom='Agence Nord', district=district, code='AN')
        self.user.profile.agence = agence
        self.user.profile.save()
        self.coop.agence = agence
        self.coop.save()
        self.producteur.cooperative = self.coop
        self.producteur.save()
        Certification.objects.create(
            producteur=self.producteur,
            type_certification=self.type_cert,
            date_obtention=date(2026, 1, 15),
            date_expiration=date(2028, 1, 15),
            fichier_certificat='certifications/resultat.pdf',
        )

        response = self.client.get('/api/formations/certifications/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        certification = response.data['results'][0]
        self.assertTrue(
            certification['fichier_certificat'].endswith(
                '/media/certifications/resultat.pdf'
            )
        )
        self.assertTrue(
            certification['fichier_certificat_url'].endswith(
                '/media/certifications/resultat.pdf'
            )
        )

    def test_statistiques(self):
        self.client.post('/api/formations/certifications/', self._payload())
        self.client.post('/api/formations/certifications/', self._payload(
            numero_certificat='RA-2026-002',
            date_obtention='2023-01-15', date_expiration='2024-01-15',
        ))
        response = self.client.get('/api/formations/certifications/statistiques/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total_certifications'], 2)
        self.assertEqual(response.data['valides'], 1)
        self.assertEqual(response.data['expirees'], 1)
        self.assertEqual(response.data['producteurs_certifies'], 1)

    def test_historique_producteurs_filters_by_year_and_type_and_counts_unique_producers(self):
        from geographie.models import Agence, District, Region

        region = Region.objects.create(nom='SAVA', code='SAV')
        district = District.objects.create(region=region, nom='Andapa', code='AND')
        agence = Agence.objects.create(nom='Agence Nord', district=district, code='AN')
        self.user.profile.agence = agence
        self.user.profile.save()
        self.coop.agence = agence
        self.coop.save()
        self.producteur.cooperative = self.coop
        self.producteur.save()

        autre_type = TypeCertification.objects.create(
            nom='Fair Trade', code='FT', niveau='fair_trade'
        )
        autre_producteur = Producteur.objects.create(
            code='FP02', nom='Ravao', commune='Sambava', sexe='F',
            cooperative=self.coop,
        )
        for date_obtention in (date(2025, 1, 15), date(2025, 6, 15), date(2024, 1, 15)):
            Certification.objects.create(
                producteur=self.producteur,
                type_certification=self.type_cert,
                date_obtention=date_obtention,
                date_expiration=date(2028, 1, 15),
            )
        Certification.objects.create(
            producteur=autre_producteur,
            type_certification=autre_type,
            date_obtention=date(2025, 3, 15),
            date_expiration=date(2028, 3, 15),
        )
        autre_agence = Agence.objects.create(
            nom='Agence Sud', district=district, code='AS'
        )
        autre_coop = Cooperative.objects.create(
            code='FCOOP2', nom='Coop Sud', commune='Sambava', agence=autre_agence
        )
        producteur_hors_agence = Producteur.objects.create(
            code='FP03', nom='Hors périmètre', commune='Sambava', sexe='M',
            cooperative=autre_coop,
        )
        Certification.objects.create(
            producteur=producteur_hors_agence,
            type_certification=autre_type,
            date_obtention=date(2023, 3, 15),
            date_expiration=date(2028, 3, 15),
        )

        response = self.client.get(
            '/api/formations/certifications/historique-producteurs/',
            {'annee': '2025', 'certification': self.type_cert.id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(len(response.data['certifications']), 2)
        self.assertEqual(response.data['annees'], [2025, 2024])
        self.assertEqual(response.data['total_producteurs'], 2)
        self.assertEqual(
            {
                row['type_certification_id']: row['producteurs']
                for row in response.data['par_type']
            },
            {self.type_cert.id: 1, autre_type.id: 1},
        )


class AuditNonConformiteApiTests(FormationsBaseTestCase):
    def setUp(self):
        super().setUp()
        self.audit = AuditCertification.objects.create(
            type_certification=self.type_cert,
            date_audit=date(2026, 3, 1),
            organisme='Control Union',
            resultat='non_conforme',
            resume='Constat de non-conformité majeure',
        )

    def test_create_audit(self):
        response = self.client.post('/api/formations/audits/', {
            'type_certification': self.type_cert.id,
            'date_audit': '2026-06-01',
            'resultat': 'conforme',
        })
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)

    def test_audit_lists_its_nonconformites(self):
        NonConformite.objects.create(
            audit=self.audit,
            producteur=self.producteur,
            type='majeure',
            description='Traçabilité incomplète sur 3 lots',
        )
        response = self.client.get(
            f'/api/formations/audits/{self.audit.id}/nonconformites/'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['type'], 'majeure')

    def test_create_nonconformite(self):
        response = self.client.post('/api/formations/nonconformites/', {
            'audit': self.audit.id,
            'producteur': self.producteur.id,
            'type': 'critique',
            'description': 'Usage de produits interdits',
            'date_limite': '2026-09-30',
        })
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)

    def test_resoudre_updates_statut_and_date(self):
        nc = NonConformite.objects.create(
            audit=self.audit, type='mineure',
            description='Registre incomplet',
        )
        self.assertEqual(nc.statut, 'ouverte')

        response = self.client.post(f'/api/formations/nonconformites/{nc.id}/resoudre/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        nc.refresh_from_db()
        self.assertEqual(nc.statut, 'resolue')
        self.assertIsNotNone(nc.date_resolution)

    def test_filter_nonconformites_by_statut(self):
        NonConformite.objects.create(
            audit=self.audit, type='mineure', description='NC ouverte'
        )
        NonConformite.objects.create(
            audit=self.audit, type='majeure', description='NC résolue',
            statut='resolue', date_resolution=date(2026, 3, 15),
        )
        response = self.client.get(
            '/api/formations/nonconformites/', {'statut': 'ouverte'}
        )
        data = response.data.get('results', response.data)
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]['description'], 'NC ouverte')


class ActiviteCertificationApiTests(FormationsBaseTestCase):
    def test_create_sets_responsable_automatically(self):
        response = self.client.post('/api/formations/activites-certifications/', {
            'type_activite': 'audit_interne',
            'date': '2026-04-15',
            'type_certification': self.type_cert.id,
            'cooperative': self.coop.id,
            'description': 'Audit interne annuel',
            'nombre_participants': 12,
        })
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        activite = ActiviteCertification.objects.get(
            type_activite='audit_interne'
        )
        # perform_create renseigne responsable = utilisateur courant
        self.assertEqual(activite.responsable, self.user)

    def test_filter_by_type_activite(self):
        ActiviteCertification.objects.create(
            type_activite='sensibilisation',
            date=date(2026, 2, 1),
            description='Sensibilisation collective',
        )
        ActiviteCertification.objects.create(
            type_activite='formation',
            date=date(2026, 3, 1),
            description='Formation producteurs',
        )
        response = self.client.get(
            '/api/formations/activites-certifications/',
            {'type_activite': 'formation'},
        )
        data = response.data.get('results', response.data)
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]['type_activite'], 'formation')

    def test_statistiques(self):
        ActiviteCertification.objects.create(
            type_activite='sensibilisation', date=date(2026, 2, 1),
        )
        ActiviteCertification.objects.create(
            type_activite='formation', date=date(2026, 3, 1),
        )
        response = self.client.get(
            '/api/formations/activites-certifications/statistiques/'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total'], 2)
        par_type = {row['type_activite']: row['count'] for row in response.data['par_type']}
        self.assertEqual(par_type['sensibilisation'], 1)
        self.assertEqual(par_type['formation'], 1)


class ProducteurPieceJointeApiTests(FormationsBaseTestCase):
    def setUp(self):
        super().setUp()
        from geographie.models import Agence, District, Region

        self.media_dir = TemporaryDirectory()
        self.addCleanup(self.media_dir.cleanup)
        media_settings = override_settings(MEDIA_ROOT=self.media_dir.name)
        media_settings.enable()
        self.addCleanup(media_settings.disable)

        region = Region.objects.create(nom='SAVA', code='SAV')
        district = District.objects.create(region=region, nom='Andapa', code='AND')
        self.agence = Agence.objects.create(nom='Agence Nord', district=district, code='AN')
        self.autre_agence = Agence.objects.create(
            nom='Agence Sud', district=district, code='AS'
        )
        self.user.profile.agence = self.agence
        self.user.profile.save()
        self.coop.agence = self.agence
        self.coop.save()
        self.producteur.cooperative = self.coop
        self.producteur.save()

        self.autre_coop = Cooperative.objects.create(
            code='FCOOP2', nom='Coop Sud', commune='Sambava', agence=self.autre_agence
        )
        self.producteur_hors_agence = Producteur.objects.create(
            code='FP02', nom='Ravao', commune='Sambava', sexe='F',
            cooperative=self.autre_coop,
        )

    def _upload(self, producteur, filename='resultat.pdf', piece_type='certificat_resultat'):
        return self.client.post(
            '/api/formations/pieces-jointes-producteurs/',
            {
                'producteur': producteur.id,
                'type_piece': piece_type,
                'fichier': SimpleUploadedFile(filename, b'contenu du fichier'),
            },
            format='multipart',
        )

    def test_uploads_keep_all_versions_for_the_selected_producer_and_type(self):
        first = self._upload(self.producteur)
        second = self._upload(self.producteur, filename='resultat-2.pdf')

        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.data)
        self.assertEqual(
            ProducteurPieceJointe.objects.filter(
                producteur=self.producteur,
                type_piece='certificat_resultat',
            ).count(),
            2,
        )

        response = self.client.get(
            '/api/formations/pieces-jointes-producteurs/',
            {'producteur': self.producteur.id, 'type_piece': 'certificat_resultat'},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        records = response.data.get('results', response.data)
        self.assertEqual(len(records), 2)

    def test_upload_and_history_are_limited_to_the_active_agency(self):
        response = self._upload(self.producteur_hors_agence)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('producteur', response.data)

        ProducteurPieceJointe.objects.create(
            producteur=self.producteur_hors_agence,
            type_piece='certificat_resultat',
            fichier='producteurs/pieces_jointes/hors-agence.pdf',
        )
        history = self.client.get(
            '/api/formations/pieces-jointes-producteurs/',
            {
                'producteur': self.producteur_hors_agence.id,
                'type_piece': 'certificat_resultat',
            },
        )

        self.assertEqual(history.status_code, status.HTTP_200_OK)
        records = history.data.get('results', history.data)
        self.assertEqual(len(records), 0)
