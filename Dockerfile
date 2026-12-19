# COUNT: one container serves the API, the WebSocket game server and the built web client.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY packages/art/package.json packages/art/
RUN npm ci --workspaces --include-workspace-root --ignore-scripts
COPY . .
ARG VITE_SERVER_URL=""
RUN npm run build -w @count/client

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=2567 CLIENT_DIST=/app/apps/client/dist
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/engine ./packages/engine
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/client/dist ./apps/client/dist
USER node
EXPOSE 2567
HEALTHCHECK --interval=20s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||2567)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "run", "start", "-w", "@count/server"]
