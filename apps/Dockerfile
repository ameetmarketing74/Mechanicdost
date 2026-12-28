# Website or CRM. Build from the repository root:
#   docker build -f apps/Dockerfile --build-arg APP=website --build-arg NEXT_PUBLIC_SITE_URL=https://www.example.in .
FROM node:22-slim AS build
ARG APP
# Values that become part of the pages must be known at build time.
ARG API_URL NEXT_PUBLIC_API_URL NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_COMPANY_NAME NEXT_PUBLIC_CONTACT_EMAIL NEXT_PUBLIC_DRIVER_APP_URL NEXT_PUBLIC_MECHANIC_APP_URL NEXT_PUBLIC_MAP_TILES NEXT_PUBLIC_MAP_CREDIT
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/web packages/web
COPY apps/admin/package.json apps/admin/
COPY apps/website/package.json apps/website/
RUN npm ci
COPY apps/$APP apps/$APP
# Empty values would replace the defaults in the code.
RUN for v in $(env | grep '=$' | cut -d= -f1); do unset $v; done; cd apps/$APP && npx next build && mkdir -p public

FROM node:22-slim
ARG APP
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 APP=$APP
WORKDIR /app
COPY --from=build /app/apps/$APP/.next/standalone ./
COPY --from=build /app/apps/$APP/.next/static ./apps/$APP/.next/static
COPY --from=build /app/apps/$APP/public ./apps/$APP/public
USER node
EXPOSE 3000
CMD ["sh", "-c", "node apps/$APP/server.js"]
