FROM golang:1.26 AS build
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY cmd/server/ ./cmd/server
COPY internal/ ./internal
COPY migrations/ ./migrations
RUN CGO_ENABLED=0 go build -o /out/shiba-server ./cmd/server

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/shiba-server /shiba-server
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/shiba-server"]
