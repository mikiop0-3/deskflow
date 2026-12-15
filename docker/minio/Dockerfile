FROM cgr.dev/chainguard/minio@sha256:f6ecf956e424c4c2e1fc441a1066a49bf6fc941712572799185bc9670a595990
USER 0
RUN mkdir -p /data /run/deskflow-storage && chown 1000:1000 /data /run/deskflow-storage && chmod 700 /run/deskflow-storage
COPY minio-entry.sh /opt/minio-entry.sh
ENV HOME=/tmp
USER 1000:1000
ENTRYPOINT ["/bin/bash", "/opt/minio-entry.sh"]
