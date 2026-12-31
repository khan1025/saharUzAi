FROM maven:3.9-eclipse-temurin-21 AS java-build
WORKDIR /src
COPY sahar-admin/pom.xml .
COPY sahar-admin/src src
RUN mvn -B package

FROM eclipse-temurin:21-jre AS admin
COPY --from=java-build /src/target/sahar-admin-9.3.7.jar /app.jar
USER 10001
ENTRYPOINT ["java","-jar","/app.jar"]

FROM node:24-bookworm-slim AS web-build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY --from=web-build /app/node_modules node_modules
COPY --from=web-build /app/dist dist
COPY --from=web-build /app/build/server.cjs build/server.cjs
COPY --from=web-build /app/public public
COPY --from=web-build /app/sahar-admin/automation sahar-admin/automation
COPY --from=web-build /app/sahar-admin/src/main/resources/static/index.html sahar-admin/src/main/resources/static/index.html
COPY package.json firebase-applet-config.json ./
RUN mkdir -p data logs src/data /state && chown node:node data logs src/data /state
USER node
ENV NODE_ENV=production
CMD ["node","build/server.cjs"]
