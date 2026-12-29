// Short-lived helper for the worker's single-output Xvfb display.
#include <X11/extensions/Xrandr.h>
#include <limits.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <xdo.h>

extern char **environ;

static unsigned number(const char *value) {
    char *end;
    unsigned long n = strtoul(value, &end, 10);
    return *value >= '0' && *value <= '9' && !*end && n <= INT_MAX ? n : 0;
}

// Use the same fresh visible PID and class lookup as xdotool search.
// A saved XID can be stale after the owner closes a window.
static Window browser(Display *d, const char *pid) {
    xdo_t *x = xdo_new_with_opened_display(d, DisplayString(d), 0);
    xdo_search_t search = {
        .pid = number(pid), .max_depth = -1, .only_visible = 1, .limit = 1,
        .winclass = "^(google-chrome(-stable)?|chromium)$", .require = SEARCH_ALL,
        .searchmask = SEARCH_CLASS | SEARCH_PID | SEARCH_ONLYVISIBLE
    };
    Window *windows = NULL;
    unsigned count = 0;
    if (!x || !search.pid || xdo_search_windows(x, &search, &windows, &count) || !count)
        exit(1);
    Window window = windows[0];
    free(windows);
    xdo_free(x);
    return window;
}

// Keep xrandr's CRTC sequencing and recovery on a failed switch.
static int select_mode(char *name) {
    char *args[] = {"xrandr", "--output", "screen", "--mode", name, NULL};
    pid_t pid;
    int status;
    return posix_spawnp(&pid, args[0], NULL, NULL, args, environ) == 0 &&
           waitpid(pid, &status, 0) == pid && WIFEXITED(status) && !WEXITSTATUS(status);
}

int main(int argc, char **argv) {
    if (argc != 3 && (argc != 4 || strcmp(argv[3], "--fit-only"))) return 1;
    unsigned w = number(argv[1]), h = number(argv[2]);
    if (w < 390 || h < 240 || w > 1920 || h > 1920 || w*h > 1920*1080 || ((w|h)&1))
        return 1;

    Display *d = XOpenDisplay(NULL);
    if (!d) return 1;
    const char *pid = getenv("BROWSER_PID");
    Window window = pid && *pid ? browser(d, pid) : None;
    Window root = DefaultRootWindow(d);
    XRRScreenResources *s = XRRGetScreenResourcesCurrent(d, root);
    if (!s || s->ncrtc != 1 || s->noutput != 1) return 1;
    XRRCrtcInfo *crtc = XRRGetCrtcInfo(d, s, s->crtcs[0]);
    if (!crtc) return 1;
    RROutput output = s->outputs[0];
    RRMode current = crtc->mode, previous = None, target = None;
    XRRFreeCrtcInfo(crtc);

    char name[32];
    unsigned len = snprintf(name, sizeof(name), "shiba-%ux%u", w, h);
    for (int i = 0; i < s->nmode; i++) {
        XRRModeInfo m = s->modes[i];
        if (m.id == current && m.nameLength >= 6 && !memcmp(m.name, "shiba-", 6))
            previous = m.id;
        if (m.nameLength == len && !memcmp(m.name, name, len)) {
            if (m.width != w || m.height != h) return 1;
            target = m.id;
        }
    }
    XRRFreeScreenResources(s);
    if (argc == 4) {
        int x, y;
        unsigned width, height, border, depth;
        Window parent;
        if (!window || !target || target != current ||
            !XGetGeometry(d, window, &parent, &x, &y, &width, &height, &border, &depth)) return 1;
        if (!x && !y && width == w && height == h) return 0;
    }
    if (!target) {
        XRRModeInfo mode = {
            .width = w, .height = h, .dotClock = w*h*60,
            .hSyncStart = w, .hSyncEnd = w, .hTotal = w,
            .vSyncStart = h, .vSyncEnd = h, .vTotal = h,
            .name = name, .nameLength = len
        };
        target = XRRCreateMode(d, root, &mode);
        if (!target) return 1;
    }
    if (target != current) {
        // Adding the same output mode again also covers interrupted switches.
        XRRAddOutputMode(d, output, target);
        XSync(d, False);
        if (!select_mode(name)) return 1;
    }
    if (window) XMoveResizeWindow(d, window, 0, 0, w, h);
    if (previous && previous != target) {
        XRRDeleteOutputMode(d, output, previous);
        XRRDestroyMode(d, previous);
    }
    XCloseDisplay(d);
    return 0;
}
