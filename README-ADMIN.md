# 221 SEN BARBER — Gestion du salon, comptes clients & réservations

## Accès
- **Espace client** : `compte.html` (inscription / connexion avec téléphone + PIN 6 chiffres, réservation, suivi).
- **Gestion du salon** : `admin.html` — chacun choisit son espace et entre son mot de passe.

### Comptes du personnel (mots de passe par défaut — À CHANGER)
| Espace | Accès | Mot de passe |
|---|---|---|
| **Gérant** | voit TOUT le salon : coupes, pourboires, dépenses, comptes | `gerant221` |
| **Bocar** | note et voit uniquement SES coupes / pourboires / rendez-vous | `bocar221` |
| **Do** | idem | `do221` |
| **Vito** | idem | `vito221` |

## 📒 Gestion (remplace le cahier)
Onglets de `admin.html` :
- **Cahier** — chaque coupe : coiffeur, prestation (le tarif se remplit tout seul, modifiable),
  montant payé, **pourboire**, moyen de paiement (Espèces / Wave / Orange Money), client (facultatif), jour.
- **Dépenses** — tout ce que le salon paie : quoi, catégorie, montant, jour.
- **Comptes** — sur la période choisie (aujourd'hui, hier, 7 jours, ce mois, mois dernier, ou dates libres) :
  recettes − dépenses = reste, détail par coiffeur (coupes, recettes, pourboires),
  par moyen de paiement, dépenses par catégorie, jour par jour, export Excel (CSV).
- **Réservations / Clients** — comme avant. Passer un rendez-vous en « Terminé » pré-remplit le cahier.

Règles :
- Un **coiffeur** ne note que pour lui-même et ne voit que ses lignes. Il peut supprimer une ligne
  saisie **le jour même** (erreur de frappe) ; après, seul le gérant peut.
- Le **gérant** note pour n'importe quel coiffeur, voit tout et peut tout supprimer.
- Les pourboires sont comptés à part : ils ne rentrent pas dans les recettes du salon.

Base de données : le script `supabase/gestion.sql` crée les tables `cuts` et `expenses`
et leurs fonctions. À exécuter une fois dans Supabase > SQL Editor.

---

## ✅ Mode actuel : EN LIGNE (Supabase — partagé partout)
Les comptes et réservations sont stockés sur **Supabase**. Une réservation faite
sur le téléphone d'un client apparaît **immédiatement** dans l'espace du coiffeur
concerné et dans celui du gérant, sur **n'importe quel appareil**.

- Projet Supabase : `dewnediinhuqyhjttzfk`
- Le site utilise uniquement la **clé anon (publique)**. Les PIN et mots de passe
  sont hachés côté serveur (bcrypt via `pgcrypto`) et ne sont jamais lisibles.
- L'accès direct aux tables est bloqué (RLS) : tout passe par des fonctions
  sécurisées (`register_client`, `login_client`, `create_booking`,
  `staff_login`, `staff_bookings`, etc.).

### 🔐 Sécurité — à faire
1. **Régénérer** la clé `service_role` et le *access token* Supabase (ils ont été
   partagés pendant la mise en place). La clé anon peut rester.
2. **Changer les mots de passe** du personnel avant l'ouverture au public
   (voir ci-dessous).

### Changer un mot de passe du personnel
Dans le **SQL Editor** de Supabase, exécuter (exemple pour Bocar) :
```sql
update staff set pass_hash = crypt('NOUVEAU_MOT_DE_PASSE', gen_salt('bf'))
where name = 'Bocar';
```
