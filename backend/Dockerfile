FROM golang:1.22-alpine AS builder

RUN apk add --no-cache git ca-certificates

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /nexusos-api ./cmd/api

# ── Runtime ──
FROM alpine:3.19

RUN apk add --no-cache ca-certificates tzdata

COPY --from=builder /nexusos-api /usr/local/bin/nexusos-api
COPY --from=builder /app/migrations /migrations

EXPOSE 8000

CMD ["nexusos-api"]
