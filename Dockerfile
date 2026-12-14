# Satu image untuk semua layanan; pilih layanan lewat env SERVICE saat deploy ke Cloud Run.
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
ENV NODE_ENV=production SERVICE=gateway DATA_DIR=/tmp/data
CMD ["sh", "-c", "node services/${SERVICE}/index.js"]
