# Site estático dos flashcards servido por nginx (Railway injeta $PORT).
FROM nginx:1.27-alpine

ENV PORT=8080
COPY deploy/nginx.conf.template /etc/nginx/templates/default.conf.template

COPY index.html app.js style.css sw.js manifest.webmanifest /usr/share/nginx/html/
COPY icones/ /usr/share/nginx/html/icones/
COPY data/golpes.js /usr/share/nginx/html/data/
COPY imagens/ /usr/share/nginx/html/imagens/
