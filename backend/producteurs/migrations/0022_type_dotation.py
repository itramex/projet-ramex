from django.db import migrations, models


def create_default_types(apps, schema_editor):
    TypeDotation = apps.get_model('producteurs', 'TypeDotation')
    TypeDotation.objects.bulk_create([
        TypeDotation(code='kit_scolaire', nom='Kit scolaire', systeme=True),
        TypeDotation(code='poisson', nom='Poisson', systeme=True),
        TypeDotation(code='volaille', nom='Volaille', systeme=True),
        TypeDotation(code='autre', nom='Autre', actif=False, systeme=True),
    ])


def remove_default_types(apps, schema_editor):
    TypeDotation = apps.get_model('producteurs', 'TypeDotation')
    TypeDotation.objects.filter(systeme=True).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('producteurs', '0021_dotation_date_modification'),
    ]

    operations = [
        migrations.CreateModel(
            name='TypeDotation',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('code', models.SlugField(max_length=30, unique=True, verbose_name='Code')),
                ('nom', models.CharField(max_length=100, unique=True, verbose_name='Nom')),
                ('actif', models.BooleanField(default=True, verbose_name='Actif')),
                ('systeme', models.BooleanField(default=False, verbose_name='Type prédéfini')),
                ('date_creation', models.DateTimeField(auto_now_add=True)),
                ('date_modification', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Type de dotation',
                'verbose_name_plural': 'Types de dotation',
                'ordering': ['nom'],
            },
        ),
        migrations.RunPython(create_default_types, remove_default_types),
        migrations.AlterField(
            model_name='dotation',
            name='type_dotation',
            field=models.CharField(max_length=30, verbose_name='Type de dotation'),
        ),
    ]
