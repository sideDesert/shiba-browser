FROM golang:1.25-trixie AS build

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgstreamer1.0-dev \
    libgstreamer-plugins-base1.0-dev \
    libgstreamer-plugins-bad1.0-dev \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

RUN GOTOOLCHAIN=go1.26.0 GOBIN=/out \
    go install github.com/livekit/gstreamer-publisher@v0.0.0-20260605221640-3cc870ffb429

WORKDIR /src/input-handler
COPY input-handler/go.mod input-handler/go.sum ./
RUN go mod download
COPY input-handler/*.go ./
RUN go build -o /out/input-handler .

FROM debian:trixie-slim

ENV DISPLAY=:99

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    dbus-x11 \
    fonts-liberation \
    fonts-dejavu \
    gstreamer1.0-tools \
    gstreamer1.0-x \
    gstreamer1.0-plugins-base \
    gstreamer1.0-plugins-good \
    gstreamer1.0-plugins-bad \
    gstreamer1.0-plugins-ugly \
    gstreamer1.0-libav \
    gstreamer1.0-pulseaudio \
    pulseaudio \
    pulseaudio-utils \
    xdotool \
    xvfb \
    && rm -rf /var/lib/apt/lists/*

RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-color-emoji xclip \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /out/ /usr/local/bin/
COPY --chmod=755 entrypoint.sh /entrypoint.sh

RUN useradd --uid 1000 --create-home --user-group browser && mkdir /data && chown browser:browser /data
ENV HOME=/home/browser
USER browser

ENTRYPOINT ["/entrypoint.sh"]
