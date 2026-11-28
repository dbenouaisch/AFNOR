# Image des sauvegardes : client PostgreSQL 16 + openssl. Aucun secret dans l'image.
FROM postgres:16-alpine
RUN apk add --no-cache openssl rclone
COPY sauvegarder.sh restaurer.sh boucle.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/sauvegarder.sh /usr/local/bin/restaurer.sh /usr/local/bin/boucle.sh
ENTRYPOINT ["/usr/local/bin/boucle.sh"]
