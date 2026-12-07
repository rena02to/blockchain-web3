FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 8545

CMD ["npm", "run", "node", "--", "--hostname", "0.0.0.0"]