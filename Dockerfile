FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --registry=https://mirrors.cloud.tencent.com/npm/
COPY src ./src
ENV NODE_ENV=production PORT=8787
EXPOSE 8787
# data/（往期与去重记录）和 public/（feed.xml、预览页）建议挂载到宿主机
CMD ["node", "src/server.ts"]
