# The whole platform in one container, with sample data: website, API, forecasts and routes.
# For showing it online on a small free server (render.yaml). Everything in it is reset at each start.
FROM node:22-slim AS web
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json tsconfig.node.json tailwind.config.js postcss.config.js ./
COPY public public
COPY src src
RUN VITE_API_BASE_URL=/api/v1 npm run build

FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 tzdata && rm -rf /var/lib/apt/lists/*
# The forecasts work with today's date in India. One thread each: a small server has a tenth of a processor
ENV TZ=Asia/Kolkata PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
ENV ENVIRONMENT=sample DEBUG=false WEB_DIR=/app/web
WORKDIR /app
COPY scripts/online-versions.txt services/api/requirements.txt ./
COPY krishilink-ml/requirements.txt ml-requirements.txt
RUN grep -hv '^pytest' requirements.txt ml-requirements.txt > all.txt \
 && pip install --no-cache-dir -r all.txt -c online-versions.txt
COPY services/api services/api
COPY krishilink-ml krishilink-ml
RUN python -m compileall -q services krishilink-ml
COPY scripts/start_online.sh scripts/
COPY --from=web /web/dist web
CMD ["bash", "scripts/start_online.sh"]
