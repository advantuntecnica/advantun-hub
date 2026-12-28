using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows;
using System.Windows.Automation;

namespace AdvantunEmbedHost
{
    class EmbeddedSession
    {
        public string Id;
        public int RootPid;
        public HashSet<int> TrackedPids = new HashSet<int>();
        public IntPtr ParentHwnd;
        public IntPtr ChildHwnd;
        public IntPtr OrigStyle;
        public IntPtr OrigExStyle;
        public IntPtr OrigOwner;
        // Exact CSS DIP rect + parent window CSS viewport size for 100% DPI-independent physical mapping
        public double DipX, DipY, DipW, DipH;
        public double WinW, WinH;
        public bool Visible;
        public bool CurrentlyShown;
        public int LastScreenX = int.MinValue;
        public int LastScreenY = int.MinValue;
        public int LastScreenW = -1;
        public int LastScreenH = -1;
        public int LastActualW = -1;
        public int LastActualH = -1;
        public int LastRgnW = -1;
        public int LastRgnH = -1;
        public bool IsBrowserWindow = false;
        public bool IsFixedDialog = false;
        public bool IsPuttyTerminal = false;
        public bool IsOutlookSession = false;
        public bool IsWhatsAppSession = false;
        public bool IsAnyDeskSession = false;
        public int FixedDialogW = 0;
        public int FixedDialogH = 0;
        public DateTime? WindowGoneSince = null;
        public string LastTitle = "";
        public bool Detached = false;
    }

    class Program
    {
        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hWnd);
        [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool AdjustWindowRectEx(ref RECT lpRect, uint dwStyle, bool bMenu, uint dwExStyle);
        [DllImport("user32.dll")] static extern bool RedrawWindow(IntPtr hWnd, IntPtr lprcUpdate, IntPtr hrgnUpdate, uint flags);
        [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern IntPtr SetProcessDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
        [DllImport("shcore.dll")] static extern int SetProcessDpiAwareness(int value);
        [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);
        [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int nLeftRect, int nTopRect, int nRightRect, int nBottomRect);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr hObject);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
        static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
        static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
        static extern IntPtr GetWindowLong32(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongW")]
        static extern IntPtr SetWindowLong32(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
        [DllImport("kernel32.dll")]
        static extern bool CloseHandle(IntPtr hObject);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct PROCESSENTRY32W
        {
            public uint dwSize;
            public uint cntUsage;
            public uint th32ProcessID;
            public IntPtr th32DefaultHeapID;
            public uint th32ModuleID;
            public uint cntThreads;
            public uint th32ParentProcessID;
            public int pcPriClassBase;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string szExeFile;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        struct POINT { public int X, Y; }

        [StructLayout(LayoutKind.Sequential)]
        struct INPUT
        {
            public uint type;
            public InputUnion U;
        }

        [StructLayout(LayoutKind.Explicit)]
        struct InputUnion
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        static IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex)
        {
            return IntPtr.Size == 8 ? GetWindowLongPtr64(hWnd, nIndex) : GetWindowLong32(hWnd, nIndex);
        }

        static IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong)
        {
            return IntPtr.Size == 8 ? SetWindowLongPtr64(hWnd, nIndex, dwNewLong) : SetWindowLong32(hWnd, nIndex, dwNewLong);
        }

        static void EnablePerMonitorV2Dpi()
        {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (HANDLE)-4
            try
            {
                if (SetProcessDpiAwarenessContext(new IntPtr(-4)) != IntPtr.Zero) return;
            }
            catch { }
            try
            {
                // PROCESS_PER_MONITOR_DPI_AWARE = 2
                if (SetProcessDpiAwareness(2) == 0) return;
            }
            catch { }
            try { SetProcessDPIAware(); } catch { }
        }

        static uint GetDpiSafe(IntPtr hwnd)
        {
            try
            {
                uint dpi = GetDpiForWindow(hwnd);
                if (dpi >= 72 && dpi <= 480) return dpi;
            }
            catch { }
            return 96;
        }

        const int GWLP_HWNDPARENT = -8;
        const int GWL_STYLE = -16;
        const int GWL_EXSTYLE = -20;

        const long WS_CHILD = 0x40000000L;
        const long WS_CLIPCHILDREN = 0x02000000L;
        const long WS_CLIPSIBLINGS = 0x04000000L;
        const long WS_POPUP = 0x80000000L;
        const long WS_CAPTION = 0x00C00000L;
        const long WS_THICKFRAME = 0x00040000L;
        const long WS_MINIMIZEBOX = 0x00020000L;
        const long WS_MAXIMIZEBOX = 0x00010000L;
        const long WS_SYSMENU = 0x00080000L;
        const long WS_BORDER = 0x00800000L;
        const long WS_DLGFRAME = 0x00400000L;

        const long WS_EX_DLGMODALFRAME = 0x00000001L;
        const long WS_EX_TOOLWINDOW = 0x00000080L;
        const long WS_EX_WINDOWEDGE = 0x00000100L;
        const long WS_EX_CLIENTEDGE = 0x00000200L;
        const long WS_EX_STATICEDGE = 0x00020000L;
        const long WS_EX_APPWINDOW = 0x00040000L;

        const int SW_HIDE = 0;
        const int SW_SHOWNOACTIVATE = 4;
        const int SW_RESTORE = 9;

        const uint GW_OWNER = 4;
        const uint WM_CLOSE = 0x0010;
        const uint WM_SETTEXT = 0x000C;
        const uint EM_SETSEL = 0x00B1;
        const uint EM_REPLACESEL = 0x00C2;
        const long ES_PASSWORD = 0x0020L;
        const long ES_READONLY = 0x0800L;
        const uint SWP_NOSIZE = 0x0001;
        const uint SWP_NOZORDER = 0x0004;
        const uint SWP_NOACTIVATE = 0x0010;
        const uint SWP_FRAMECHANGED = 0x0020;
        const uint SWP_SHOWWINDOW = 0x0040;
        const uint RDW_INVALIDATE = 0x0001;
        const uint RDW_ERASE = 0x0004;
        const uint RDW_ALLCHILDREN = 0x0080;
        const uint RDW_UPDATENOW = 0x0100;
        const uint RDW_FRAME = 0x0400;
        const uint INPUT_KEYBOARD = 1;
        const uint KEYEVENTF_KEYUP = 0x0002;
        const uint KEYEVENTF_UNICODE = 0x0004;
        const ushort VK_BACK = 0x08;
        const ushort VK_RETURN = 0x0D;
        const ushort VK_CONTROL = 0x11;
        const ushort VK_A = 0x41;
        const uint TH32CS_SNAPPROCESS = 0x00000002;
        const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        const int DWMWCP_DEFAULT = 0;
        const int DWMWCP_DONOTROUND = 1;

        static readonly IntPtr HWND_TOP = IntPtr.Zero;

        static readonly object SyncLock = new object();
        static readonly Dictionary<string, EmbeddedSession> Sessions = new Dictionary<string, EmbeddedSession>();
        static volatile bool Running = true;

        static void Emit(string line)
        {
            lock (SyncLock)
            {
                Console.WriteLine(line);
                Console.Out.Flush();
            }
        }

        static string GetTitle(IntPtr hwnd)
        {
            var sb = new StringBuilder(512);
            GetWindowText(hwnd, sb, sb.Capacity);
            return sb.ToString().Replace("\r", " ").Replace("\n", " ").Replace("|", "-");
        }

        static string GetClass(IntPtr hwnd)
        {
            var sb = new StringBuilder(256);
            GetClassName(hwnd, sb, sb.Capacity);
            return sb.ToString();
        }

        static List<KeyValuePair<int, int>> CaptureProcessPairs()
        {
            var all = new List<KeyValuePair<int, int>>(256);
            IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return all;
            try
            {
                var pe = new PROCESSENTRY32W();
                pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
                if (Process32FirstW(snap, ref pe))
                {
                    do
                    {
                        all.Add(new KeyValuePair<int, int>((int)pe.th32ProcessID, (int)pe.th32ParentProcessID));
                    } while (Process32NextW(snap, ref pe));
                }
            }
            finally
            {
                CloseHandle(snap);
            }
            return all;
        }

        static void RefreshChildPidsFromPairs(EmbeddedSession session, List<KeyValuePair<int, int>> all)
        {
            if (all == null || all.Count == 0) return;
            bool added = true;
            while (added)
            {
                added = false;
                foreach (var pair in all)
                {
                    if (session.TrackedPids.Contains(pair.Value) && !session.TrackedPids.Contains(pair.Key))
                    {
                        session.TrackedPids.Add(pair.Key);
                        added = true;
                    }
                }
            }
        }

        static void RefreshChildPids(EmbeddedSession session)
        {
            RefreshChildPidsFromPairs(session, CaptureProcessPairs());
        }

        static bool IsCandidateWindow(IntPtr hwnd, HashSet<int> pids)
        {
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (!pids.Contains((int)pid)) return false;
            if (!IsWindowVisible(hwnd)) return false;

            string cls = GetClass(hwnd);
            if (cls == "IME" || cls == "MSCTFIME UI" || cls == "tooltips_class32" ||
                cls.Contains("Tooltip") || cls.Contains("UAC_InputIndicator") || cls.Contains("UAC Input Indicator") ||
                cls == "CicLoaderWndClass" || cls == "CiceroUIWndFrame" || cls == "ComboLBox")
                return false;

            RECT r;
            if (!GetWindowRect(hwnd, out r)) return false;
            int w = r.Right - r.Left;
            int h = r.Bottom - r.Top;
            if (w < 120 || h < 80) return false;

            IntPtr owner = GetWindow(hwnd, GW_OWNER);
            // Never adopt modal dialogs / alerts / file pickers (#32770) owned by another window
            if (cls == "#32770" && owner != IntPtr.Zero) return false;
            if (owner != IntPtr.Zero && w < 260 && h < 160) return false;

            if (cls == "Chrome_WidgetWin_1")
            {
                if (owner != IntPtr.Zero) return false;
                if (w < 220 || h < 160) return false;
                if (string.IsNullOrWhiteSpace(GetTitle(hwnd))) return false;
            }

            return true;
        }

        static IntPtr FindMainWindowForPids(HashSet<int> pids, IntPtr excludeHwnd, string requiredClass)
        {
            IntPtr best = IntPtr.Zero;
            int bestScore = int.MinValue;

            EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                if (hwnd == excludeHwnd) return true;
                if (IsCandidateWindow(hwnd, pids))
                {
                    string cls = GetClass(hwnd);
                    if (!string.IsNullOrEmpty(requiredClass) && cls != requiredClass) return true;
                    // Leave PuTTY's configuration launcher floating; only embed once the black PuTTY terminal opens!
                    if (cls == "PuTTYConfigBox" && string.IsNullOrEmpty(requiredClass)) return true;
                    // Never adopt standalone error/alert #32770 boxes as the primary PuTTY/WinBox window
                    if (cls == "#32770" && string.IsNullOrEmpty(requiredClass))
                    {
                        string title = GetTitle(hwnd).ToLowerInvariant();
                        if (title.Contains("putty") || title.Contains("error") || title.Contains("alert") || title.Contains("warning"))
                            return true;
                    }

                    RECT r;
                    GetWindowRect(hwnd, out r);
                    int area = (r.Right - r.Left) * (r.Bottom - r.Top);
                    int bonus = 0;
                    if (cls == "PuTTY" || cls == "routeros_main" || cls == "Chrome_WidgetWin_1" || cls == "rctrl_renwnd32" || cls == "Olk Host" || cls == "WinUIDesktopWin32WindowClass") bonus = 5000000;
                    else if (cls == "routeros_connect") bonus = 2000000;
                    else if (cls == "#32770") bonus = -1000000;

                    int score = area + bonus;
                    if (score > bestScore)
                    {
                        bestScore = score;
                        best = hwnd;
                    }
                }
                return true;
            }, IntPtr.Zero);

            return best;
        }

        static IntPtr FindOutlookWindowFallback(IntPtr excludeHwnd)
        {
            IntPtr best = IntPtr.Zero;
            int bestScore = int.MinValue;
            EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                if (hwnd == excludeHwnd) return true;
                if (!IsWindowVisible(hwnd)) return true;
                string cls = GetClass(hwnd);
                string title = GetTitle(hwnd);
                bool isOlkClass = cls == "Olk Host" || cls == "rctrl_renwnd32";
                bool isTitleOutlook = !string.IsNullOrEmpty(title) &&
                    title.IndexOf("Outlook", StringComparison.OrdinalIgnoreCase) >= 0 &&
                    title.IndexOf("Advantun", StringComparison.OrdinalIgnoreCase) < 0;

                if (!isOlkClass && !isTitleOutlook) return true;

                RECT r;
                if (!GetWindowRect(hwnd, out r)) return true;
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                // Skip tiny New Outlook (Win11) splash / helper windows
                int minW = cls == "rctrl_renwnd32" ? 240 : 460;
                int minH = cls == "rctrl_renwnd32" ? 180 : 300;
                if (w < minW || h < minH) return true;

                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                string procName = "";
                try { procName = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }

                bool isOutlookProc = procName == "olk" || procName == "outlook" || procName == "hxoutlook" || procName == "applicationframehost";
                if (!isOlkClass && !isOutlookProc) return true;

                int score = (w * h) + (isOlkClass ? 5000000 : 1000000);
                if (score > bestScore)
                {
                    bestScore = score;
                    best = hwnd;
                }
                return true;
            }, IntPtr.Zero);
            return best;
        }

        static IntPtr FindWhatsAppWindowFallback(IntPtr excludeHwnd)
        {
            IntPtr best = IntPtr.Zero;
            int bestScore = int.MinValue;
            EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                if (hwnd == excludeHwnd) return true;
                if (!IsWindowVisible(hwnd)) return true;

                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                string procName = "";
                try { procName = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }
                bool isWaProc = procName.IndexOf("whatsapp", StringComparison.OrdinalIgnoreCase) >= 0;
                bool isAppFrame = procName == "applicationframehost";
                if (!isWaProc && !isAppFrame) return true;

                string title = GetTitle(hwnd);
                string cls = GetClass(hwnd);
                if (!string.IsNullOrEmpty(title) && title.IndexOf("Advantun", StringComparison.OrdinalIgnoreCase) >= 0) return true;

                bool isWinUiClass = cls == "WinUIDesktopWin32WindowClass" || cls == "Chrome_WidgetWin_1";
                bool hasWaTitle = !string.IsNullOrEmpty(title) && title.IndexOf("WhatsApp", StringComparison.OrdinalIgnoreCase) >= 0;
                // For ApplicationFrameHost we require the WhatsApp title; for WhatsApp.Root / WhatsApp processes, either class or title suffices
                if (isAppFrame && !hasWaTitle) return true;
                if (!isWinUiClass && !hasWaTitle) return true;

                RECT r;
                if (!GetWindowRect(hwnd, out r)) return true;
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                if (w < 300 || h < 240) return true;

                int score = (w * h) + (isWinUiClass ? 5000000 : 1000000) + (hasWaTitle ? 1000000 : 0);
                if (score > bestScore)
                {
                    bestScore = score;
                    best = hwnd;
                }
                return true;
            }, IntPtr.Zero);
            return best;
        }

        static IntPtr FindAnyDeskWindowFallback(IntPtr excludeHwnd)
        {
            IntPtr best = IntPtr.Zero;
            int bestScore = int.MinValue;
            EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                if (hwnd == excludeHwnd) return true;
                if (!IsWindowVisible(hwnd)) return true;

                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                string procName = "";
                try { procName = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }
                if (procName.IndexOf("anydesk", StringComparison.OrdinalIgnoreCase) < 0) return true;

                string title = GetTitle(hwnd);
                string cls = GetClass(hwnd);
                if (!string.IsNullOrEmpty(title) && title.IndexOf("Advantun", StringComparison.OrdinalIgnoreCase) >= 0) return true;

                RECT r;
                if (!GetWindowRect(hwnd, out r)) return true;
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                if (w < 360 || h < 260) return true;

                bool hasAdTitle = !string.IsNullOrEmpty(title) && title.IndexOf("AnyDesk", StringComparison.OrdinalIgnoreCase) >= 0;
                bool hasAdClass = cls.StartsWith("ad_win", StringComparison.OrdinalIgnoreCase) || cls.StartsWith("basic_window", StringComparison.OrdinalIgnoreCase);

                int score = (w * h) + (hasAdTitle ? 5000000 : 0) + (hasAdClass ? 2000000 : 0);
                if (score > bestScore)
                {
                    bestScore = score;
                    best = hwnd;
                }
                return true;
            }, IntPtr.Zero);
            return best;
        }

        static void StripWindowChrome(IntPtr childHwnd, IntPtr parentHwnd, bool isFixedDialog, bool isPuttyTerminal)
        {
            long style = GetWindowLongPtr(childHwnd, GWL_STYLE).ToInt64();
            long desiredStyle;
            if (isFixedDialog)
            {
                // CRITICAL for PuTTYConfigBox (Win32 Dialog with overlapping BS_GROUPBOX controls):
                // NEVER set WS_CLIPCHILDREN — it corrupts/hides controls inside GroupBoxes when painting or switching categories!
                // Keep WS_BORDER (1px frame) so dialog controls align cleanly without a floating titlebar.
                desiredStyle = (style & ~(WS_CHILD | WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_DLGFRAME | WS_CLIPCHILDREN))
                               | (WS_POPUP | WS_BORDER | WS_CLIPSIBLINGS);
            }
            else if (isPuttyTerminal)
            {
                // For PuTTY terminal: avoid WS_CLIPCHILDREN so GDI terminal painting does not flicker or tear
                desiredStyle = (style & ~(WS_CHILD | WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_BORDER | WS_DLGFRAME | WS_CLIPCHILDREN))
                               | (WS_POPUP | WS_CLIPSIBLINGS);
            }
            else
            {
                desiredStyle = (style & ~(WS_CHILD | WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_BORDER | WS_DLGFRAME))
                               | (WS_POPUP | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
            }
            if (desiredStyle != style)
            {
                SetWindowLongPtr(childHwnd, GWL_STYLE, new IntPtr(desiredStyle));
            }

            long exStyle = GetWindowLongPtr(childHwnd, GWL_EXSTYLE).ToInt64();
            long desiredExStyle = (exStyle & ~(WS_EX_APPWINDOW | WS_EX_DLGMODALFRAME | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE | WS_EX_WINDOWEDGE))
                                  | WS_EX_TOOLWINDOW;
            if (desiredExStyle != exStyle)
            {
                SetWindowLongPtr(childHwnd, GWL_EXSTYLE, new IntPtr(desiredExStyle));
            }

            if (GetWindowLongPtr(childHwnd, GWLP_HWNDPARENT) != parentHwnd)
            {
                SetWindowLongPtr(childHwnd, GWLP_HWNDPARENT, parentHwnd);
            }
        }

        static void AttachWindow(EmbeddedSession session, IntPtr childHwnd)
        {
            string cls = GetClass(childHwnd);
            session.ChildHwnd = childHwnd;
            uint winPid;
            GetWindowThreadProcessId(childHwnd, out winPid);
            if (winPid != 0) session.TrackedPids.Add((int)winPid);
            session.WindowGoneSince = null;
            session.IsBrowserWindow = (cls == "Chrome_WidgetWin_1") && !session.IsOutlookSession;
            session.IsFixedDialog = (cls == "PuTTYConfigBox");
            session.IsPuttyTerminal = (cls == "PuTTY");
            session.FixedDialogW = 0;
            session.FixedDialogH = 0;
            session.OrigStyle = GetWindowLongPtr(childHwnd, GWL_STYLE);
            session.OrigExStyle = GetWindowLongPtr(childHwnd, GWL_EXSTYLE);
            session.OrigOwner = GetWindowLongPtr(childHwnd, GWLP_HWNDPARENT);
            session.LastScreenX = int.MinValue;
            session.LastScreenY = int.MinValue;
            session.LastScreenW = -1;
            session.LastScreenH = -1;
            session.LastActualW = -1;
            session.LastActualH = -1;
            session.LastRgnW = -1;
            session.LastRgnH = -1;

            if (session.IsFixedDialog)
            {
                // Measure exact natural client area BEFORE removing WS_CAPTION/WS_DLGFRAME so PuTTY's
                // fixed-coordinate dialog layout keeps 100% identical pixel geometry.
                RECT cr;
                if (GetClientRect(childHwnd, out cr) && (cr.Right - cr.Left) > 100 && (cr.Bottom - cr.Top) > 100)
                {
                    RECT adj = new RECT { Left = 0, Top = 0, Right = cr.Right - cr.Left, Bottom = cr.Bottom - cr.Top };
                    long origEx = session.OrigExStyle.ToInt64();
                    long targetEx = (origEx & ~(WS_EX_APPWINDOW | WS_EX_DLGMODALFRAME | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE | WS_EX_WINDOWEDGE))
                                    | WS_EX_TOOLWINDOW;
                    uint targetStyle = (uint)(WS_POPUP | WS_BORDER | WS_CLIPSIBLINGS);
                    if (AdjustWindowRectEx(ref adj, targetStyle, false, (uint)targetEx))
                    {
                        session.FixedDialogW = adj.Right - adj.Left;
                        session.FixedDialogH = adj.Bottom - adj.Top;
                    }
                    else
                    {
                        session.FixedDialogW = (cr.Right - cr.Left) + 2;
                        session.FixedDialogH = (cr.Bottom - cr.Top) + 2;
                    }
                }
                else
                {
                    RECT wr;
                    if (GetWindowRect(childHwnd, out wr))
                    {
                        session.FixedDialogW = Math.Max(300, wr.Right - wr.Left);
                        session.FixedDialogH = Math.Max(300, wr.Bottom - wr.Top);
                    }
                }
            }

            StripWindowChrome(childHwnd, session.ParentHwnd, session.IsFixedDialog, session.IsPuttyTerminal);

            try
            {
                int pref = DWMWCP_DONOTROUND;
                DwmSetWindowAttribute(childHwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
            }
            catch { }

            ApplyBounds(session, true, true);

            string title = GetTitle(childHwnd);
            session.LastTitle = title;
            Emit(string.Format("READY|{0}|{1}|{2}", session.Id, childHwnd.ToInt64(), title));
        }

        // Maps CSS DIP pane coordinates onto the EXACT physical pixel rectangle of ParentHwnd's client area.
        // Works identically across 100%, 125%, 150%, 175%, 200% Windows scaling, multi-monitor mixed DPI,
        // and maximized frameless Electron windows (no -8px offset, no scale drift!).
        static bool ComputePhysicalTargetRect(EmbeddedSession s, out int screenX, out int screenY, out int physW, out int physH)
        {
            screenX = 0; screenY = 0; physW = 0; physH = 0;
            if (s.DipW <= 10 || s.DipH <= 10) return false;

            RECT clientR;
            if (!GetClientRect(s.ParentHwnd, out clientR)) return false;
            int clientPhysW = clientR.Right - clientR.Left;
            int clientPhysH = clientR.Bottom - clientR.Top;
            if (clientPhysW <= 20 || clientPhysH <= 20) return false;

            POINT origin = new POINT { X = 0, Y = 0 };
            if (!ClientToScreen(s.ParentHwnd, ref origin)) return false;

            double scaleX, scaleY;
            if (s.WinW > 100 && s.WinH > 100)
            {
                scaleX = (double)clientPhysW / s.WinW;
                scaleY = (double)clientPhysH / s.WinH;
            }
            else
            {
                double dpiScale = GetDpiSafe(s.ParentHwnd) / 96.0;
                scaleX = dpiScale;
                scaleY = dpiScale;
            }

            int relX = Math.Max(0, (int)Math.Round(s.DipX * scaleX));
            int relY = Math.Max(0, (int)Math.Round(s.DipY * scaleY));
            int targetW = (int)Math.Round(s.DipW * scaleX);
            int targetH = (int)Math.Round(s.DipH * scaleY);

            // Strictly clamp inside ParentHwnd's client area so an embedded .exe can NEVER spill outside Advantun Hub
            if (relX + targetW > clientPhysW) targetW = Math.Max(10, clientPhysW - relX);
            if (relY + targetH > clientPhysH) targetH = Math.Max(10, clientPhysH - relY);

            screenX = origin.X + relX;
            screenY = origin.Y + relY;
            physW = targetW;
            physH = targetH;
            return physW > 10 && physH > 10;
        }

        // Hard-clips the embedded .exe/browser strictly to its pane rectangle using DPI-compensated
        // SetWindowRgn so even DPI-unaware apps (WinBox v3, PuTTY) or apps with large min-width (WinBox v4)
        // can NEVER overlap Advantun Hub's Sidebar, TopBar, Split Divider, or StatusBar!
        static void ApplyPaneClipRegion(EmbeddedSession s, int physW, int physH, bool force)
        {
            uint parentDpi = GetDpiSafe(s.ParentHwnd);
            uint childDpi = GetDpiSafe(s.ChildHwnd);
            int rgnW = Math.Max(10, (int)Math.Round(physW * ((double)childDpi / (double)parentDpi)));
            int rgnH = Math.Max(10, (int)Math.Round(physH * ((double)childDpi / (double)parentDpi)));

            if (!force && rgnW == s.LastRgnW && rgnH == s.LastRgnH) return;

            IntPtr rgn = CreateRectRgn(0, 0, rgnW, rgnH);
            if (rgn != IntPtr.Zero)
            {
                // For PuTTY terminal, pass bRedraw=false to prevent full-screen GDI erase/flicker
                int res = SetWindowRgn(s.ChildHwnd, rgn, !s.IsPuttyTerminal);
                if (res == 0)
                {
                    DeleteObject(rgn);
                }
                else
                {
                    s.LastRgnW = rgnW;
                    s.LastRgnH = rgnH;
                }
            }
        }

        static void ApplyBounds(EmbeddedSession s, bool force, bool bringToTop)
        {
            if (s.ChildHwnd == IntPtr.Zero || !IsWindow(s.ChildHwnd)) return;

            bool parentAlive = IsWindow(s.ParentHwnd);
            bool parentVisible = parentAlive && IsWindowVisible(s.ParentHwnd) && !IsIconic(s.ParentHwnd);
            int screenX = 0, screenY = 0, physW = 0, physH = 0;
            bool hasValidRect = parentVisible && s.Visible && ComputePhysicalTargetRect(s, out screenX, out screenY, out physW, out physH);

            if (hasValidRect)
            {
                if (IsIconic(s.ChildHwnd) || IsZoomed(s.ChildHwnd))
                {
                    ShowWindow(s.ChildHwnd, SW_RESTORE);
                    force = true;
                }

                // Fixed-size Win32 dialog mode (e.g., PuTTYConfigBox):
                // Never stretch controls to fill the entire pane! Keep exact natural dialog dimensions
                // centered cleanly inside the pane, only clipping if the pane is smaller than the dialog.
                if (s.IsFixedDialog)
                {
                    int dlgW = s.FixedDialogW > 100 ? s.FixedDialogW : 460;
                    int dlgH = s.FixedDialogH > 100 ? s.FixedDialogH : 440;

                    RECT curRectDlg;
                    bool haveCurDlg = GetWindowRect(s.ChildHwnd, out curRectDlg);
                    if (!force && haveCurDlg)
                    {
                        int cw = curRectDlg.Right - curRectDlg.Left;
                        int ch = curRectDlg.Bottom - curRectDlg.Top;
                        if (cw > 200 && ch > 200 && cw < 1400 && ch < 1200)
                        {
                            dlgW = cw;
                            dlgH = ch;
                        }
                    }

                    int targetX = screenX + Math.Max(0, (physW - dlgW) / 2);
                    int targetY = screenY + Math.Max(0, (physH - dlgH) / 2);

                    bool posDriftedDlg = haveCurDlg && (Math.Abs(curRectDlg.Left - targetX) > 2 || Math.Abs(curRectDlg.Top - targetY) > 2);
                    bool needUpdateDlg = force || !s.CurrentlyShown || posDriftedDlg ||
                        targetX != s.LastScreenX || targetY != s.LastScreenY ||
                        physW != s.LastScreenW || physH != s.LastScreenH;

                    if (needUpdateDlg)
                    {
                        bool becomingShown = !s.CurrentlyShown;
                        s.LastScreenX = targetX;
                        s.LastScreenY = targetY;
                        s.LastScreenW = physW;
                        s.LastScreenH = physH;
                        s.CurrentlyShown = true;

                        uint flags = SWP_NOACTIVATE | SWP_SHOWWINDOW | (bringToTop ? 0 : SWP_NOZORDER);
                        if (force)
                        {
                            flags |= SWP_FRAMECHANGED;
                            SetWindowPos(s.ChildHwnd, HWND_TOP, targetX, targetY, dlgW, dlgH, flags);
                            ShowWindow(s.ChildHwnd, SW_SHOWNOACTIVATE);
                        }
                        else
                        {
                            flags |= SWP_NOSIZE;
                            SetWindowPos(s.ChildHwnd, HWND_TOP, targetX, targetY, 0, 0, flags);
                        }

                        if (dlgW > physW || dlgH > physH)
                        {
                            ApplyPaneClipRegion(s, Math.Min(dlgW, physW), Math.Min(dlgH, physH), force);
                        }
                        else if (s.LastRgnW != 0 || s.LastRgnH != 0)
                        {
                            SetWindowRgn(s.ChildHwnd, IntPtr.Zero, true);
                            s.LastRgnW = 0;
                            s.LastRgnH = 0;
                        }

                        if (force || becomingShown)
                        {
                            RedrawWindow(s.ChildHwnd, IntPtr.Zero, IntPtr.Zero,
                                RDW_INVALIDATE | RDW_ERASE | RDW_FRAME | RDW_ALLCHILDREN | RDW_UPDATENOW);
                        }
                    }
                    return;
                }

                bool drifted = false;
                RECT curRect;
                bool haveCurRect = GetWindowRect(s.ChildHwnd, out curRect);
                if (haveCurRect)
                {
                    int curW = curRect.Right - curRect.Left;
                    int curH = curRect.Bottom - curRect.Top;
                    int posTol = s.IsPuttyTerminal ? 4 : 2;
                    bool posDrifted = Math.Abs(curRect.Left - screenX) > posTol || Math.Abs(curRect.Top - screenY) > posTol;
                    // PuTTY snaps its own window size to character-cell multiples, so NEVER treat its slightly smaller
                    // snapped size as sizeDrifted (otherwise FastPositionLoop resizes it 35x/sec causing severe flicker!)
                    bool sizeDrifted = s.IsPuttyTerminal
                        ? (curW > physW + 4 || curH > physH + 4)
                        : ((Math.Abs(curW - physW) > 4 && curW != s.LastActualW) ||
                           (Math.Abs(curH - physH) > 4 && curH != s.LastActualH));
                    drifted = posDrifted || sizeDrifted;
                }

                bool movedOrResized = force || !s.CurrentlyShown || drifted ||
                    screenX != s.LastScreenX || screenY != s.LastScreenY ||
                    physW != s.LastScreenW || physH != s.LastScreenH;

                if (movedOrResized)
                {
                    // Windows 11 New Outlook (Olk Host), MSIX WinUI apps & AnyDesk may re-apply WS_CAPTION after boot
                    if (s.IsOutlookSession || s.IsWhatsAppSession || s.IsAnyDeskSession)
                    {
                        long curSt = GetWindowLongPtr(s.ChildHwnd, GWL_STYLE).ToInt64();
                        if ((curSt & WS_CAPTION) != 0 || GetWindowLongPtr(s.ChildHwnd, GWLP_HWNDPARENT) != s.ParentHwnd)
                        {
                            StripWindowChrome(s.ChildHwnd, s.ParentHwnd, false, false);
                            force = true;
                        }
                    }

                    s.LastScreenX = screenX;
                    s.LastScreenY = screenY;
                    s.LastScreenW = physW;
                    s.LastScreenH = physH;
                    s.CurrentlyShown = true;

                    // Keep SWP_NOZORDER on routine reposition ticks so owned windows never steal z-order over other apps;
                    // GWLP_HWNDPARENT guarantees DWM keeps them cleanly above ParentHwnd.
                    uint flags = SWP_NOACTIVATE | SWP_SHOWWINDOW | (force ? SWP_FRAMECHANGED : 0) | (bringToTop ? 0 : SWP_NOZORDER);
                    SetWindowPos(s.ChildHwnd, HWND_TOP, screenX, screenY, physW, physH, flags);
                    if (force)
                    {
                        ShowWindow(s.ChildHwnd, SW_SHOWNOACTIVATE);
                    }

                    RECT afterRect;
                    bool haveAfter = GetWindowRect(s.ChildHwnd, out afterRect);
                    if (haveAfter)
                    {
                        s.LastActualW = afterRect.Right - afterRect.Left;
                        s.LastActualH = afterRect.Bottom - afterRect.Top;
                    }

                    // For PuTTY terminal, Win11 New Outlook (Olk Host), WhatsApp MSIX and AnyDesk: only apply SetWindowRgn
                    // if the window actually exceeds the pane bounds (prevents DWM/WebView2/DeskRT GPU composition issues).
                    if (s.IsPuttyTerminal || s.IsOutlookSession || s.IsWhatsAppSession || s.IsAnyDeskSession)
                    {
                        if (haveAfter && (s.LastActualW > physW + 4 || s.LastActualH > physH + 4))
                        {
                            ApplyPaneClipRegion(s, physW, physH, force);
                        }
                        else if (s.LastRgnW > 0 || s.LastRgnH > 0)
                        {
                            SetWindowRgn(s.ChildHwnd, IntPtr.Zero, !s.IsPuttyTerminal);
                            s.LastRgnW = 0;
                            s.LastRgnH = 0;
                        }
                    }
                    else
                    {
                        ApplyPaneClipRegion(s, physW, physH, force);
                    }
                }
            }
            else
            {
                if (force || s.CurrentlyShown || IsWindowVisible(s.ChildHwnd))
                {
                    s.CurrentlyShown = false;
                    ShowWindow(s.ChildHwnd, SW_HIDE);
                }
            }
        }

        static void DetachSession(EmbeddedSession s)
        {
            s.Detached = true;
            if (s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
            {
                try { SetWindowRgn(s.ChildHwnd, IntPtr.Zero, true); } catch { }
                try
                {
                    int pref = DWMWCP_DEFAULT;
                    DwmSetWindowAttribute(s.ChildHwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
                }
                catch { }

                SetWindowLongPtr(s.ChildHwnd, GWLP_HWNDPARENT, s.OrigOwner);
                if (s.OrigStyle != IntPtr.Zero)
                    SetWindowLongPtr(s.ChildHwnd, GWL_STYLE, s.OrigStyle);
                if (s.OrigExStyle != IntPtr.Zero)
                    SetWindowLongPtr(s.ChildHwnd, GWL_EXSTYLE, s.OrigExStyle);

                int x = s.LastScreenX > -10000 ? s.LastScreenX + 24 : 140;
                int y = s.LastScreenY > -10000 ? s.LastScreenY + 24 : 100;
                if (s.IsFixedDialog)
                {
                    // Restore natural non-client chrome without stretching the fixed dialog
                    RECT cr;
                    int w = Math.Max(460, s.FixedDialogW + 14);
                    int h = Math.Max(440, s.FixedDialogH + 38);
                    if (GetClientRect(s.ChildHwnd, out cr) && (cr.Right - cr.Left) > 100 && (cr.Bottom - cr.Top) > 100)
                    {
                        RECT adj = new RECT { Left = 0, Top = 0, Right = cr.Right - cr.Left, Bottom = cr.Bottom - cr.Top };
                        if (AdjustWindowRectEx(ref adj, (uint)s.OrigStyle.ToInt64(), false, (uint)s.OrigExStyle.ToInt64()))
                        {
                            w = adj.Right - adj.Left;
                            h = adj.Bottom - adj.Top;
                        }
                    }
                    SetWindowPos(s.ChildHwnd, HWND_TOP, x, y, w, h, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
                }
                else
                {
                    int w = Math.Max(780, s.LastScreenW > 0 ? s.LastScreenW : 960);
                    int h = Math.Max(540, s.LastScreenH > 0 ? s.LastScreenH : 680);
                    SetWindowPos(s.ChildHwnd, HWND_TOP, x, y, w, h, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
                }
                ShowWindow(s.ChildHwnd, SW_RESTORE);
                SetForegroundWindow(s.ChildHwnd);
            }
        }

        static bool IsSinglePidAlive(int pid)
        {
            try
            {
                var p = Process.GetProcessById(pid);
                return !p.HasExited;
            }
            catch
            {
                return false;
            }
        }

        static bool AnyPidAlive(HashSet<int> pids)
        {
            foreach (int pid in pids)
            {
                if (IsSinglePidAlive(pid)) return true;
            }
            return false;
        }

        static void TerminateProcessTreeGracefully(EmbeddedSession s)
        {
            // Give Edge/Chrome/apps up to 1.8s to flush profile/cookies cleanly, then force-kill ALL remaining child PIDs
            for (int i = 0; i < 12; i++)
            {
                Thread.Sleep(150);
                RefreshChildPids(s);
                if (!AnyPidAlive(s.TrackedPids)) return;
            }
            RefreshChildPids(s);
            foreach (int pid in new List<int>(s.TrackedPids))
            {
                try
                {
                    var proc = Process.GetProcessById(pid);
                    if (!proc.HasExited) proc.Kill();
                }
                catch { }
            }
        }

        static void FastPositionLoop()
        {
            DateTime lastHealthCheck = DateTime.UtcNow;
            DateTime lastPidRefresh = DateTime.UtcNow;
            while (Running)
            {
                List<EmbeddedSession> snapshot;
                lock (SyncLock)
                {
                    if (Sessions.Count == 0)
                    {
                        snapshot = null;
                    }
                    else
                    {
                        snapshot = new List<EmbeddedSession>(Sessions.Values);
                    }
                }

                if (snapshot == null)
                {
                    Thread.Sleep(120);
                    continue;
                }

                bool anyVisible = false;
                foreach (var item in snapshot)
                {
                    if (!item.Detached && (item.Visible || item.CurrentlyShown))
                    {
                        anyVisible = true;
                        break;
                    }
                }

                Thread.Sleep(anyVisible ? 28 : 75);

                DateTime now = DateTime.UtcNow;
                bool doHealthCheck = (now - lastHealthCheck).TotalMilliseconds >= 380;
                if (doHealthCheck) lastHealthCheck = now;

                List<KeyValuePair<int, int>> sharedProcessPairs = null;
                bool doPidRefresh = doHealthCheck && (now - lastPidRefresh).TotalMilliseconds >= 950;
                if (doPidRefresh)
                {
                    lastPidRefresh = now;
                    sharedProcessPairs = CaptureProcessPairs();
                }

                foreach (var s in snapshot)
                {
                    if (s.Detached) continue;

                    if (s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
                    {
                        if (doHealthCheck && s.CurrentlyShown)
                        {
                            // If a Qt/WinBox/Edge/PuTTY window re-asserted WS_CAPTION or WS_THICKFRAME, re-strip cleanly
                            long st = GetWindowLongPtr(s.ChildHwnd, GWL_STYLE).ToInt64();
                            if ((st & (WS_CAPTION | WS_THICKFRAME)) != 0 || ((s.IsFixedDialog || s.IsPuttyTerminal) && (st & WS_CLIPCHILDREN) != 0))
                            {
                                StripWindowChrome(s.ChildHwnd, s.ParentHwnd, s.IsFixedDialog, s.IsPuttyTerminal);
                                ApplyBounds(s, true, false);
                                continue;
                            }
                        }
                        ApplyBounds(s, false, false);
                    }
                    else if (!s.IsBrowserWindow && s.ChildHwnd != IntPtr.Zero)
                    {
                        // Instantaneous (~28ms) adoption when PuTTYConfigBox closes and PuTTY terminal opens!
                        IntPtr fastNext = FindMainWindowForPids(s.TrackedPids, IntPtr.Zero, null);
                        if (fastNext != IntPtr.Zero)
                        {
                            AttachWindow(s, fastNext);
                            if (s.Visible)
                            {
                                BringWindowToTop(fastNext);
                                SetForegroundWindow(fastNext);
                            }
                            continue;
                        }
                    }

                    if (!doHealthCheck) continue;

                    if (sharedProcessPairs != null)
                    {
                        RefreshChildPidsFromPairs(s, sharedProcessPairs);
                    }

                    // Strict zero-background rule for Edge/Brave/Chrome: if user closed the browser window,
                    // wait briefly to confirm no replacement window, then terminate any lingering background PIDs!
                    if (s.IsBrowserWindow && s.ChildHwnd != IntPtr.Zero && !IsWindow(s.ChildHwnd))
                    {
                        if (s.WindowGoneSince == null)
                        {
                            s.WindowGoneSince = DateTime.UtcNow;
                            continue;
                        }
                        if ((DateTime.UtcNow - s.WindowGoneSince.Value).TotalMilliseconds < 450)
                        {
                            continue;
                        }

                        IntPtr replacement = FindMainWindowForPids(s.TrackedPids, IntPtr.Zero, null);
                        if (replacement != IntPtr.Zero)
                        {
                            AttachWindow(s, replacement);
                            continue;
                        }

                        lock (SyncLock) { Sessions.Remove(s.Id); }
                        Emit(string.Format("CLOSED|{0}", s.Id));
                        EmbeddedSession closing = s;
                        ThreadPool.QueueUserWorkItem(delegate { TerminateProcessTreeGracefully(closing); });
                        continue;
                    }

                    if ((s.ChildHwnd == IntPtr.Zero || !IsWindow(s.ChildHwnd)) && !AnyPidAlive(s.TrackedPids))
                    {
                        lock (SyncLock) { Sessions.Remove(s.Id); }
                        Emit(string.Format("CLOSED|{0}", s.Id));
                        continue;
                    }

                    // Non-browser desktop apps (PuTTY Config -> Terminal, WinBox Login -> Main session, Outlook Splash -> Main): adopt replacement window
                    if (!s.IsBrowserWindow && (s.ChildHwnd == IntPtr.Zero || !IsWindow(s.ChildHwnd)))
                    {
                        IntPtr nextHwnd = FindMainWindowForPids(s.TrackedPids, IntPtr.Zero, null);
                        if (nextHwnd == IntPtr.Zero && s.IsOutlookSession)
                        {
                            nextHwnd = FindOutlookWindowFallback(IntPtr.Zero);
                        }
                        else if (nextHwnd == IntPtr.Zero && s.IsWhatsAppSession)
                        {
                            nextHwnd = FindWhatsAppWindowFallback(IntPtr.Zero);
                        }
                        else if (nextHwnd == IntPtr.Zero && s.IsAnyDeskSession)
                        {
                            nextHwnd = FindAnyDeskWindowFallback(IntPtr.Zero);
                        }
                        if (nextHwnd != IntPtr.Zero)
                        {
                            AttachWindow(s, nextHwnd);
                            if (s.Visible)
                            {
                                BringWindowToTop(nextHwnd);
                                SetForegroundWindow(nextHwnd);
                            }
                        }
                        continue;
                    }

                    if (!s.IsBrowserWindow && s.ChildHwnd != IntPtr.Zero)
                    {
                        string currentClass = GetClass(s.ChildHwnd);
                        // ONLY switch to the actual main session window ("PuTTY" or "routeros_main"),
                        // NEVER hijack modal sub-dialogs (#32770 Browse, Font, Colour, About, Error, Security Alert)!
                        string targetNextClass = currentClass == "PuTTYConfigBox"
                            ? "PuTTY"
                            : (currentClass == "routeros_connect" ? "routeros_main" : null);

                        if (targetNextClass != null)
                        {
                            IntPtr newer = FindMainWindowForPids(s.TrackedPids, s.ChildHwnd, targetNextClass);
                            if (newer != IntPtr.Zero)
                            {
                                ShowWindow(s.ChildHwnd, SW_HIDE);
                                AttachWindow(s, newer);
                                if (s.Visible)
                                {
                                    BringWindowToTop(newer);
                                    SetForegroundWindow(newer);
                                }
                                continue;
                            }
                        }
                    }

                    if (s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
                    {
                        string title = GetTitle(s.ChildHwnd);
                        if (!string.IsNullOrEmpty(title) && title != s.LastTitle)
                        {
                            s.LastTitle = title;
                            Emit(string.Format("TITLE|{0}|{1}", s.Id, title));
                        }
                    }
                }
            }
        }

        static void HandleEmbed(string[] parts)
        {
            // EMBED|id|parentHwnd|pid|dipX|dipY|dipW|dipH|winW|winH|visible[|adoptProcHint]
            if (parts.Length < 11) return;
            int pid = int.Parse(parts[3]);
            string adoptHint = parts.Length >= 12 ? (parts[11] ?? "").Trim().ToLowerInvariant() : "";
            var session = new EmbeddedSession
            {
                Id = parts[1],
                ParentHwnd = new IntPtr(long.Parse(parts[2])),
                RootPid = pid,
                DipX = double.Parse(parts[4], System.Globalization.CultureInfo.InvariantCulture),
                DipY = double.Parse(parts[5], System.Globalization.CultureInfo.InvariantCulture),
                DipW = double.Parse(parts[6], System.Globalization.CultureInfo.InvariantCulture),
                DipH = double.Parse(parts[7], System.Globalization.CultureInfo.InvariantCulture),
                WinW = double.Parse(parts[8], System.Globalization.CultureInfo.InvariantCulture),
                WinH = double.Parse(parts[9], System.Globalization.CultureInfo.InvariantCulture),
                Visible = parts[10] == "1",
            };
            if (pid > 0) session.TrackedPids.Add(pid);

            lock (SyncLock)
            {
                Sessions[session.Id] = session;
            }

            ThreadPool.QueueUserWorkItem(delegate
            {
                IntPtr found = IntPtr.Zero;
                bool isOutlook = adoptHint == "outlook" || adoptHint == "olk";
                bool isWhatsApp = adoptHint == "whatsapp";
                bool isAnyDesk = adoptHint == "anydesk";
                bool isPutty = adoptHint == "putty";
                bool isBrowser = adoptHint == "browser";
                session.IsOutlookSession = isOutlook;
                session.IsWhatsAppSession = isWhatsApp;
                session.IsAnyDeskSession = isAnyDesk;
                int maxLoops = isPutty ? 12000 : ((isOutlook || isWhatsApp || isAnyDesk) ? 500 : 280);
                for (int i = 0; i < maxLoops; i++)
                {
                    if (session.Detached) return;
                    RefreshChildPids(session);
                    if (isOutlook)
                    {
                        try
                        {
                            foreach (var p in Process.GetProcessesByName("olk")) session.TrackedPids.Add(p.Id);
                            foreach (var p in Process.GetProcessesByName("OUTLOOK")) session.TrackedPids.Add(p.Id);
                            foreach (var p in Process.GetProcessesByName("hxoutlook")) session.TrackedPids.Add(p.Id);
                        }
                        catch { }
                    }
                    else if (isWhatsApp)
                    {
                        try
                        {
                            foreach (var p in Process.GetProcessesByName("WhatsApp")) session.TrackedPids.Add(p.Id);
                            foreach (var p in Process.GetProcessesByName("WhatsApp.Root")) session.TrackedPids.Add(p.Id);
                        }
                        catch { }
                    }
                    else if (isAnyDesk)
                    {
                        try
                        {
                            foreach (var p in Process.GetProcessesByName("AnyDesk")) session.TrackedPids.Add(p.Id);
                        }
                        catch { }
                    }
                    if (!AnyPidAlive(session.TrackedPids))
                    {
                        if ((isOutlook || isWhatsApp || isAnyDesk || isBrowser) && i < 250)
                        {
                            // WindowsApps olk.exe, WhatsApp Store MSIX, AnyDesk launcher stub or browser stub exits while the real process starts/hands off
                            Thread.Sleep(75);
                            if (isOutlook)
                            {
                                found = FindOutlookWindowFallback(IntPtr.Zero);
                                if (found != IntPtr.Zero) break;
                            }
                            else if (isWhatsApp)
                            {
                                found = FindWhatsAppWindowFallback(IntPtr.Zero);
                                if (found != IntPtr.Zero) break;
                            }
                            else if (isAnyDesk)
                            {
                                found = FindAnyDeskWindowFallback(IntPtr.Zero);
                                if (found != IntPtr.Zero) break;
                            }
                            continue;
                        }
                        lock (SyncLock) { Sessions.Remove(session.Id); }
                        Emit(string.Format("CLOSED|{0}", session.Id));
                        return;
                    }

                    found = FindMainWindowForPids(session.TrackedPids, IntPtr.Zero, null);
                    if (found != IntPtr.Zero && isOutlook)
                    {
                        // Skip tiny New Outlook (Win11) splash window if FindMainWindowForPids picked it
                        RECT fr;
                        string fcls = GetClass(found);
                        if (fcls != "rctrl_renwnd32" && GetWindowRect(found, out fr))
                        {
                            if ((fr.Right - fr.Left) < 460 || (fr.Bottom - fr.Top) < 300)
                            {
                                found = IntPtr.Zero;
                            }
                        }
                    }
                    if (found == IntPtr.Zero && isOutlook && i >= 6)
                    {
                        found = FindOutlookWindowFallback(IntPtr.Zero);
                    }
                    else if (found == IntPtr.Zero && isWhatsApp && i >= 6)
                    {
                        found = FindWhatsAppWindowFallback(IntPtr.Zero);
                    }
                    else if (found == IntPtr.Zero && isAnyDesk && i >= 6)
                    {
                        found = FindAnyDeskWindowFallback(IntPtr.Zero);
                    }
                    if (found != IntPtr.Zero) break;
                    Thread.Sleep(50);
                }

                if (found != IntPtr.Zero && !session.Detached)
                {
                    string cls = GetClass(found);
                    Thread.Sleep(cls == "Chrome_WidgetWin_1" ? 160 : 90);
                    AttachWindow(session, found);
                    if (session.Visible)
                    {
                        BringWindowToTop(found);
                        SetForegroundWindow(found);
                    }
                }
                else if (!session.Detached)
                {
                    lock (SyncLock) { Sessions.Remove(session.Id); }
                    Emit(string.Format("FAILED|{0}|No se detectó ventana principal", session.Id));
                }
            });
        }

        // =========================================================================
        // NATIVE PROGRAM AUTOFILL (Win32 Edit / UI Automation / PuTTY Terminal)
        // =========================================================================
        static readonly Regex RxPassHint = new Regex(@"(pass|pwd|clave|contrase|secret|pin|token|codigo|código)", RegexOptions.IgnoreCase);
        static readonly Regex RxUserHint = new Regex(@"(user|usr|uname|login|logon|email|e-mail|mail|correo|usuario|account|cuenta|ident|dni|cuit|admin|operador)", RegexOptions.IgnoreCase);
        static readonly Regex RxAvoidUserHint = new Regex(@"(connect\s*to|host\s*name|hostname|server|ip\s*addr|address|direcci|url|omnibox|search|buscar|filter|filtrar|port|puerto|chat|mensaje|message|saved\s*session)", RegexOptions.IgnoreCase);
        static readonly Regex RxBrowserOmnibox = new Regex(@"(address and search bar|barra de direcciones|search or enter web address|omnibox|search tabs|buscar pesta)", RegexOptions.IgnoreCase);

        static string DecodeBase64Safe(string b64)
        {
            if (string.IsNullOrEmpty(b64)) return "";
            try
            {
                return Encoding.UTF8.GetString(Convert.FromBase64String(b64));
            }
            catch
            {
                return "";
            }
        }

        static void SendVirtualKey(ushort vk, bool ctrl)
        {
            var list = new List<INPUT>();
            if (ctrl)
            {
                list.Add(new INPUT { type = INPUT_KEYBOARD, U = new InputUnion { ki = new KEYBDINPUT { wVk = VK_CONTROL } } });
            }
            list.Add(new INPUT { type = INPUT_KEYBOARD, U = new InputUnion { ki = new KEYBDINPUT { wVk = vk } } });
            list.Add(new INPUT { type = INPUT_KEYBOARD, U = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = KEYEVENTF_KEYUP } } });
            if (ctrl)
            {
                list.Add(new INPUT { type = INPUT_KEYBOARD, U = new InputUnion { ki = new KEYBDINPUT { wVk = VK_CONTROL, dwFlags = KEYEVENTF_KEYUP } } });
            }
            SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        }

        static void SendUnicodeString(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            var inputs = new List<INPUT>(text.Length * 2);
            for (int i = 0; i < text.Length; i++)
            {
                char ch = text[i];
                if (ch == '\r' || ch == '\n') continue;
                inputs.Add(new INPUT
                {
                    type = INPUT_KEYBOARD,
                    U = new InputUnion
                    {
                        ki = new KEYBDINPUT
                        {
                            wVk = 0,
                            wScan = (ushort)ch,
                            dwFlags = KEYEVENTF_UNICODE,
                        }
                    }
                });
                inputs.Add(new INPUT
                {
                    type = INPUT_KEYBOARD,
                    U = new InputUnion
                    {
                        ki = new KEYBDINPUT
                        {
                            wVk = 0,
                            wScan = (ushort)ch,
                            dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP,
                        }
                    }
                });
            }
            if (inputs.Count > 0)
            {
                SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
            }
        }

        class Win32EditInfo
        {
            public IntPtr Hwnd;
            public RECT Rect;
            public bool IsPassword;
            public string LabelText;
            public int PassScore;
            public int UserScore;
        }

        class Win32LabelInfo
        {
            public RECT Rect;
            public string Text;
        }

        static bool TryAutofillWin32Controls(IntPtr rootHwnd, string username, string password, out bool filledUser, out bool filledPass)
        {
            filledUser = false;
            filledPass = false;
            bool hasUser = !string.IsNullOrEmpty(username);
            bool hasPass = !string.IsNullOrEmpty(password);

            var edits = new List<Win32EditInfo>();
            var labels = new List<Win32LabelInfo>();

            EnumChildWindows(rootHwnd, delegate(IntPtr h, IntPtr lParam)
            {
                if (!IsWindowVisible(h) || !IsWindowEnabled(h)) return true;
                string cls = GetClass(h);
                RECT r;
                if (!GetWindowRect(h, out r)) return true;
                int w = r.Right - r.Left;
                int hgt = r.Bottom - r.Top;
                if (w < 20 || hgt < 10) return true;

                if (cls == "Edit" || cls.StartsWith("RichEdit") || cls == "RICHEDIT50W" || cls == "ThunderRT6TextBox")
                {
                    long st = GetWindowLongPtr(h, GWL_STYLE).ToInt64();
                    if ((st & ES_READONLY) != 0) return true;
                    edits.Add(new Win32EditInfo
                    {
                        Hwnd = h,
                        Rect = r,
                        IsPassword = (st & ES_PASSWORD) != 0,
                        LabelText = ""
                    });
                }
                else if (cls == "Static" || cls == "Button")
                {
                    string txt = GetTitle(h).Trim();
                    if (!string.IsNullOrEmpty(txt) && txt.Length <= 60)
                    {
                        labels.Add(new Win32LabelInfo { Rect = r, Text = txt });
                    }
                }
                return true;
            }, IntPtr.Zero);

            if (edits.Count == 0) return false;

            // Match nearest Static label immediately to the left or slightly above each Edit control
            foreach (var ed in edits)
            {
                int edMidY = (ed.Rect.Top + ed.Rect.Bottom) / 2;
                int bestDist = int.MaxValue;
                string bestLabel = "";
                foreach (var lb in labels)
                {
                    int lbMidY = (lb.Rect.Top + lb.Rect.Bottom) / 2;
                    // Left-side label on same horizontal row
                    if (lb.Rect.Right <= ed.Rect.Left + 12 && Math.Abs(lbMidY - edMidY) <= 22)
                    {
                        int dist = Math.Max(0, ed.Rect.Left - lb.Rect.Right) + Math.Abs(lbMidY - edMidY) * 2;
                        if (dist < 220 && dist < bestDist)
                        {
                            bestDist = dist;
                            bestLabel = lb.Text;
                        }
                    }
                    // Above label aligned horizontally
                    else if (lb.Rect.Bottom <= ed.Rect.Top + 6 && (ed.Rect.Top - lb.Rect.Bottom) <= 28 &&
                             Math.Abs(lb.Rect.Left - ed.Rect.Left) <= 45)
                    {
                        int dist = (ed.Rect.Top - lb.Rect.Bottom) + Math.Abs(lb.Rect.Left - ed.Rect.Left) + 40;
                        if (dist < 180 && dist < bestDist)
                        {
                            bestDist = dist;
                            bestLabel = lb.Text;
                        }
                    }
                }
                ed.LabelText = bestLabel;
                int pScore = ed.IsPassword ? 120 : 0;
                if (!string.IsNullOrEmpty(bestLabel) && RxPassHint.IsMatch(bestLabel)) pScore += 80;
                int uScore = 0;
                if (!string.IsNullOrEmpty(bestLabel) && RxUserHint.IsMatch(bestLabel)) uScore += 90;
                if (!string.IsNullOrEmpty(bestLabel) && RxAvoidUserHint.IsMatch(bestLabel)) uScore -= 120;
                if (ed.IsPassword) uScore -= 150;
                ed.PassScore = pScore;
                ed.UserScore = uScore;
            }

            // Sort top-to-bottom, left-to-right for natural tab order
            edits.Sort(delegate(Win32EditInfo a, Win32EditInfo b)
            {
                int dy = a.Rect.Top - b.Rect.Top;
                if (Math.Abs(dy) > 12) return dy;
                return a.Rect.Left - b.Rect.Left;
            });

            Win32EditInfo passTarget = null;
            int bestP = 59;
            foreach (var ed in edits)
            {
                if (ed.PassScore > bestP)
                {
                    bestP = ed.PassScore;
                    passTarget = ed;
                }
            }

            Win32EditInfo userTarget = null;
            int bestU = 39;
            foreach (var ed in edits)
            {
                if (ed == passTarget) continue;
                if (ed.UserScore > bestU)
                {
                    bestU = ed.UserScore;
                    userTarget = ed;
                }
            }

            if (userTarget == null && passTarget != null)
            {
                int pIdx = edits.IndexOf(passTarget);
                for (int i = pIdx - 1; i >= 0; i--)
                {
                    if (!edits[i].IsPassword && edits[i].UserScore >= 0)
                    {
                        userTarget = edits[i];
                        break;
                    }
                }
            }

            if (hasUser && userTarget != null)
            {
                SendMessage(userTarget.Hwnd, WM_SETTEXT, IntPtr.Zero, username);
                SendMessage(userTarget.Hwnd, EM_SETSEL, new IntPtr(username.Length), new IntPtr(username.Length));
                filledUser = true;
            }
            if (hasPass && passTarget != null)
            {
                SendMessage(passTarget.Hwnd, WM_SETTEXT, IntPtr.Zero, password);
                SendMessage(passTarget.Hwnd, EM_SETSEL, new IntPtr(password.Length), new IntPtr(password.Length));
                filledPass = true;
            }

            return filledUser || filledPass;
        }

        class UiaEditCandidate
        {
            public AutomationElement Element;
            public Rect Bounds;
            public bool IsPassword;
            public string Hint;
            public int PassScore;
            public int UserScore;
        }

        static bool FillUiaElement(AutomationElement el, string value, bool preferKeystrokes)
        {
            if (el == null) return false;
            try
            {
                if (!preferKeystrokes)
                {
                    object patObj;
                    if (el.TryGetCurrentPattern(ValuePattern.Pattern, out patObj))
                    {
                        var vp = (ValuePattern)patObj;
                        if (!vp.Current.IsReadOnly)
                        {
                            try { el.SetFocus(); } catch { }
                            vp.SetValue(value);
                            return true;
                        }
                    }
                }
            }
            catch { }

            try
            {
                el.SetFocus();
                Thread.Sleep(55);
                SendVirtualKey(VK_A, true);
                Thread.Sleep(25);
                SendVirtualKey(VK_BACK, false);
                Thread.Sleep(25);
                SendUnicodeString(value);
                Thread.Sleep(45);
                return true;
            }
            catch
            {
                try
                {
                    object patObj2;
                    if (el.TryGetCurrentPattern(ValuePattern.Pattern, out patObj2))
                    {
                        var vp2 = (ValuePattern)patObj2;
                        if (!vp2.Current.IsReadOnly)
                        {
                            vp2.SetValue(value);
                            return true;
                        }
                    }
                }
                catch { }
            }
            return false;
        }

        static bool TryAutofillUia(IntPtr rootHwnd, HashSet<int> trackedPids, bool isBrowser, string username, string password, out bool filledUser, out bool filledPass)
        {
            filledUser = false;
            filledPass = false;
            bool hasUser = !string.IsNullOrEmpty(username);
            bool hasPass = !string.IsNullOrEmpty(password);

            try
            {
                AutomationElement root = AutomationElement.FromHandle(rootHwnd);
                if (root == null) return false;

                var cond = new AndCondition(
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
                    new PropertyCondition(AutomationElement.IsEnabledProperty, true)
                );

                AutomationElementCollection found = root.FindAll(TreeScope.Descendants, cond);
                var candidates = new List<UiaEditCandidate>();

                if (found != null)
                {
                    for (int i = 0; i < found.Count; i++)
                    {
                        try
                        {
                            AutomationElement el = found[i];
                            if (el.Current.IsOffscreen) continue;
                            Rect br = el.Current.BoundingRectangle;
                            if (br.IsEmpty || br.Width < 16 || br.Height < 10) continue;

                            string name = el.Current.Name ?? "";
                            string autoId = el.Current.AutomationId ?? "";
                            string help = el.Current.HelpText ?? "";
                            string labeledBy = "";
                            try
                            {
                                AutomationElement lb = el.Current.LabeledBy;
                                if (lb != null) labeledBy = lb.Current.Name ?? "";
                            }
                            catch { }

                            string hint = (name + " " + autoId + " " + help + " " + labeledBy).Trim();
                            if (isBrowser && RxBrowserOmnibox.IsMatch(hint)) continue;

                            bool isPass = false;
                            try { isPass = el.Current.IsPassword; } catch { }

                            int pScore = isPass ? 120 : 0;
                            if (RxPassHint.IsMatch(hint)) pScore += 80;

                            int uScore = 0;
                            if (RxUserHint.IsMatch(hint)) uScore += 90;
                            if (RxAvoidUserHint.IsMatch(hint)) uScore -= 120;
                            if (isPass) uScore -= 150;

                            candidates.Add(new UiaEditCandidate
                            {
                                Element = el,
                                Bounds = br,
                                IsPassword = isPass,
                                Hint = hint,
                                PassScore = pScore,
                                UserScore = uScore
                            });
                        }
                        catch { }
                    }
                }

                // Sort top-to-bottom, left-to-right
                candidates.Sort(delegate(UiaEditCandidate a, UiaEditCandidate b)
                {
                    double dy = a.Bounds.Top - b.Bounds.Top;
                    if (Math.Abs(dy) > 12) return dy < 0 ? -1 : 1;
                    return a.Bounds.Left < b.Bounds.Left ? -1 : (a.Bounds.Left > b.Bounds.Left ? 1 : 0);
                });

                UiaEditCandidate passCand = null;
                int bestP = 59;
                foreach (var c in candidates)
                {
                    if (c.PassScore > bestP)
                    {
                        bestP = c.PassScore;
                        passCand = c;
                    }
                }

                UiaEditCandidate userCand = null;
                int bestU = 39;
                foreach (var c in candidates)
                {
                    if (c == passCand) continue;
                    if (c.UserScore > bestU)
                    {
                        bestU = c.UserScore;
                        userCand = c;
                    }
                }

                if (userCand == null && passCand != null)
                {
                    int pIdx = candidates.IndexOf(passCand);
                    for (int i = pIdx - 1; i >= 0; i--)
                    {
                        if (!candidates[i].IsPassword && candidates[i].UserScore >= 0)
                        {
                            userCand = candidates[i];
                            break;
                        }
                    }
                }

                // Single-field focused fallback (when user specifically clicked an Edit field for user-only or pass-only)
                if ((hasUser && !hasPass && userCand == null) || (!hasUser && hasPass && passCand == null))
                {
                    try
                    {
                        AutomationElement focused = AutomationElement.FocusedElement;
                        if (focused != null &&
                            focused.Current.ControlType == ControlType.Edit &&
                            focused.Current.IsEnabled &&
                            trackedPids.Contains(focused.Current.ProcessId))
                        {
                            string fHint = ((focused.Current.Name ?? "") + " " + (focused.Current.AutomationId ?? "")).Trim();
                            if (!isBrowser || !RxBrowserOmnibox.IsMatch(fHint))
                            {
                                var fc = new UiaEditCandidate { Element = focused, Hint = fHint };
                                if (hasUser && !hasPass) userCand = fc;
                                else if (!hasUser && hasPass) passCand = fc;
                            }
                        }
                    }
                    catch { }
                }

                // Prefer real keystrokes for browsers & Qt6 apps so JS/Qt state updates reliably
                bool preferKeys = isBrowser;
                if (hasUser && userCand != null)
                {
                    filledUser = FillUiaElement(userCand.Element, username, preferKeys);
                }
                if (hasPass && passCand != null)
                {
                    filledPass = FillUiaElement(passCand.Element, password, preferKeys);
                }

                return filledUser || filledPass;
            }
            catch
            {
                return false;
            }
        }

        static void HandleAutofill(string[] parts)
        {
            // AUTOFILL|reqId|sessionId|base64User|base64Pass
            if (parts.Length < 5) return;
            string reqId = parts[1];
            string sessionId = parts[2];
            string username = DecodeBase64Safe(parts[3]);
            string password = DecodeBase64Safe(parts[4]);

            EmbeddedSession s;
            lock (SyncLock) { Sessions.TryGetValue(sessionId, out s); }
            if (s == null || s.ChildHwnd == IntPtr.Zero || !IsWindow(s.ChildHwnd))
            {
                Emit(string.Format("AUTOFILL_RES|{0}|0|0|0|none|SESSION_NOT_FOUND", reqId));
                return;
            }

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    IntPtr targetHwnd = s.ChildHwnd;
                    IntPtr activePopup = GetLastActivePopup(targetHwnd);
                    if (activePopup != IntPtr.Zero && activePopup != targetHwnd && IsWindowVisible(activePopup))
                    {
                        targetHwnd = activePopup;
                    }

                    BringWindowToTop(targetHwnd);
                    SetForegroundWindow(targetHwnd);
                    Thread.Sleep(80);

                    string cls = GetClass(targetHwnd);
                    bool hasUser = !string.IsNullOrEmpty(username);
                    bool hasPass = !string.IsNullOrEmpty(password);

                    // 1. Live PuTTY SSH / Telnet terminal
                    if (cls == "PuTTY")
                    {
                        if (hasUser && hasPass)
                        {
                            SendUnicodeString(username);
                            Thread.Sleep(35);
                            SendVirtualKey(VK_RETURN, false);
                            Thread.Sleep(650);
                            SendUnicodeString(password);
                            Thread.Sleep(35);
                            SendVirtualKey(VK_RETURN, false);
                            Emit(string.Format("AUTOFILL_RES|{0}|1|1|1|terminal|OK", reqId));
                            return;
                        }
                        if (hasUser)
                        {
                            SendUnicodeString(username);
                            Thread.Sleep(35);
                            SendVirtualKey(VK_RETURN, false);
                            Emit(string.Format("AUTOFILL_RES|{0}|1|1|0|terminal|OK", reqId));
                            return;
                        }
                        if (hasPass)
                        {
                            SendUnicodeString(password);
                            Thread.Sleep(35);
                            SendVirtualKey(VK_RETURN, false);
                            Emit(string.Format("AUTOFILL_RES|{0}|1|0|1|terminal|OK", reqId));
                            return;
                        }
                    }

                    bool filledUser = false;
                    bool filledPass = false;

                    // 2. Classic Win32 native controls (WinBox Legacy v3, Win32 login dialogs)
                    if (!s.IsBrowserWindow && cls != "PuTTYConfigBox")
                    {
                        if (TryAutofillWin32Controls(targetHwnd, username, password, out filledUser, out filledPass))
                        {
                            Emit(string.Format("AUTOFILL_RES|{0}|1|{1}|{2}|win32|OK", reqId, filledUser ? 1 : 0, filledPass ? 1 : 0));
                            return;
                        }
                    }

                    // 3. Windows UI Automation (Edge/Brave/Chrome Google Workspace, WinBox v4 Qt6, WPF, WinForms)
                    if (cls != "PuTTYConfigBox")
                    {
                        if (TryAutofillUia(targetHwnd, s.TrackedPids, s.IsBrowserWindow, username, password, out filledUser, out filledPass))
                        {
                            Emit(string.Format("AUTOFILL_RES|{0}|1|{1}|{2}|uia|OK", reqId, filledUser ? 1 : 0, filledPass ? 1 : 0));
                            return;
                        }
                    }

                    Emit(string.Format("AUTOFILL_RES|{0}|0|0|0|none|NO_FIELDS", reqId));
                }
                catch (Exception ex)
                {
                    Emit(string.Format("AUTOFILL_RES|{0}|0|0|0|error|{1}", reqId, ex.Message.Replace("\r", " ").Replace("\n", " ").Replace("|", "-")));
                }
            });
        }

        static void CloseSessionPids(EmbeddedSession s)
        {
            s.Detached = true;
            if (s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
            {
                PostMessage(s.ChildHwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            }
            ThreadPool.QueueUserWorkItem(delegate
            {
                TerminateProcessTreeGracefully(s);
            });
        }

        static void Main(string[] args)
        {
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = Encoding.UTF8;
            EnablePerMonitorV2Dpi();

            var trackThread = new Thread(FastPositionLoop);
            trackThread.IsBackground = true;
            trackThread.Start();

            Emit("HOST_READY");

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                var parts = line.Split('|');
                var cmd = parts[0];

                try
                {
                    if (cmd == "EMBED")
                    {
                        HandleEmbed(parts);
                    }
                    else if (cmd == "BOUNDS" && parts.Length >= 9)
                    {
                        // BOUNDS|id|dipX|dipY|dipW|dipH|winW|winH|visible
                        EmbeddedSession s;
                        lock (SyncLock) { Sessions.TryGetValue(parts[1], out s); }
                        if (s != null && !s.Detached)
                        {
                            s.DipX = double.Parse(parts[2], System.Globalization.CultureInfo.InvariantCulture);
                            s.DipY = double.Parse(parts[3], System.Globalization.CultureInfo.InvariantCulture);
                            s.DipW = double.Parse(parts[4], System.Globalization.CultureInfo.InvariantCulture);
                            s.DipH = double.Parse(parts[5], System.Globalization.CultureInfo.InvariantCulture);
                            s.WinW = double.Parse(parts[6], System.Globalization.CultureInfo.InvariantCulture);
                            s.WinH = double.Parse(parts[7], System.Globalization.CultureInfo.InvariantCulture);
                            s.Visible = parts[8] == "1";
                            ApplyBounds(s, false, false);
                        }
                    }
                    else if (cmd == "SETPARENT" && parts.Length >= 3)
                    {
                        // SETPARENT|id|newParentHwnd
                        EmbeddedSession s;
                        lock (SyncLock) { Sessions.TryGetValue(parts[1], out s); }
                        if (s != null && !s.Detached)
                        {
                            IntPtr nextParent = new IntPtr(long.Parse(parts[2]));
                            if (nextParent != IntPtr.Zero && nextParent != s.ParentHwnd)
                            {
                                s.ParentHwnd = nextParent;
                                s.LastScreenX = int.MinValue;
                                s.LastScreenY = int.MinValue;
                                s.LastScreenW = -1;
                                s.LastScreenH = -1;
                                s.LastRgnW = -1;
                                s.LastRgnH = -1;
                                if (s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
                                {
                                    StripWindowChrome(s.ChildHwnd, nextParent, s.IsFixedDialog, s.IsPuttyTerminal);
                                    ApplyBounds(s, true, s.Visible);
                                }
                            }
                        }
                    }
                    else if (cmd == "FOCUS" && parts.Length >= 2)
                    {
                        EmbeddedSession s;
                        lock (SyncLock) { Sessions.TryGetValue(parts[1], out s); }
                        if (s != null && s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
                        {
                            IntPtr popup = GetLastActivePopup(s.ChildHwnd);
                            if (popup != IntPtr.Zero && popup != s.ChildHwnd && IsWindowVisible(popup))
                            {
                                BringWindowToTop(popup);
                                SetForegroundWindow(popup);
                            }
                            else
                            {
                                ApplyBounds(s, true, true);
                                BringWindowToTop(s.ChildHwnd);
                                SetForegroundWindow(s.ChildHwnd);
                            }
                        }
                    }
                    else if (cmd == "AUTOFILL" && parts.Length >= 5)
                    {
                        HandleAutofill(parts);
                    }
                    else if (cmd == "DETACH" && parts.Length >= 2)
                    {
                        EmbeddedSession s;
                        lock (SyncLock)
                        {
                            if (Sessions.TryGetValue(parts[1], out s))
                                Sessions.Remove(parts[1]);
                        }
                        if (s != null)
                        {
                            DetachSession(s);
                            Emit(string.Format("DETACHED|{0}", s.Id));
                        }
                    }
                    else if (cmd == "CLOSE" && parts.Length >= 2)
                    {
                        EmbeddedSession s;
                        lock (SyncLock)
                        {
                            if (Sessions.TryGetValue(parts[1], out s))
                                Sessions.Remove(parts[1]);
                        }
                        if (s != null)
                        {
                            CloseSessionPids(s);
                            Emit(string.Format("CLOSED|{0}", s.Id));
                        }
                    }
                    else if (cmd == "CLOSEALL")
                    {
                        List<EmbeddedSession> all;
                        lock (SyncLock)
                        {
                            all = new List<EmbeddedSession>(Sessions.Values);
                            Sessions.Clear();
                        }
                        foreach (var s in all)
                        {
                            s.Detached = true;
                            if (s.ChildHwnd != IntPtr.Zero && IsWindow(s.ChildHwnd))
                            {
                                PostMessage(s.ChildHwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                            }
                        }
                        // Allow up to 1.8s for graceful exit, then force-kill ALL remaining background PIDs
                        for (int i = 0; i < 12; i++)
                        {
                            bool anyStillAlive = false;
                            foreach (var s in all)
                            {
                                RefreshChildPids(s);
                                if (AnyPidAlive(s.TrackedPids)) { anyStillAlive = true; break; }
                            }
                            if (!anyStillAlive) break;
                            Thread.Sleep(150);
                        }
                        foreach (var s in all)
                        {
                            RefreshChildPids(s);
                            foreach (int pid in new List<int>(s.TrackedPids))
                            {
                                try
                                {
                                    var proc = Process.GetProcessById(pid);
                                    if (!proc.HasExited) proc.Kill();
                                }
                                catch { }
                            }
                        }
                        Running = false;
                        break;
                    }
                }
                catch (Exception ex)
                {
                    Emit(string.Format("ERROR|{0}", ex.Message.Replace("\r", " ").Replace("\n", " ")));
                }
            }

            Running = false;
        }
    }
}
