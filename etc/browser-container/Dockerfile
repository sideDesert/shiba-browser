FROM golang:1.25-trixie AS build

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgstreamer1.0-dev \
    libgstreamer-plugins-base1.0-dev \
    libgstreamer-plugins-bad1.0-dev \
    libxdo-dev libxrandr-dev \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

# Apply the H.264 timing and keyframe fix to the exact audited publisher.
# Check the source digest before applying the zero-context patch.
WORKDIR /src/publisher
ARG PUBLISHER=github.com/livekit/gstreamer-publisher@v0.0.0-20260605221640-3cc870ffb429
RUN export GOTOOLCHAIN=go1.26.0 \
    && go mod download "$PUBLISHER" \
    && cp -R "$(go env GOMODCACHE)/$PUBLISHER/." . \
    && go mod download
COPY publisher.patch /src/publisher.patch
RUN export GOTOOLCHAIN=go1.26.0 \
    && echo 'ddfac5b215ef493211f1079bf03f41ed58759ef3dd095e40501fbed35311929f  track.go' | sha256sum -c - \
    && git apply --unidiff-zero /src/publisher.patch \
    && go test ./... \
    && go build -o /out/gstreamer-publisher .

WORKDIR /src/input-handler
COPY input-handler/go.mod input-handler/go.sum ./
RUN go mod download
COPY input-handler/*.go ./
RUN go build -o /out/input-handler .

COPY resize-display.c xkeys.c ./
RUN cc -O2 -Wall -Wextra -Werror -o /out/resize-display resize-display.c -lxdo -lXrandr -lX11
RUN cc -O2 -Wall -Wextra -Werror -o /out/xkeys xkeys.c -lxdo -lX11

FROM debian:trixie-slim AS system

# CI refreshes the signed repositories on every attempt. The two installs
# below key on the actual indexes rather than the time of the refresh.
FROM system AS debian-index
ARG INDEX_RUN
RUN apt-get update -o APT::Update::Error-Mode=any

FROM debian-index AS chrome-index
RUN set -eu; \
    mkdir /chrome; \
    if [ "$(dpkg --print-architecture)" = amd64 ]; then \
        apt-get install -y --no-install-recommends ca-certificates curl; \
        curl -fsSL --retry 3 https://dl.google.com/linux/linux_signing_key.pub -o /chrome/google.asc; \
        printf '%s\n' 'Types: deb' 'URIs: https://dl.google.com/linux/chrome/deb/' \
          'Suites: stable' 'Components: main' 'Architectures: amd64' \
          'Signed-By: /chrome/google.asc EB4C1BFD4F042F6DDDCCEC917721F63BD38B4796' \
          > /chrome/chrome.sources; \
        cp /chrome/chrome.sources /etc/apt/sources.list.d/; \
        apt-get update -o APT::Update::Error-Mode=any; \
    fi

FROM system AS browser
ENV DISPLAY=:99

RUN --mount=from=debian-index,source=/var/lib/apt/lists,target=/var/lib/apt/lists,rw \
    apt-get install -y --no-install-recommends \
    at-spi2-core \
    ca-certificates \
    dbus-daemon \
    dbus-x11 \
    fonts-liberation \
    fonts-dejavu \
    gir1.2-atspi-2.0 \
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
    python3-gi \
    x11-xserver-utils \
    xdotool \
    xvfb

RUN --mount=from=chrome-index,source=/var/lib/apt/lists,target=/var/lib/apt/lists,rw \
    --mount=from=chrome-index,source=/chrome,target=/chrome \
    set -eu; \
    apt-get install -y --no-install-recommends fonts-noto-color-emoji xclip; \
    case "$(dpkg --print-architecture)" in \
      amd64) \
        apt-get install -y --no-install-recommends curl; \
        cp /chrome/chrome.sources /etc/apt/sources.list.d/; \
        apt-get install -y --no-install-recommends google-chrome-stable; \
        ln -s /usr/bin/google-chrome-stable /usr/local/bin/shiba-browser; \
        rm -f /etc/apt/sources.list.d/chrome.sources; \
        ;; \
      *) \
        apt-get install -y --no-install-recommends chromium; \
        ln -s /usr/bin/chromium /usr/local/bin/shiba-browser; \
        ;; \
    esac

FROM browser AS release
COPY --from=build /out/ /usr/local/bin/
COPY --from=build /src/publisher/LICENSE /src/publisher/NOTICE /usr/local/share/doc/gstreamer-publisher/
COPY --chmod=755 pointer-ready /usr/local/bin/pointer-ready
COPY --chmod=755 entrypoint.sh /entrypoint.sh
COPY editable-fields.py tab_limit.py tab_guard.py profile_ready.py /usr/local/lib/shiba/

RUN useradd --uid 1000 --create-home --user-group browser && mkdir /data && chown browser:browser /data
ENV HOME=/home/browser
USER browser

# Populate the runtime user's plugin registry once per image, before the
# publisher has to compete with Chrome for CPU on every cold launch.
RUN set -eu; \
    if [ "$(dpkg --print-architecture)" = amd64 ]; then \
        test -s /opt/google/chrome/WidevineCdm/manifest.json; \
        test -s /opt/google/chrome/WidevineCdm/_platform_specific/linux_x64/libwidevinecdm.so; \
        test -u /opt/google/chrome/chrome-sandbox; \
    fi; \
    shiba-browser --version \
    && gst-inspect-1.0 ximagesrc >/dev/null \
    && gst-inspect-1.0 pulsesrc >/dev/null \
    && gst-inspect-1.0 x264enc >/dev/null \
    && gst-inspect-1.0 opusenc >/dev/null

RUN --mount=type=bind,source=tests/test_resize_display.py,target=/tmp/verify_resize.py \
    python3 -B /tmp/verify_resize.py

ENTRYPOINT ["/entrypoint.sh"]
