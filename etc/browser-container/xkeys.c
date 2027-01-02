// Single input queue, one private SOCK_SEQPACKET pair, no user data in argv.
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
#include <xdo.h>

// Only the input worker drives this Xvfb keyboard. A previous worker can
// have died between the press and release halves of a shortcut.
static int release_keys(xdo_t *x) {
    char down[32];
    charcodemap_t keys[256] = {0};
    int count = 0;
    XQueryKeymap(x->xdpy, down);
    for (int i = 8; i < 256; ++i) {
        if (down[i/8] & (1 << (i%8))) keys[count++].code = i;
    }
    return count && xdo_send_keysequence_window_list_do(x, CURRENTWINDOW, keys, count, 0, NULL, 0);
}

static int dispatch(xdo_t *x, char op, const char *key) {
    if (op == 'r' && !*key) return release_keys(x);
    if (!*key) return 1;
    switch (op) {
    case 'k': return xdo_send_keysequence_window(x, CURRENTWINDOW, key, 0);
    case 'd': return xdo_send_keysequence_window_down(x, CURRENTWINDOW, key, 0);
    case 'u': return xdo_send_keysequence_window_up(x, CURRENTWINDOW, key, 0);
    case 't': {
        // Keep xdotool's delay for temporary Unicode mappings so the
        // focused client reads the symbol before libxdo unbinds it.
        useconds_t delay = (unsigned char)key[0] >= 128 ? 12000 : 0;
        if (!xdo_get_input_state(x))
            return xdo_enter_text_window(x, CURRENTWINDOW, key, delay);
        // Match xdotool type --clearmodifiers, including restoration.
        charcodemap_t *mods = NULL;
        int count;
        if (xdo_get_active_modifiers(x, &mods, &count)) return 1;
        int error = xdo_clear_active_modifiers(x, CURRENTWINDOW, mods, count);
        if (!error) error = xdo_enter_text_window(x, CURRENTWINDOW, key, delay);
        error |= xdo_set_active_modifiers(x, CURRENTWINDOW, mods, count);
        free(mods);
        return error;
    }
    default: return 1;
    }
}

int main(void) {
    // libxdo reloads its locale from the environment for every text call.
    if (setenv("LC_ALL", "C.UTF-8", 1)) return 1;
    xdo_t *x = xdo_new(NULL);
    if (!x || release_keys(x)) return 1;
    char data[1 + 256 + 1]; // opcode, bounded key payload and terminator
    ssize_t n;
    while ((n = recv(STDIN_FILENO, data, sizeof(data), MSG_TRUNC)) > 0) {
        int error = n >= (ssize_t)sizeof(data) || memchr(data, 0, n);
        if (!error) {
            data[n] = 0;
            error = dispatch(x, data[0], data + 1);
        }
        // Finish the command before the next pointer/key action. Discard
        // mapping notifications from temporary Unicode bindings.
        XSync(x->xdpy, True);
        if (send(STDOUT_FILENO, error ? "0" : "1", 1, MSG_NOSIGNAL) != 1) break;
    }
    release_keys(x);
    xdo_free(x);
    return n < 0;
}
