/*
 * Advantun Hub - Native Linux X11/XWayland Window Embedding Host (EmbedHostLinux)
 *
 * Implements the exact same line-based stdin/stdout protocol as Windows EmbedHost.exe,
 * allowing WinBox 4, WinBox 3 (Wine), The Dude 7.14.3 (Wine), PuTTY, and Chromium/Chrome/
 * Brave/Edge (Google Workspace) windows to be embedded directly inside Advantun Hub's
 * Electron BrowserWindow on both X11 and Wayland (via XWayland).
 *
 * Build:
 *   gcc -O2 -Wall -Wextra -o assets/EmbedHostLinux native/EmbedHostLinux.c -lX11
 */

#define _GNU_SOURCE
#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <math.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/time.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/Xutil.h>

#define MAX_SESSIONS 64
#define MAX_SNAPSHOT 512
#define LINE_BUF_SIZE 65536

typedef struct {
    bool active;
    char id[128];
    char hint[128];
    pid_t root_pid;
    Window parent_win;
    Window child_win;
    bool adopted;
    bool detached;

    double dip_x, dip_y, dip_w, dip_h;
    double win_w, win_h;
    bool visible;
    bool currently_mapped;

    int last_x, last_y, last_w, last_h;
    int last_root_x, last_root_y;
    char last_title[512];

    uint64_t created_ms;
    uint64_t adopted_ms;
    uint64_t timeout_ms;

    Window snapshot[MAX_SNAPSHOT];
    int snapshot_count;
} Session;

static Display *g_dpy = NULL;
static int g_screen = 0;
static Window g_root = None;
static volatile bool g_x_error = false;
static int g_last_x_error = 0;

static Atom g_atom_net_client_list = None;
static Atom g_atom_net_wm_pid = None;
static Atom g_atom_net_wm_name = None;
static Atom g_atom_utf8_string = None;
static Atom g_atom_net_wm_window_type = None;
static Atom g_atom_net_wm_window_type_desktop = None;
static Atom g_atom_net_wm_window_type_dock = None;
static Atom g_atom_net_wm_window_type_tooltip = None;
static Atom g_atom_net_wm_window_type_popup = None;
static Atom g_atom_net_wm_window_type_dropdown = None;
static Atom g_atom_net_wm_window_type_notification = None;
static Atom g_atom_net_wm_state = None;
static Atom g_atom_net_wm_state_max_vert = None;
static Atom g_atom_net_wm_state_max_horz = None;
static Atom g_atom_net_wm_state_fullscreen = None;
static Atom g_atom_motif_wm_hints = None;
static Atom g_atom_wm_protocols = None;
static Atom g_atom_wm_delete_window = None;
static Atom g_atom_wm_take_focus = None;

static Session g_sessions[MAX_SESSIONS];

typedef struct {
    unsigned long flags;
    unsigned long functions;
    unsigned long decorations;
    long input_mode;
    unsigned long status;
} MotifWmHints;

static uint64_t now_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000ULL + (uint64_t)(ts.tv_nsec / 1000000ULL);
}

static int x11_error_handler(Display *dpy, XErrorEvent *ev) {
    (void)dpy;
    g_x_error = true;
    g_last_x_error = ev ? ev->error_code : 0;
    return 0;
}

static void emit_line(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
    putchar('\n');
    fflush(stdout);
}

static void sanitize_title(char *dst, size_t dst_sz, const char *src) {
    if (!dst || dst_sz == 0) return;
    if (!src) {
        dst[0] = '\0';
        return;
    }
    size_t j = 0;
    for (size_t i = 0; src[i] != '\0' && j + 1 < dst_sz; i++) {
        unsigned char c = (unsigned char)src[i];
        if (c == '\r' || c == '\n' || c == '\t') {
            dst[j++] = ' ';
        } else if (c == '|') {
            dst[j++] = '/';
        } else if (c >= 32) {
            dst[j++] = (char)c;
        }
    }
    dst[j] = '\0';
}

static bool contains_icase(const char *haystack, const char *needle) {
    if (!haystack || !needle || !needle[0]) return false;
    return strcasestr(haystack, needle) != NULL;
}

static bool window_exists(Window w) {
    if (!w) return false;
    XWindowAttributes attr;
    g_x_error = false;
    Status st = XGetWindowAttributes(g_dpy, w, &attr);
    XSync(g_dpy, False);
    return st != 0 && !g_x_error;
}

static bool get_window_pid(Window w, pid_t *out_pid) {
    *out_pid = 0;
    if (!w || g_atom_net_wm_pid == None) return false;
    Atom actual_type = None;
    int actual_format = 0;
    unsigned long nitems = 0, bytes_after = 0;
    unsigned char *prop = NULL;
    g_x_error = false;
    int st = XGetWindowProperty(g_dpy, w, g_atom_net_wm_pid, 0, 1, False, XA_CARDINAL,
                                &actual_type, &actual_format, &nitems, &bytes_after, &prop);
    if (st == Success && !g_x_error && prop && nitems >= 1) {
        *out_pid = (pid_t)(*(unsigned long *)prop);
        XFree(prop);
        return *out_pid > 0;
    }
    if (prop) XFree(prop);
    return false;
}

static void get_window_title(Window w, char *out, size_t out_sz) {
    out[0] = '\0';
    if (!w) return;

    if (g_atom_net_wm_name != None) {
        Atom actual_type = None;
        int actual_format = 0;
        unsigned long nitems = 0, bytes_after = 0;
        unsigned char *prop = NULL;
        g_x_error = false;
        int st = XGetWindowProperty(g_dpy, w, g_atom_net_wm_name, 0, 256, False, AnyPropertyType,
                                    &actual_type, &actual_format, &nitems, &bytes_after, &prop);
        if (st == Success && !g_x_error && prop && nitems > 0) {
            sanitize_title(out, out_sz, (const char *)prop);
            XFree(prop);
            if (out[0]) return;
        }
        if (prop) XFree(prop);
    }

    XTextProperty tp;
    g_x_error = false;
    if (XGetWMName(g_dpy, w, &tp) && !g_x_error && tp.value) {
        sanitize_title(out, out_sz, (const char *)tp.value);
        XFree(tp.value);
    }
}

static void get_window_class(Window w, char *out, size_t out_sz) {
    out[0] = '\0';
    if (!w) return;
    XClassHint ch;
    memset(&ch, 0, sizeof(ch));
    g_x_error = false;
    if (XGetClassHint(g_dpy, w, &ch) && !g_x_error) {
        snprintf(out, out_sz, "%s %s", ch.res_name ? ch.res_name : "", ch.res_class ? ch.res_class : "");
        if (ch.res_name) XFree(ch.res_name);
        if (ch.res_class) XFree(ch.res_class);
    }
}

static bool read_proc_cmdline(pid_t pid, char *out, size_t out_sz) {
    out[0] = '\0';
    if (pid <= 0) return false;
    char path[64];
    snprintf(path, sizeof(path), "/proc/%d/cmdline", (int)pid);
    int fd = open(path, O_RDONLY);
    if (fd < 0) return false;
    ssize_t n = read(fd, out, out_sz - 1);
    close(fd);
    if (n <= 0) {
        out[0] = '\0';
        return false;
    }
    for (ssize_t i = 0; i < n; i++) {
        if (out[i] == '\0') out[i] = ' ';
    }
    out[n] = '\0';
    return true;
}

static pid_t read_proc_ppid(pid_t pid) {
    if (pid <= 1) return 0;
    char path[64];
    snprintf(path, sizeof(path), "/proc/%d/stat", (int)pid);
    FILE *f = fopen(path, "r");
    if (!f) return 0;
    char buf[1024];
    if (!fgets(buf, sizeof(buf), f)) {
        fclose(f);
        return 0;
    }
    fclose(f);
    char *rparen = strrchr(buf, ')');
    if (!rparen) return 0;
    char state = 0;
    int ppid = 0;
    if (sscanf(rparen + 2, "%c %d", &state, &ppid) == 2) {
        return (pid_t)ppid;
    }
    return 0;
}

static bool is_pid_in_tree(pid_t candidate, pid_t root_pid) {
    if (candidate <= 0 || root_pid <= 0) return false;
    if (candidate == root_pid) return true;
    pid_t cur = candidate;
    for (int depth = 0; depth < 16 && cur > 1; depth++) {
        pid_t parent = read_proc_ppid(cur);
        if (parent <= 1) break;
        if (parent == root_pid) return true;
        cur = parent;
    }
    return false;
}

static bool is_ignored_window_type(Window w) {
    if (g_atom_net_wm_window_type == None) return false;
    Atom actual_type = None;
    int actual_format = 0;
    unsigned long nitems = 0, bytes_after = 0;
    unsigned char *prop = NULL;
    g_x_error = false;
    int st = XGetWindowProperty(g_dpy, w, g_atom_net_wm_window_type, 0, 8, False, XA_ATOM,
                                &actual_type, &actual_format, &nitems, &bytes_after, &prop);
    bool ignored = false;
    if (st == Success && !g_x_error && prop && nitems > 0) {
        Atom *atoms = (Atom *)prop;
        for (unsigned long i = 0; i < nitems; i++) {
            Atom a = atoms[i];
            if (a == g_atom_net_wm_window_type_desktop ||
                a == g_atom_net_wm_window_type_dock ||
                a == g_atom_net_wm_window_type_tooltip ||
                a == g_atom_net_wm_window_type_popup ||
                a == g_atom_net_wm_window_type_dropdown ||
                a == g_atom_net_wm_window_type_notification) {
                ignored = true;
                break;
            }
        }
    }
    if (prop) XFree(prop);
    return ignored;
}

static bool is_window_already_managed(Window w) {
    for (int i = 0; i < MAX_SESSIONS; i++) {
        if (g_sessions[i].active) {
            if (g_sessions[i].child_win == w || g_sessions[i].parent_win == w) {
                return true;
            }
        }
    }
    return false;
}

static void add_unique_window(Window *list, int *count, int max_count, Window w) {
    if (!w || *count >= max_count) return;
    for (int i = 0; i < *count; i++) {
        if (list[i] == w) return;
    }
    list[(*count)++] = w;
}

static void collect_tree_windows(Window root, Window *out, int *count, int max_count, int depth) {
    if (depth > 3 || *count >= max_count) return;
    Window r = None, p = None, *children = NULL;
    unsigned int nchildren = 0;
    g_x_error = false;
    if (!XQueryTree(g_dpy, root, &r, &p, &children, &nchildren) || g_x_error) {
        if (children) XFree(children);
        return;
    }
    for (unsigned int i = 0; i < nchildren && *count < max_count; i++) {
        Window cw = children[i];
        add_unique_window(out, count, max_count, cw);
        if (depth < 3) {
            collect_tree_windows(cw, out, count, max_count, depth + 1);
        }
    }
    if (children) XFree(children);
}

static int collect_candidate_windows(Window *out, int max_count) {
    int count = 0;

    // 1. EWMH _NET_CLIENT_LIST (authoritative list of real app windows across WMs)
    if (g_atom_net_client_list != None) {
        Atom actual_type = None;
        int actual_format = 0;
        unsigned long nitems = 0, bytes_after = 0;
        unsigned char *prop = NULL;
        g_x_error = false;
        int st = XGetWindowProperty(g_dpy, g_root, g_atom_net_client_list, 0, 1024, False, XA_WINDOW,
                                    &actual_type, &actual_format, &nitems, &bytes_after, &prop);
        if (st == Success && !g_x_error && prop && nitems > 0) {
            Window *wins = (Window *)prop;
            for (unsigned long i = 0; i < nitems && count < max_count; i++) {
                add_unique_window(out, &count, max_count, wins[i]);
            }
        }
        if (prop) XFree(prop);
    }

    // 2. Fallback / supplement via XQueryTree (for WMs without _NET_CLIENT_LIST or before EWMH registration)
    collect_tree_windows(g_root, out, &count, max_count, 0);
    return count;
}

static bool is_in_snapshot(const Session *s, Window w) {
    for (int i = 0; i < s->snapshot_count; i++) {
        if (s->snapshot[i] == w) return true;
    }
    return false;
}

static bool is_valid_app_window(Window w) {
    if (!w || w == g_root || is_window_already_managed(w)) return false;
    XWindowAttributes attr;
    g_x_error = false;
    if (!XGetWindowAttributes(g_dpy, w, &attr) || g_x_error) return false;
    if (attr.class == InputOnly) return false;
    if (attr.override_redirect) return false;
    if (attr.map_state != IsViewable) return false;
    if (attr.width < 60 || attr.height < 40) return false;
    if (is_ignored_window_type(w)) return false;

    // Require either WM_CLASS, WM_NAME, or _NET_WM_PID so we skip bare WM decoration wrapper frames
    char wclass[256], wtitle[256];
    pid_t wpid = 0;
    get_window_class(w, wclass, sizeof(wclass));
    get_window_title(w, wtitle, sizeof(wtitle));
    get_window_pid(w, &wpid);
    if (!wclass[0] && !wtitle[0] && wpid <= 0) return false;
    // Skip Advantun Hub's own Electron windows
    if (contains_icase(wclass, "advantun-hub") || contains_icase(wtitle, "Advantun Hub")) return false;
    return true;
}

static bool matches_hint(const Session *s, Window w, pid_t wpid, const char *wclass, const char *wtitle, const char *cmdline) {
    (void)w;
    if (!s->hint[0]) return false;

    if (strcmp(s->hint, "browser") == 0) {
        // Surgical rule: match ONLY browsers launched with Advantun Hub's isolated profile!
        if (cmdline[0] && contains_icase(cmdline, "google-workspace-profile")) {
            return true;
        }
        return false;
    }
    if (strcmp(s->hint, "putty") == 0) {
        return contains_icase(wclass, "putty") || contains_icase(wtitle, "putty") ||
               contains_icase(cmdline, "putty");
    }
    if (strcmp(s->hint, "thedude") == 0) {
        return contains_icase(wclass, "dude") || contains_icase(wtitle, "dude") ||
               contains_icase(cmdline, "dude.exe");
    }
    if (strcmp(s->hint, "winbox3") == 0) {
        return contains_icase(wclass, "winbox") || contains_icase(wtitle, "winbox") ||
               contains_icase(cmdline, "winbox64.exe") || contains_icase(cmdline, "winbox.exe");
    }
    if (strcmp(s->hint, "winbox4") == 0) {
        return contains_icase(wclass, "winbox") || contains_icase(wtitle, "winbox") ||
               contains_icase(cmdline, "winbox");
    }
    if (strcmp(s->hint, "anydesk") == 0) {
        return contains_icase(wclass, "anydesk") || contains_icase(wtitle, "anydesk") ||
               contains_icase(cmdline, "anydesk");
    }
    if (strncmp(s->hint, "exe:", 4) == 0) {
        const char *base = s->hint + 4;
        return contains_icase(wclass, base) || contains_icase(wtitle, base) ||
               contains_icase(cmdline, base);
    }
    (void)wpid;
    return false;
}

static Window find_window_for_session(Session *s) {
    Window candidates[MAX_SNAPSHOT];
    int count = collect_candidate_windows(candidates, MAX_SNAPSHOT);

    Window pid_match = None;
    Window hint_match = None;

    for (int i = 0; i < count; i++) {
        Window w = candidates[i];
        if (!is_valid_app_window(w)) continue;
        if (w == s->parent_win) continue;

        pid_t wpid = 0;
        get_window_pid(w, &wpid);
        char wclass[256], wtitle[256], cmdline[2048];
        get_window_class(w, wclass, sizeof(wclass));
        get_window_title(w, wtitle, sizeof(wtitle));
        read_proc_cmdline(wpid, cmdline, sizeof(cmdline));

        // 1. Browser sessions MUST match our isolated profile (never adopt user's personal Chrome/Edge/Brave)
        if (strcmp(s->hint, "browser") == 0) {
            if (!is_in_snapshot(s, w) && matches_hint(s, w, wpid, wclass, wtitle, cmdline)) {
                return w;
            }
            if (is_pid_in_tree(wpid, s->root_pid) &&
                (!cmdline[0] || contains_icase(cmdline, "google-workspace-profile"))) {
                return w;
            }
            continue;
        }

        // 2. Direct PID tree match (best match for native WinBox 4, PuTTY, etc.)
        if (s->root_pid > 0 && is_pid_in_tree(wpid, s->root_pid)) {
            if (!is_in_snapshot(s, w)) {
                pid_match = w;
                break;
            }
        }

        // 3. New window matching hint (crucial for Wine apps like WinBox 3 / The Dude where wineserver spawns a detached PID)
        if (!is_in_snapshot(s, w) && matches_hint(s, w, wpid, wclass, wtitle, cmdline)) {
            if (hint_match == None) {
                hint_match = w;
            }
        }
    }

    return pid_match != None ? pid_match : hint_match;
}

static void set_borderless_hints(Window w, bool borderless) {
    if (g_atom_motif_wm_hints == None) return;
    MotifWmHints hints;
    memset(&hints, 0, sizeof(hints));
    hints.flags = 2; // MWM_HINTS_DECORATIONS
    hints.decorations = borderless ? 0 : 1;
    g_x_error = false;
    XChangeProperty(g_dpy, w, g_atom_motif_wm_hints, g_atom_motif_wm_hints, 32,
                    PropModeReplace, (unsigned char *)&hints, 5);
}

static void clear_net_wm_states(Window w) {
    if (g_atom_net_wm_state == None) return;
    XEvent ev;
    memset(&ev, 0, sizeof(ev));
    ev.xclient.type = ClientMessage;
    ev.xclient.window = w;
    ev.xclient.message_type = g_atom_net_wm_state;
    ev.xclient.format = 32;
    ev.xclient.data.l[0] = 0; // _NET_WM_STATE_REMOVE
    ev.xclient.data.l[1] = (long)g_atom_net_wm_state_max_vert;
    ev.xclient.data.l[2] = (long)g_atom_net_wm_state_max_horz;
    ev.xclient.data.l[3] = 1;
    g_x_error = false;
    XSendEvent(g_dpy, g_root, False, SubstructureRedirectMask | SubstructureNotifyMask, &ev);

    ev.xclient.data.l[1] = (long)g_atom_net_wm_state_fullscreen;
    ev.xclient.data.l[2] = 0;
    XSendEvent(g_dpy, g_root, False, SubstructureRedirectMask | SubstructureNotifyMask, &ev);
}

static void send_configure_notify(Window parent, Window child, int x, int y, int w, int h) {
    int root_x = x, root_y = y;
    Window dummy = None;
    g_x_error = false;
    XTranslateCoordinates(g_dpy, parent, g_root, x, y, &root_x, &root_y, &dummy);

    XConfigureEvent ce;
    memset(&ce, 0, sizeof(ce));
    ce.type = ConfigureNotify;
    ce.display = g_dpy;
    ce.event = child;
    ce.window = child;
    ce.x = root_x;
    ce.y = root_y;
    ce.width = w;
    ce.height = h;
    ce.border_width = 0;
    ce.above = None;
    ce.override_redirect = False;
    g_x_error = false;
    XSendEvent(g_dpy, child, False, StructureNotifyMask, (XEvent *)&ce);
}

static void focus_child_window(Window child, Time ts) {
    if (!child) return;
    g_x_error = false;
    XRaiseWindow(g_dpy, child);
    XSetInputFocus(g_dpy, child, RevertToParent, ts ? ts : CurrentTime);

    // Send WM_TAKE_FOCUS for ICCCM-compliant toolkits (Qt/GTK/Chrome/Wine)
    if (g_atom_wm_protocols != None && g_atom_wm_take_focus != None) {
        Atom *protos = NULL;
        int n = 0;
        if (XGetWMProtocols(g_dpy, child, &protos, &n) && protos) {
            bool supports = false;
            for (int i = 0; i < n; i++) {
                if (protos[i] == g_atom_wm_take_focus) {
                    supports = true;
                    break;
                }
            }
            XFree(protos);
            if (supports) {
                XEvent ev;
                memset(&ev, 0, sizeof(ev));
                ev.xclient.type = ClientMessage;
                ev.xclient.window = child;
                ev.xclient.message_type = g_atom_wm_protocols;
                ev.xclient.format = 32;
                ev.xclient.data.l[0] = (long)g_atom_wm_take_focus;
                ev.xclient.data.l[1] = (long)(ts ? ts : CurrentTime);
                XSendEvent(g_dpy, child, False, NoEventMask, &ev);
            }
        }
    }
    XFlush(g_dpy);
}

static void compute_physical_rect(const Session *s, int *out_x, int *out_y, int *out_w, int *out_h) {
    Window root_ret = None;
    int px = 0, py = 0;
    unsigned int pw = 0, ph = 0, border = 0, depth = 0;
    g_x_error = false;
    bool got_geom = XGetGeometry(g_dpy, s->parent_win, &root_ret, &px, &py, &pw, &ph, &border, &depth) != 0 && !g_x_error;

    double sx = 1.0, sy = 1.0;
    if (got_geom && pw > 100 && ph > 100 && s->win_w > 100 && s->win_h > 100) {
        sx = (double)pw / s->win_w;
        sy = (double)ph / s->win_h;
    }

    int rx = (int)llround(s->dip_x * sx);
    int ry = (int)llround(s->dip_y * sy);
    int rw = (int)llround(s->dip_w * sx);
    int rh = (int)llround(s->dip_h * sy);

    if (rw < 40) rw = 40;
    if (rh < 40) rh = 40;
    if (rx < 0) rx = 0;
    if (ry < 0) ry = 0;

    *out_x = rx;
    *out_y = ry;
    *out_w = rw;
    *out_h = rh;
}

static void apply_session_bounds(Session *s, bool force) {
    if (!s->active || !s->adopted || !s->child_win) return;

    XWindowAttributes attr;
    g_x_error = false;
    if (!XGetWindowAttributes(g_dpy, s->child_win, &attr) || g_x_error) {
        return;
    }

    if (!s->visible) {
        if (attr.map_state != IsUnmapped || s->currently_mapped || force) {
            g_x_error = false;
            XUnmapWindow(g_dpy, s->child_win);
            XFlush(g_dpy);
            s->currently_mapped = false;
        }
        return;
    }

    int x = 0, y = 0, w = 400, h = 300;
    compute_physical_rect(s, &x, &y, &w, &h);

    int root_x = 0, root_y = 0;
    Window dummy = None;
    g_x_error = false;
    XTranslateCoordinates(g_dpy, s->parent_win, g_root, x, y, &root_x, &root_y, &dummy);

    bool needs_map = attr.map_state != IsViewable || !s->currently_mapped;
    bool geom_drifted = attr.x != x || attr.y != y || attr.width != w || attr.height != h;
    bool geom_changed = force || geom_drifted || x != s->last_x || y != s->last_y || w != s->last_w || h != s->last_h;
    bool root_moved = root_x != s->last_root_x || root_y != s->last_root_y;

    if (needs_map || geom_changed) {
        g_x_error = false;
        XMoveResizeWindow(g_dpy, s->child_win, x, y, (unsigned int)w, (unsigned int)h);
        if (needs_map) {
            XMapWindow(g_dpy, s->child_win);
            XRaiseWindow(g_dpy, s->child_win);
        }
        send_configure_notify(s->parent_win, s->child_win, x, y, w, h);
        XFlush(g_dpy);
        s->currently_mapped = true;
        s->last_x = x;
        s->last_y = y;
        s->last_w = w;
        s->last_h = h;
        s->last_root_x = root_x;
        s->last_root_y = root_y;
    } else if (root_moved) {
        send_configure_notify(s->parent_win, s->child_win, x, y, w, h);
        XFlush(g_dpy);
        s->last_root_x = root_x;
        s->last_root_y = root_y;
    }
}

static void relax_size_hints(Window w) {
    XSizeHints *sh = XAllocSizeHints();
    if (!sh) return;
    long supplied = 0;
    g_x_error = false;
    if (XGetWMNormalHints(g_dpy, w, sh, &supplied) && !g_x_error) {
        sh->flags &= ~(PMinSize | PMaxSize | PResizeInc | PAspect);
        XSetWMNormalHints(g_dpy, w, sh);
    }
    XFree(sh);
}

static void adopt_window(Session *s, Window child) {
    s->child_win = child;
    s->adopted = true;
    s->adopted_ms = now_ms();
    s->currently_mapped = false;
    s->last_x = s->last_y = s->last_w = s->last_h = -1;
    s->last_root_x = s->last_root_y = -99999;

    int x = 0, y = 0, w = 400, h = 300;
    compute_physical_rect(s, &x, &y, &w, &h);

    clear_net_wm_states(child);
    set_borderless_hints(child, true);
    relax_size_hints(child);

    // Cleanly withdraw from the Window Manager first so WM unmanages its decoration frame
    // and won't race to unmap or reposition the window after reparenting.
    g_x_error = false;
    XWithdrawWindow(g_dpy, child, g_screen);
    XSync(g_dpy, False);

    // Wait briefly (up to 150ms) for the WM to reparent the withdrawn window back to root
    for (int wait_i = 0; wait_i < 15; wait_i++) {
        Window r = None, cur_parent = None, *ch = NULL;
        unsigned int nc = 0;
        g_x_error = false;
        if (XQueryTree(g_dpy, child, &r, &cur_parent, &ch, &nc) && !g_x_error) {
            if (ch) XFree(ch);
            if (cur_parent == g_root) break;
        }
        usleep(10000);
    }

    g_x_error = false;
    XSelectInput(g_dpy, child, StructureNotifyMask | PropertyChangeMask);
    XGrabButton(g_dpy, AnyButton, AnyModifier, child, True, ButtonPressMask,
                GrabModeSync, GrabModeAsync, None, None);

    // Reparent child directly inside Electron's X11 window
    XReparentWindow(g_dpy, child, s->parent_win, x, y);
    XMoveResizeWindow(g_dpy, child, x, y, (unsigned int)w, (unsigned int)h);
    if (s->visible) {
        XMapWindow(g_dpy, child);
        XRaiseWindow(g_dpy, child);
        s->currently_mapped = true;
    } else {
        XUnmapWindow(g_dpy, child);
        s->currently_mapped = false;
    }
    XSync(g_dpy, False);
    send_configure_notify(s->parent_win, child, x, y, w, h);
    XFlush(g_dpy);

    s->last_x = x;
    s->last_y = y;
    s->last_w = w;
    s->last_h = h;

    get_window_title(child, s->last_title, sizeof(s->last_title));
    emit_line("READY|%s|%lu|%s", s->id, (unsigned long)child, s->last_title);

    if (s->visible) {
        focus_child_window(child, CurrentTime);
    }
}

static void close_child_window(Window w) {
    if (!w || !window_exists(w)) return;

    bool sent_delete = false;
    if (g_atom_wm_protocols != None && g_atom_wm_delete_window != None) {
        Atom *protos = NULL;
        int n = 0;
        g_x_error = false;
        if (XGetWMProtocols(g_dpy, w, &protos, &n) && !g_x_error && protos) {
            for (int i = 0; i < n; i++) {
                if (protos[i] == g_atom_wm_delete_window) {
                    XEvent ev;
                    memset(&ev, 0, sizeof(ev));
                    ev.xclient.type = ClientMessage;
                    ev.xclient.window = w;
                    ev.xclient.message_type = g_atom_wm_protocols;
                    ev.xclient.format = 32;
                    ev.xclient.data.l[0] = (long)g_atom_wm_delete_window;
                    ev.xclient.data.l[1] = CurrentTime;
                    XSendEvent(g_dpy, w, False, NoEventMask, &ev);
                    sent_delete = true;
                    break;
                }
            }
            XFree(protos);
        }
    }

    if (!sent_delete) {
        g_x_error = false;
        XDestroyWindow(g_dpy, w);
    }
    XFlush(g_dpy);
}

static void detach_session(Session *s) {
    if (!s->active) return;
    if (s->adopted && s->child_win && window_exists(s->child_win)) {
        int rx = 120, ry = 100;
        Window dummy = None;
        g_x_error = false;
        XTranslateCoordinates(g_dpy, s->parent_win, g_root, s->last_x > 0 ? s->last_x : 120,
                              s->last_y > 0 ? s->last_y : 100, &rx, &ry, &dummy);
        XUngrabButton(g_dpy, AnyButton, AnyModifier, s->child_win);
        XSelectInput(g_dpy, s->child_win, NoEventMask);
        set_borderless_hints(s->child_win, false);
        XReparentWindow(g_dpy, s->child_win, g_root, rx, ry);
        XMapRaised(g_dpy, s->child_win);
        XSync(g_dpy, False);
    }
    char id_copy[128];
    strncpy(id_copy, s->id, sizeof(id_copy) - 1);
    id_copy[sizeof(id_copy) - 1] = '\0';
    memset(s, 0, sizeof(*s));
    emit_line("DETACHED|%s", id_copy);
}

static Session *find_session_by_id(const char *id) {
    for (int i = 0; i < MAX_SESSIONS; i++) {
        if (g_sessions[i].active && strcmp(g_sessions[i].id, id) == 0) {
            return &g_sessions[i];
        }
    }
    return NULL;
}

static Session *find_session_by_child(Window child) {
    for (int i = 0; i < MAX_SESSIONS; i++) {
        if (g_sessions[i].active && g_sessions[i].adopted && g_sessions[i].child_win == child) {
            return &g_sessions[i];
        }
    }
    return NULL;
}

static Session *alloc_session(void) {
    for (int i = 0; i < MAX_SESSIONS; i++) {
        if (!g_sessions[i].active) {
            memset(&g_sessions[i], 0, sizeof(g_sessions[i]));
            g_sessions[i].active = true;
            return &g_sessions[i];
        }
    }
    return NULL;
}

static int split_pipe(char *line, char *parts[], int max_parts) {
    int n = 0;
    char *p = line;
    while (n < max_parts) {
        parts[n++] = p;
        char *bar = strchr(p, '|');
        if (!bar) break;
        *bar = '\0';
        p = bar + 1;
    }
    return n;
}

static void handle_command(char *line) {
    size_t len = strlen(line);
    while (len > 0 && (line[len - 1] == '\r' || line[len - 1] == '\n')) {
        line[--len] = '\0';
    }
    if (len == 0) return;

    char *p[16];
    int n = split_pipe(line, p, 16);
    if (n <= 0) return;

    if (strcmp(p[0], "EMBED") == 0 && n >= 11) {
        Session *s = find_session_by_id(p[1]);
        if (!s) s = alloc_session();
        if (!s) {
            emit_line("FAILED|%s|Too many embedded sessions", p[1]);
            return;
        }
        strncpy(s->id, p[1], sizeof(s->id) - 1);
        s->parent_win = (Window)strtoull(p[2], NULL, 10);
        s->root_pid = (pid_t)strtol(p[3], NULL, 10);
        s->dip_x = strtod(p[4], NULL);
        s->dip_y = strtod(p[5], NULL);
        s->dip_w = strtod(p[6], NULL);
        s->dip_h = strtod(p[7], NULL);
        s->win_w = strtod(p[8], NULL);
        s->win_h = strtod(p[9], NULL);
        s->visible = atoi(p[10]) != 0;
        if (n >= 12 && p[11][0]) {
            strncpy(s->hint, p[11], sizeof(s->hint) - 1);
        } else {
            s->hint[0] = '\0';
        }
        s->adopted = false;
        s->child_win = None;
        s->created_ms = now_ms();
        // Wine apps (The Dude / WinBox 3), AnyDesk and cold Chromium startup can take up to 22s
        s->timeout_ms = (strcmp(s->hint, "thedude") == 0 || strcmp(s->hint, "winbox3") == 0 ||
                         strcmp(s->hint, "anydesk") == 0 || strcmp(s->hint, "browser") == 0 ||
                         strncmp(s->hint, "exe:", 4) == 0)
                            ? 25000ULL
                            : 15000ULL;
        s->snapshot_count = collect_candidate_windows(s->snapshot, MAX_SNAPSHOT);
        return;
    }

    if (strcmp(p[0], "BOUNDS") == 0 && n >= 9) {
        Session *s = find_session_by_id(p[1]);
        if (!s) return;
        s->dip_x = strtod(p[2], NULL);
        s->dip_y = strtod(p[3], NULL);
        s->dip_w = strtod(p[4], NULL);
        s->dip_h = strtod(p[5], NULL);
        s->win_w = strtod(p[6], NULL);
        s->win_h = strtod(p[7], NULL);
        s->visible = atoi(p[8]) != 0;
        if (s->adopted) {
            apply_session_bounds(s, false);
        }
        return;
    }

    if (strcmp(p[0], "SETPARENT") == 0 && n >= 3) {
        Session *s = find_session_by_id(p[1]);
        if (!s) return;
        Window next_parent = (Window)strtoull(p[2], NULL, 10);
        if (next_parent && next_parent != s->parent_win) {
            s->parent_win = next_parent;
            if (s->adopted && s->child_win && window_exists(s->child_win)) {
                int x = 0, y = 0, w = 400, h = 300;
                compute_physical_rect(s, &x, &y, &w, &h);
                g_x_error = false;
                XReparentWindow(g_dpy, s->child_win, s->parent_win, x, y);
                XSync(g_dpy, False);
                apply_session_bounds(s, true);
            }
        }
        return;
    }

    if (strcmp(p[0], "FOCUS") == 0 && n >= 2) {
        Session *s = find_session_by_id(p[1]);
        if (s && s->adopted && s->child_win && s->visible) {
            focus_child_window(s->child_win, CurrentTime);
        }
        return;
    }

    if (strcmp(p[0], "DETACH") == 0 && n >= 2) {
        Session *s = find_session_by_id(p[1]);
        if (s) detach_session(s);
        return;
    }

    if (strcmp(p[0], "CLOSE") == 0 && n >= 2) {
        Session *s = find_session_by_id(p[1]);
        if (s) {
            if (s->adopted && s->child_win) {
                XUngrabButton(g_dpy, AnyButton, AnyModifier, s->child_win);
                close_child_window(s->child_win);
            }
            memset(s, 0, sizeof(*s));
        }
        return;
    }

    if (strcmp(p[0], "AUTOFILL") == 0 && n >= 3) {
        emit_line("AUTOFILL_RES|%s|0|0|0|none|NO_FIELDS", p[1]);
        return;
    }

    if (strcmp(p[0], "CLOSEALL") == 0) {
        for (int i = 0; i < MAX_SESSIONS; i++) {
            if (g_sessions[i].active && g_sessions[i].adopted && g_sessions[i].child_win) {
                XUngrabButton(g_dpy, AnyButton, AnyModifier, g_sessions[i].child_win);
                close_child_window(g_sessions[i].child_win);
            }
            memset(&g_sessions[i], 0, sizeof(g_sessions[i]));
        }
        exit(0);
    }
}

static void process_x11_events(void) {
    while (XPending(g_dpy) > 0) {
        XEvent ev;
        XNextEvent(g_dpy, &ev);

        if (ev.type == ButtonPress) {
            Session *s = find_session_by_child(ev.xbutton.window);
            if (s && s->visible) {
                focus_child_window(s->child_win, ev.xbutton.time);
            }
            XAllowEvents(g_dpy, ReplayPointer, ev.xbutton.time);
            XFlush(g_dpy);
        } else if (ev.type == DestroyNotify) {
            Session *s = find_session_by_child(ev.xdestroywindow.window);
            if (s) {
                char id_copy[128];
                strncpy(id_copy, s->id, sizeof(id_copy) - 1);
                id_copy[sizeof(id_copy) - 1] = '\0';
                memset(s, 0, sizeof(*s));
                emit_line("CLOSED|%s", id_copy);
            }
        } else if (ev.type == PropertyNotify) {
            Session *s = find_session_by_child(ev.xproperty.window);
            if (s && (ev.xproperty.atom == g_atom_net_wm_name || ev.xproperty.atom == XA_WM_NAME)) {
                char title[512];
                get_window_title(s->child_win, title, sizeof(title));
                if (title[0] && strcmp(title, s->last_title) != 0) {
                    snprintf(s->last_title, sizeof(s->last_title), "%s", title);
                    emit_line("TITLE|%s|%s", s->id, s->last_title);
                }
            }
        } else if (ev.type == ReparentNotify) {
            Session *s = find_session_by_child(ev.xreparent.window);
            if (s && ev.xreparent.parent != s->parent_win) {
                // Window manager tried to re-capture the window right after adoption; re-embed it cleanly
                if (now_ms() - s->adopted_ms < 3500ULL && window_exists(s->child_win)) {
                    int x = 0, y = 0, w = 400, h = 300;
                    compute_physical_rect(s, &x, &y, &w, &h);
                    set_borderless_hints(s->child_win, true);
                    XReparentWindow(g_dpy, s->child_win, s->parent_win, x, y);
                    XSync(g_dpy, False);
                    apply_session_bounds(s, true);
                }
            }
        }
    }
}

static void tick_sessions(void) {
    uint64_t now = now_ms();
    for (int i = 0; i < MAX_SESSIONS; i++) {
        Session *s = &g_sessions[i];
        if (!s->active) continue;

        if (!s->adopted) {
            Window found = find_window_for_session(s);
            if (found != None) {
                adopt_window(s, found);
            } else if (now - s->created_ms > s->timeout_ms) {
                char id_copy[128];
                strncpy(id_copy, s->id, sizeof(id_copy) - 1);
                id_copy[sizeof(id_copy) - 1] = '\0';
                memset(s, 0, sizeof(*s));
                emit_line("FAILED|%s|Timed out waiting for application window", id_copy);
            }
            continue;
        }

        // Verify adopted window is still alive
        if (!window_exists(s->child_win)) {
            char id_copy[128];
            strncpy(id_copy, s->id, sizeof(id_copy) - 1);
            id_copy[sizeof(id_copy) - 1] = '\0';
            memset(s, 0, sizeof(*s));
            emit_line("CLOSED|%s", id_copy);
            continue;
        }

        // Keep child parented & aligned with Electron parent window (handles moves, resizes, and WM races)
        if (now - s->adopted_ms < 2500ULL) {
            Window r = None, parent_now = None, *ch = NULL;
            unsigned int nc = 0;
            g_x_error = false;
            if (XQueryTree(g_dpy, s->child_win, &r, &parent_now, &ch, &nc) && !g_x_error) {
                if (ch) XFree(ch);
                if (parent_now != s->parent_win) {
                    int x = 0, y = 0, w = 400, h = 300;
                    compute_physical_rect(s, &x, &y, &w, &h);
                    set_borderless_hints(s->child_win, true);
                    XReparentWindow(g_dpy, s->child_win, s->parent_win, x, y);
                    XSync(g_dpy, False);
                    apply_session_bounds(s, true);
                }
            }
        }

        if (s->visible) {
            apply_session_bounds(s, false);
        }
    }
}

int main(void) {
    signal(SIGPIPE, SIG_IGN);

    g_dpy = XOpenDisplay(NULL);
    if (!g_dpy) {
        fprintf(stderr, "[EmbedHostLinux] Cannot open X11 display (DISPLAY=%s)\n",
                getenv("DISPLAY") ? getenv("DISPLAY") : "(unset)");
        return 1;
    }

    XSetErrorHandler(x11_error_handler);
    g_screen = DefaultScreen(g_dpy);
    g_root = RootWindow(g_dpy, g_screen);

    g_atom_net_client_list = XInternAtom(g_dpy, "_NET_CLIENT_LIST", False);
    g_atom_net_wm_pid = XInternAtom(g_dpy, "_NET_WM_PID", False);
    g_atom_net_wm_name = XInternAtom(g_dpy, "_NET_WM_NAME", False);
    g_atom_utf8_string = XInternAtom(g_dpy, "UTF8_STRING", False);
    g_atom_net_wm_window_type = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE", False);
    g_atom_net_wm_window_type_desktop = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE_DESKTOP", False);
    g_atom_net_wm_window_type_dock = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE_DOCK", False);
    g_atom_net_wm_window_type_tooltip = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE_TOOLTIP", False);
    g_atom_net_wm_window_type_popup = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE_POPUP_MENU", False);
    g_atom_net_wm_window_type_dropdown = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE_DROPDOWN_MENU", False);
    g_atom_net_wm_window_type_notification = XInternAtom(g_dpy, "_NET_WM_WINDOW_TYPE_NOTIFICATION", False);
    g_atom_net_wm_state = XInternAtom(g_dpy, "_NET_WM_STATE", False);
    g_atom_net_wm_state_max_vert = XInternAtom(g_dpy, "_NET_WM_STATE_MAXIMIZED_VERT", False);
    g_atom_net_wm_state_max_horz = XInternAtom(g_dpy, "_NET_WM_STATE_MAXIMIZED_HORZ", False);
    g_atom_net_wm_state_fullscreen = XInternAtom(g_dpy, "_NET_WM_STATE_FULLSCREEN", False);
    g_atom_motif_wm_hints = XInternAtom(g_dpy, "_MOTIF_WM_HINTS", False);
    g_atom_wm_protocols = XInternAtom(g_dpy, "WM_PROTOCOLS", False);
    g_atom_wm_delete_window = XInternAtom(g_dpy, "WM_DELETE_WINDOW", False);
    g_atom_wm_take_focus = XInternAtom(g_dpy, "WM_TAKE_FOCUS", False);

    // Non-blocking stdin
    int flags = fcntl(STDIN_FILENO, F_GETFL, 0);
    if (flags >= 0) fcntl(STDIN_FILENO, F_SETFL, flags | O_NONBLOCK);

    emit_line("HOST_READY");

    char inbuf[LINE_BUF_SIZE];
    size_t inlen = 0;
    int xfd = ConnectionNumber(g_dpy);

    while (true) {
        struct pollfd fds[2];
        fds[0].fd = STDIN_FILENO;
        fds[0].events = POLLIN;
        fds[1].fd = xfd;
        fds[1].events = POLLIN;

        int rc = poll(fds, 2, 30);
        if (rc < 0 && errno != EINTR) break;

        if (fds[0].revents & (POLLIN | POLLHUP | POLLERR)) {
            ssize_t n = read(STDIN_FILENO, inbuf + inlen, sizeof(inbuf) - inlen - 1);
            if (n > 0) {
                inlen += (size_t)n;
                inbuf[inlen] = '\0';
                char *start = inbuf;
                char *nl = NULL;
                while ((nl = strchr(start, '\n')) != NULL) {
                    *nl = '\0';
                    handle_command(start);
                    start = nl + 1;
                }
                size_t rem = (size_t)(inbuf + inlen - start);
                if (rem > 0 && start != inbuf) {
                    memmove(inbuf, start, rem);
                }
                inlen = rem;
                inbuf[inlen] = '\0';
            } else if (n == 0) {
                // Parent Electron closed stdin -> clean shutdown
                break;
            }
        }

        process_x11_events();
        tick_sessions();
    }

    // Cleanly close embedded windows on exit
    for (int i = 0; i < MAX_SESSIONS; i++) {
        if (g_sessions[i].active && g_sessions[i].adopted && g_sessions[i].child_win) {
            XUngrabButton(g_dpy, AnyButton, AnyModifier, g_sessions[i].child_win);
            close_child_window(g_sessions[i].child_win);
        }
    }
    XCloseDisplay(g_dpy);
    return 0;
}
