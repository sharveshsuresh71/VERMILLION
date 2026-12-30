# Worker image for Render. The Playwright base image ships the browser; its tag must match
# the playwright-core version in package.json (both 1.66.1). Verify the tag exists before deploying.
FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
CMD ["node", "index.js"]
