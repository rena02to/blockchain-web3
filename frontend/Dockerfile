FROM node:22-alpine

WORKDIR /app

COPY .nvmrc ./

RUN NODE_VERSION=$(tr -d 'v\r\n' < .nvmrc) \
    && npm install -g npm@latest \
    && echo "Node version: $NODE_VERSION" \
    && node --version

COPY package*.json ./

RUN npm install

COPY . .

RUN chmod +x /app/entrypoint.sh