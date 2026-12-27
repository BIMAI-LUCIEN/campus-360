# app.campus360b.site : l'app étudiante dans le navigateur

Même code que l'app mobile (`src/`), exporté en fichiers statiques par Expo. Mêmes comptes, même API.

## Première installation (une seule fois, dans cet ordre)

1. DNS chez LWS : enregistrement `A`, nom `app`, valeur `164.68.109.206`.
2. Sur le VPS :
   ```bash
   mkdir -p /var/www/campus360-app/releases /var/www/certbot
   certbot certonly --nginx -d app.campus360b.site
   cp /opt/campus-360/docs/deploy/app.campus360b.site.conf /etc/nginx/sites-available/app.campus360b.site
   ln -s /etc/nginx/sites-available/app.campus360b.site /etc/nginx/sites-enabled/
   nginx -t && systemctl reload nginx
   ```
3. Pousser sur `main` : `deploy-web-app.yml` exporte et publie, `deploy-vps.yml` met à jour l'API
   (le domaine doit être dans `mobile-api/lib/origins.ts` et `recruiter-web/lib/origins.ts`).

## Retour arrière

```bash
cd /var/www/campus360-app && ls -1t releases
ln -sfn releases/<commit> next && mv -Tf next current
```

## Propre au web

- Adresses des écrans et bouton Retour : `src/web/`.
- CV en PDF : `POST /api/mobile/stages/cv-pdf` (un navigateur ne sait pas créer le fichier).
- Pas d'alertes push, pas de blocage des captures d'écran.
