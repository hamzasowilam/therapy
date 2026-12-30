FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Read at build time and visible in the page: never put a secret here.
ARG VITE_API_URL=http://localhost:8000
ARG VITE_CRISIS_HOTLINE=16328
ARG VITE_CONTACT=
ENV VITE_API_URL=$VITE_API_URL VITE_CRISIS_HOTLINE=$VITE_CRISIS_HOTLINE VITE_CONTACT=$VITE_CONTACT
# Maps turn a browser's error report back into our own lines. They are kept in this stage and never served:
#   docker build --target build -t sakina-web-build . && docker run --rm sakina-web-build tar c -C /maps . > maps.tar
RUN npm run build && mkdir /maps && find dist -name "*.map" -exec mv {} /maps/ \;

FROM nginx:stable-alpine
# Addresses the browser may talk to: core API (http and ws), payment vault, LiveKit; and the file store for voice notes.
ENV CSP_CONNECT="http://localhost:8000 ws://localhost:8000 http://localhost:8100 http://localhost:7880 ws://localhost:7880" \
    CSP_MEDIA="http://localhost:8333" \
    NGINX_ENVSUBST_FILTER="^CSP_"
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
