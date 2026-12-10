FROM node:24-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build && mkdir -p /shared-artifacts

EXPOSE 8545

CMD ["sh", "-ec", "cp artifacts/contracts/BlockTradeMarketplace.sol/BlockTradeMarketplace.json /shared-artifacts/ && exec npm run node -- --hostname 0.0.0.0"]
