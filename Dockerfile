FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache chromium font-noto font-noto-devanagari
COPY server.mjs receipt.mjs ./
COPY static ./static
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
VOLUME /data
EXPOSE 3000
CMD ["node","server.mjs"]
