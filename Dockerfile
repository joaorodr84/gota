# The Gota server as a container. Read docs/hosting-plan.md first.
#
# Base: Debian slim, not Alpine. pdfjs and the OCR programs below are tested on glibc, and a
# musl surprise would show up as a scan that silently reads worse.
#
# Pinned to an exact version AND its digest (GOTA-86): the version says what it is to a reader, the
# digest makes the build the same bytes tomorrow even if the tag is moved. A floating `22` would
# take in a new Node on any rebuild with nobody having looked at it. Dependabot proposes the next
# tag and digest every week; docs/updates.md says how fast a security fix is taken.
FROM node:22.24.0-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# Scanned reports are read with pdftoppm and tesseract (apps/server/src/scan.js). Without them
# the server still starts and answers 501 for a scan, so a missing package would go unnoticed.
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-por \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
WORKDIR /app

# Manifests first, so a code change does not reinstall every dependency.
COPY package.json package-lock.json ./
COPY apps/parsers/package.json apps/parsers/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev && npm cache clean --force

# .dockerignore keeps .env, data/, user-data/, PDFs and database dumps out of this copy.
COPY apps apps
COPY VERSION ./

# The image holds code only. DATABASE_URL, GOTA_FILE_KEY and the rest come from the host when the
# container starts (GOTA-71, GOTA-75), never from a file in here.
USER node
EXPOSE 6074

# No curl in the image: Node does the request. A refused connection, a non-200 or a hang all fail.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||6074)+'/health',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.status===200?0:1),()=>process.exit(1))"]

CMD ["node", "apps/server/src/main.js"]
