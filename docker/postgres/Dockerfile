FROM postgres:17-bookworm
# PostgreSQL writes the key. The node group in the API and migration images can read it.
RUN install -d -o postgres -g 1000 -m 2750 /run/deskflow-db
COPY start.sh /opt/deskflow-postgres.sh
USER postgres
ENTRYPOINT ["/bin/bash", "/opt/deskflow-postgres.sh"]
CMD ["postgres"]
