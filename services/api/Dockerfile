# API and dispatch worker. Build from the repository root: docker build -f services/api/Dockerfile .
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/services/api
COPY services/api/package.json services/api/package-lock.json ./
RUN npm ci --omit=dev
COPY services/api/src ./src
COPY services/api/demo ./demo
COPY db /app/db
RUN mkdir -p /data/uploads && chown node /data/uploads
USER node
EXPOSE 4000
# The worker runs from the same image with: node src/worker.ts
CMD ["node", "src/server.ts"]
