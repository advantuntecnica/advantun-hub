using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace AdvantunNetProbe
{
    class Program
    {
        private static readonly object StdoutLock = new object();
        private static readonly ConcurrentDictionary<string, CancellationTokenSource> Jobs =
            new ConcurrentDictionary<string, CancellationTokenSource>();

        // =====================================================================
        // Win32 iphlpapi.dll P/Invoke (No Admin Required)
        // =====================================================================
        [StructLayout(LayoutKind.Sequential)]
        private struct IP_OPTION_INFORMATION
        {
            public byte Ttl;
            public byte Tos;
            public byte Flags;
            public byte OptionsSize;
            public IntPtr OptionsData;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ICMP_ECHO_REPLY
        {
            public uint Address;
            public uint Status;
            public uint RoundTripTime;
            public ushort DataSize;
            public ushort Reserved;
            public IntPtr Data;
            public IP_OPTION_INFORMATION Options;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        private struct SOCKADDR_IN6
        {
            public ushort sin6_family;
            public ushort sin6_port;
            public uint sin6_flowinfo;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)]
            public byte[] sin6_addr;
            public uint sin6_scope_id;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        private struct IPV6_ADDRESS_EX
        {
            public ushort sin6_port;
            public uint sin6_flowinfo;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)]
            public byte[] sin6_addr;
            public uint sin6_scope_id;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        private struct ICMPV6_ECHO_REPLY
        {
            public IPV6_ADDRESS_EX Address;
            public uint Status;
            public uint RoundTripTime;
        }

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern IntPtr IcmpCreateFile();

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern IntPtr Icmp6CreateFile();

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern bool IcmpCloseHandle(IntPtr icmpHandle);

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern uint IcmpSendEcho2Ex(
            IntPtr icmpHandle,
            IntPtr ev,
            IntPtr apcRoutine,
            IntPtr apcContext,
            uint sourceAddress,
            uint destinationAddress,
            byte[] requestData,
            ushort requestSize,
            ref IP_OPTION_INFORMATION requestOptions,
            IntPtr replyBuffer,
            uint replySize,
            uint timeout
        );

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern uint Icmp6SendEcho2(
            IntPtr icmpHandle,
            IntPtr ev,
            IntPtr apcRoutine,
            IntPtr apcContext,
            ref SOCKADDR_IN6 sourceAddress,
            ref SOCKADDR_IN6 destinationAddress,
            byte[] requestData,
            ushort requestSize,
            ref IP_OPTION_INFORMATION requestOptions,
            IntPtr replyBuffer,
            uint replySize,
            uint timeout
        );

        [DllImport("iphlpapi.dll", ExactSpelling = true)]
        private static extern int SendARP(uint destIp, uint srcIp, byte[] macAddr, ref uint phyAddrLen);

        private const byte IP_FLAG_DF = 0x02;
        private const ushort AF_INET6 = 23;
        private const uint IP_SUCCESS = 0;
        private const uint IP_REQ_TIMED_OUT = 11010;
        private const uint IP_TTL_EXPIRED_TRANSIT = 11013;

        private struct ProbeReply
        {
            public bool Ok;
            public uint StatusCode;
            public string StatusText;
            public string ReplyIp;
            public double RttMs;
            public int Ttl;
            public int Bytes;
        }

        static void Main(string[] args)
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            Console.InputEncoding = new UTF8Encoding(false);

            // Allow high concurrency for IP Scan & Port Scan
            ThreadPool.SetMinThreads(160, 160);

            Emit("PROBE_READY");

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;

                string[] parts = line.Split('|');
                string cmd = parts[0].ToUpperInvariant();

                if (cmd == "QUIT" || cmd == "EXIT")
                {
                    CancelAllJobs();
                    break;
                }
                else if (cmd == "STOP" && parts.Length >= 2)
                {
                    CancelJob(parts[1]);
                }
                else if (cmd == "PING" && parts.Length >= 12)
                {
                    StartJob(parts[1], ct => RunPing(parts, ct));
                }
                else if (cmd == "TRACERT" && parts.Length >= 10)
                {
                    StartJob(parts[1], ct => RunTracert(parts, ct));
                }
                else if (cmd == "IPSCAN" && parts.Length >= 15)
                {
                    StartJob(parts[1], ct => RunIpScan(parts, ct));
                }
                else if (cmd == "PORTSCAN" && parts.Length >= 7)
                {
                    StartJob(parts[1], ct => RunPortScan(parts, ct));
                }
            }

            CancelAllJobs();
        }

        private static void Emit(string line)
        {
            lock (StdoutLock)
            {
                Console.WriteLine(line);
                Console.Out.Flush();
            }
        }

        private static string San(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("|", "/").Replace("\r", " ").Replace("\n", " ").Trim();
        }

        private static void StartJob(string jobId, Action<CancellationToken> runner)
        {
            CancelJob(jobId);
            var cts = new CancellationTokenSource();
            Jobs[jobId] = cts;

            Task.Run(() =>
            {
                try
                {
                    runner(cts.Token);
                }
                catch (OperationCanceledException)
                {
                    // Normal cancellation
                }
                catch (Exception ex)
                {
                    Emit("JOB_ERROR|" + jobId + "|" + San(ex.Message));
                }
                finally
                {
                    CancellationTokenSource removed;
                    if (Jobs.TryRemove(jobId, out removed) && removed != null)
                    {
                        try { removed.Dispose(); } catch { }
                    }
                }
            });
        }

        private static void CancelJob(string jobId)
        {
            CancellationTokenSource cts;
            if (Jobs.TryRemove(jobId, out cts) && cts != null)
            {
                try { cts.Cancel(); } catch { }
                try { cts.Dispose(); } catch { }
            }
        }

        private static void CancelAllJobs()
        {
            foreach (var key in Jobs.Keys.ToArray())
            {
                CancelJob(key);
            }
        }

        // =====================================================================
        // Helpers: IP Resolution, Conversion, Status Text, ARP, Reverse DNS
        // =====================================================================
        private static uint IPv4ToUint(IPAddress ip)
        {
            byte[] b = ip.GetAddressBytes();
            return BitConverter.ToUInt32(b, 0);
        }

        private static string UintToIPv4(uint addr)
        {
            if (addr == 0) return "";
            return new IPAddress(BitConverter.GetBytes(addr)).ToString();
        }

        private static uint IPv4ToHostOrder(IPAddress ip)
        {
            byte[] b = ip.GetAddressBytes();
            return ((uint)b[0] << 24) | ((uint)b[1] << 16) | ((uint)b[2] << 8) | b[3];
        }

        private static IPAddress HostOrderToIPv4(uint val)
        {
            return new IPAddress(new byte[]
            {
                (byte)((val >> 24) & 0xFF),
                (byte)((val >> 16) & 0xFF),
                (byte)((val >> 8) & 0xFF),
                (byte)(val & 0xFF)
            });
        }

        private static IPAddress ResolveTarget(string target, string ipVer, out string error)
        {
            error = null;
            target = (target ?? "").Trim();
            if (string.IsNullOrEmpty(target))
            {
                error = "Destino vacío.";
                return null;
            }

            IPAddress parsed;
            if (IPAddress.TryParse(target, out parsed))
            {
                if (ipVer == "4" && parsed.AddressFamily != AddressFamily.InterNetwork)
                {
                    error = "Se solicitó IPv4 pero la dirección ingresada es IPv6.";
                    return null;
                }
                if (ipVer == "6" && parsed.AddressFamily != AddressFamily.InterNetworkV6)
                {
                    error = "Se solicitó IPv6 pero la dirección ingresada es IPv4.";
                    return null;
                }
                return parsed;
            }

            try
            {
                IPAddress[] addrs = Dns.GetHostAddresses(target);
                if (addrs == null || addrs.Length == 0)
                {
                    error = "No se pudo resolver el nombre de host: " + target;
                    return null;
                }

                if (ipVer == "4")
                {
                    var v4 = addrs.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork);
                    if (v4 != null) return v4;
                    error = "El host no posee dirección IPv4.";
                    return null;
                }
                if (ipVer == "6")
                {
                    var v6 = addrs.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetworkV6);
                    if (v6 != null) return v6;
                    error = "El host no posee dirección IPv6.";
                    return null;
                }

                // Auto: prefer IPv4 for ISP compatibility
                return addrs.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork) ?? addrs[0];
            }
            catch (Exception ex)
            {
                error = "No se pudo resolver '" + target + "': " + ex.Message;
                return null;
            }
        }

        private static string StatusCodeToText(uint code)
        {
            switch (code)
            {
                case 0: return "OK";
                case 11001: return "Buffer insuficiente";
                case 11002: return "Red de destino inaccesible";
                case 11003: return "Host de destino inaccesible";
                case 11004: return "Protocolo inaccesible";
                case 11005: return "Puerto inaccesible";
                case 11006: return "Sin recursos";
                case 11007: return "Opción IP inválida";
                case 11008: return "Error de hardware";
                case 11009: return "Paquete demasiado grande (DF / MTU)";
                case 11010: return "Tiempo de espera agotado";
                case 11011: return "Solicitud inválida";
                case 11012: return "Ruta inválida";
                case 11013: return "TTL expirado en tránsito";
                case 11014: return "TTL expirado en reensamblado";
                case 11015: return "Problema de parámetro";
                case 11016: return "Source Quench";
                case 11018: return "Destino inválido";
                case 11050: return "Error general de red";
                default: return "Error ICMP (" + code + ")";
            }
        }

        private static string ResolvePtrWithTimeout(string ipStr, int timeoutMs)
        {
            if (string.IsNullOrEmpty(ipStr)) return "";
            try
            {
                var task = Task.Run(() =>
                {
                    try
                    {
                        var entry = Dns.GetHostEntry(ipStr);
                        if (entry != null && !string.IsNullOrEmpty(entry.HostName) &&
                            !string.Equals(entry.HostName, ipStr, StringComparison.OrdinalIgnoreCase))
                        {
                            return entry.HostName;
                        }
                    }
                    catch { }
                    return "";
                });

                if (task.Wait(timeoutMs)) return task.Result ?? "";
            }
            catch { }
            return "";
        }

        private static string GetMacAddress(IPAddress destIp, IPAddress srcIp)
        {
            if (destIp == null || destIp.AddressFamily != AddressFamily.InterNetwork) return "";
            try
            {
                uint dest = IPv4ToUint(destIp);
                uint src = (srcIp != null && srcIp.AddressFamily == AddressFamily.InterNetwork) ? IPv4ToUint(srcIp) : 0;
                byte[] mac = new byte[6];
                uint len = 6;
                int res = SendARP(dest, src, mac, ref len);
                if (res == 0 && len == 6)
                {
                    return string.Format("{0:X2}:{1:X2}:{2:X2}:{3:X2}:{4:X2}:{5:X2}",
                        mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
                }
            }
            catch { }
            return "";
        }

        private static byte[] MakePayload(int size)
        {
            int clamped = Math.Max(0, Math.Min(65500, size));
            byte[] data = new byte[clamped];
            for (int i = 0; i < clamped; i++)
            {
                data[i] = (byte)('a' + (i % 23));
            }
            return data;
        }

        private static ProbeReply SendIcmpOnce(
            IPAddress destIp,
            IPAddress srcIp,
            byte[] payload,
            int timeoutMs,
            int ttl,
            bool dontFragment)
        {
            if (destIp.AddressFamily == AddressFamily.InterNetworkV6)
            {
                return SendIcmpV6Once(destIp, srcIp, payload, timeoutMs, ttl, dontFragment);
            }
            return SendIcmpV4Once(destIp, srcIp, payload, timeoutMs, ttl, dontFragment);
        }

        private static ProbeReply SendIcmpV4Once(
            IPAddress destIp,
            IPAddress srcIp,
            byte[] payload,
            int timeoutMs,
            int ttl,
            bool dontFragment)
        {
            IntPtr handle = IcmpCreateFile();
            if (handle == IntPtr.Zero || handle == new IntPtr(-1))
            {
                return new ProbeReply
                {
                    Ok = false,
                    StatusCode = 11050,
                    StatusText = "No se pudo abrir handle ICMP",
                    ReplyIp = "",
                    RttMs = 0,
                    Ttl = 0,
                    Bytes = 0
                };
            }

            int structSize = Marshal.SizeOf(typeof(ICMP_ECHO_REPLY));
            int replySize = Math.Max(1024, structSize + payload.Length + 64);
            IntPtr replyBuf = Marshal.AllocHGlobal(replySize);

            try
            {
                // Zero first structSize bytes so stale memory never leaks on error
                for (int i = 0; i < structSize; i++) Marshal.WriteByte(replyBuf, i, 0);

                var opts = new IP_OPTION_INFORMATION
                {
                    Ttl = (byte)Math.Max(1, Math.Min(255, ttl)),
                    Tos = 0,
                    Flags = dontFragment ? IP_FLAG_DF : (byte)0,
                    OptionsSize = 0,
                    OptionsData = IntPtr.Zero
                };

                uint srcUint = (srcIp != null && srcIp.AddressFamily == AddressFamily.InterNetwork) ? IPv4ToUint(srcIp) : 0;
                uint destUint = IPv4ToUint(destIp);

                var sw = Stopwatch.StartNew();
                uint count = IcmpSendEcho2Ex(
                    handle,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    srcUint,
                    destUint,
                    payload,
                    (ushort)payload.Length,
                    ref opts,
                    replyBuf,
                    (uint)replySize,
                    (uint)Math.Max(50, timeoutMs)
                );
                sw.Stop();

                if (count > 0)
                {
                    var reply = (ICMP_ECHO_REPLY)Marshal.PtrToStructure(replyBuf, typeof(ICMP_ECHO_REPLY));
                    double rtt = reply.RoundTripTime > 0
                        ? (double)reply.RoundTripTime
                        : Math.Round(Math.Max(0.1, Math.Min(0.9, sw.Elapsed.TotalMilliseconds)), 1);

                    return new ProbeReply
                    {
                        Ok = reply.Status == IP_SUCCESS,
                        StatusCode = reply.Status,
                        StatusText = StatusCodeToText(reply.Status),
                        ReplyIp = UintToIPv4(reply.Address),
                        RttMs = rtt,
                        Ttl = reply.Options.Ttl,
                        Bytes = reply.DataSize
                    };
                }
                else
                {
                    uint err = (uint)Marshal.GetLastWin32Error();
                    if (err == 0) err = IP_REQ_TIMED_OUT;
                    var reply = (ICMP_ECHO_REPLY)Marshal.PtrToStructure(replyBuf, typeof(ICMP_ECHO_REPLY));
                    string replyIp = reply.Address != 0 ? UintToIPv4(reply.Address) : "";
                    double rtt = (err == IP_TTL_EXPIRED_TRANSIT || err == 11003 || err == 11002 || err == 11009)
                        ? (reply.RoundTripTime > 0 ? (double)reply.RoundTripTime : Math.Round(sw.Elapsed.TotalMilliseconds, 1))
                        : 0;

                    return new ProbeReply
                    {
                        Ok = false,
                        StatusCode = err,
                        StatusText = StatusCodeToText(err),
                        ReplyIp = replyIp,
                        RttMs = rtt,
                        Ttl = reply.Options.Ttl,
                        Bytes = reply.DataSize
                    };
                }
            }
            finally
            {
                Marshal.FreeHGlobal(replyBuf);
                IcmpCloseHandle(handle);
            }
        }

        private static ProbeReply SendIcmpV6Once(
            IPAddress destIp,
            IPAddress srcIp,
            byte[] payload,
            int timeoutMs,
            int ttl,
            bool dontFragment)
        {
            IntPtr handle = Icmp6CreateFile();
            if (handle == IntPtr.Zero || handle == new IntPtr(-1))
            {
                return new ProbeReply
                {
                    Ok = false,
                    StatusCode = 11050,
                    StatusText = "No se pudo abrir handle ICMPv6",
                    ReplyIp = "",
                    RttMs = 0,
                    Ttl = 0,
                    Bytes = 0
                };
            }

            int structSize = Marshal.SizeOf(typeof(ICMPV6_ECHO_REPLY));
            int replySize = Math.Max(1024, structSize + payload.Length + 64);
            IntPtr replyBuf = Marshal.AllocHGlobal(replySize);

            try
            {
                for (int i = 0; i < structSize; i++) Marshal.WriteByte(replyBuf, i, 0);

                IPAddress effectiveSrc = (srcIp != null && srcIp.AddressFamily == AddressFamily.InterNetworkV6)
                    ? srcIp
                    : IPAddress.IPv6Any;

                var srcSock = new SOCKADDR_IN6
                {
                    sin6_family = AF_INET6,
                    sin6_port = 0,
                    sin6_flowinfo = 0,
                    sin6_addr = effectiveSrc.GetAddressBytes(),
                    sin6_scope_id = (uint)effectiveSrc.ScopeId
                };

                var dstSock = new SOCKADDR_IN6
                {
                    sin6_family = AF_INET6,
                    sin6_port = 0,
                    sin6_flowinfo = 0,
                    sin6_addr = destIp.GetAddressBytes(),
                    sin6_scope_id = (uint)destIp.ScopeId
                };

                var opts = new IP_OPTION_INFORMATION
                {
                    Ttl = (byte)Math.Max(1, Math.Min(255, ttl)),
                    Tos = 0,
                    Flags = dontFragment ? IP_FLAG_DF : (byte)0,
                    OptionsSize = 0,
                    OptionsData = IntPtr.Zero
                };

                var sw = Stopwatch.StartNew();
                uint count = Icmp6SendEcho2(
                    handle,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    ref srcSock,
                    ref dstSock,
                    payload,
                    (ushort)payload.Length,
                    ref opts,
                    replyBuf,
                    (uint)replySize,
                    (uint)Math.Max(50, timeoutMs)
                );
                sw.Stop();

                if (count > 0)
                {
                    var reply = (ICMPV6_ECHO_REPLY)Marshal.PtrToStructure(replyBuf, typeof(ICMPV6_ECHO_REPLY));
                    string repIp = reply.Address.sin6_addr != null ? new IPAddress(reply.Address.sin6_addr).ToString() : destIp.ToString();
                    double rtt = reply.RoundTripTime > 0
                        ? (double)reply.RoundTripTime
                        : Math.Round(Math.Max(0.1, Math.Min(0.9, sw.Elapsed.TotalMilliseconds)), 1);

                    return new ProbeReply
                    {
                        Ok = reply.Status == IP_SUCCESS,
                        StatusCode = reply.Status,
                        StatusText = StatusCodeToText(reply.Status),
                        ReplyIp = repIp,
                        RttMs = rtt,
                        Ttl = ttl,
                        Bytes = payload.Length
                    };
                }
                else
                {
                    uint err = (uint)Marshal.GetLastWin32Error();
                    if (err == 0) err = IP_REQ_TIMED_OUT;
                    return new ProbeReply
                    {
                        Ok = false,
                        StatusCode = err,
                        StatusText = StatusCodeToText(err),
                        ReplyIp = "",
                        RttMs = 0,
                        Ttl = 0,
                        Bytes = 0
                    };
                }
            }
            finally
            {
                Marshal.FreeHGlobal(replyBuf);
                IcmpCloseHandle(handle);
            }
        }

        // =====================================================================
        // JOB 1: PING
        // PING|jobId|target|count|intervalMs|timeoutMs|size|ttl|df|srcAddr|ipVer|resolve
        // =====================================================================
        private static void RunPing(string[] parts, CancellationToken ct)
        {
            string jobId = parts[1];
            string target = parts[2];
            int count = ParseInt(parts[3], 4, 0, 1000000); // 0 = continuous
            int intervalMs = ParseInt(parts[4], 1000, 50, 60000);
            int timeoutMs = ParseInt(parts[5], 2000, 100, 30000);
            int size = ParseInt(parts[6], 32, 0, 65500);
            int ttl = ParseInt(parts[7], 128, 1, 255);
            bool df = parts[8] == "1";
            string srcAddrStr = parts[9].Trim();
            string ipVer = parts[10].Trim().ToLowerInvariant();
            bool resolve = parts[11] == "1";

            string err;
            IPAddress destIp = ResolveTarget(target, ipVer, out err);
            if (destIp == null)
            {
                Emit("PING_ERROR|" + jobId + "|" + San(err));
                return;
            }

            IPAddress srcIp = null;
            if (!string.IsNullOrEmpty(srcAddrStr))
            {
                if (!IPAddress.TryParse(srcAddrStr, out srcIp))
                {
                    Emit("PING_ERROR|" + jobId + "|Dirección de origen inválida: " + San(srcAddrStr));
                    return;
                }
                if (srcIp.AddressFamily != destIp.AddressFamily)
                {
                    Emit("PING_ERROR|" + jobId + "|La dirección de origen y el destino deben ser de la misma familia IP (IPv4/IPv6).");
                    return;
                }
            }

            string hostLabel = target;
            if (resolve)
            {
                string ptr = ResolvePtrWithTimeout(destIp.ToString(), 900);
                if (!string.IsNullOrEmpty(ptr)) hostLabel = ptr;
            }

            Emit("PING_START|" + jobId + "|" + destIp + "|" + San(hostLabel) + "|" + size);

            byte[] payload = MakePayload(size);
            int sent = 0;
            int received = 0;
            double minMs = double.MaxValue;
            double maxMs = 0;
            double sumMs = 0;
            double prevRtt = -1;
            double jitterSum = 0;
            int jitterCount = 0;

            int seq = 0;
            while (!ct.IsCancellationRequested && (count == 0 || seq < count))
            {
                seq++;
                var iterSw = Stopwatch.StartNew();
                var res = SendIcmpOnce(destIp, srcIp, payload, timeoutMs, ttl, df);
                sent++;

                if (res.Ok)
                {
                    received++;
                    if (res.RttMs < minMs) minMs = res.RttMs;
                    if (res.RttMs > maxMs) maxMs = res.RttMs;
                    sumMs += res.RttMs;
                    if (prevRtt >= 0)
                    {
                        jitterSum += Math.Abs(res.RttMs - prevRtt);
                        jitterCount++;
                    }
                    prevRtt = res.RttMs;
                }

                Emit(string.Format(
                    System.Globalization.CultureInfo.InvariantCulture,
                    "PING_REPLY|{0}|{1}|{2}|{3}|{4}|{5:0.#}|{6}|{7}|{8}",
                    jobId,
                    seq,
                    res.Ok ? 1 : 0,
                    res.ReplyIp,
                    res.Bytes,
                    res.RttMs,
                    res.Ttl,
                    res.StatusCode,
                    San(res.StatusText)
                ));

                if (count != 0 && seq >= count) break;

                int waitLeft = intervalMs - (int)iterSw.ElapsedMilliseconds;
                if (waitLeft > 0)
                {
                    ct.WaitHandle.WaitOne(waitLeft);
                }
            }

            int lost = sent - received;
            double avg = received > 0 ? sumMs / received : 0;
            double jitter = jitterCount > 0 ? jitterSum / jitterCount : 0;
            if (received == 0) minMs = 0;

            Emit(string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "PING_DONE|{0}|{1}|{2}|{3}|{4:0.#}|{5:0.#}|{6:0.#}|{7:0.#}",
                jobId, sent, received, lost, minMs, avg, maxMs, jitter
            ));
        }

        // =====================================================================
        // JOB 2: TRACERT
        // TRACERT|jobId|target|maxHops|probesPerHop|timeoutMs|size|srcAddr|ipVer|resolve
        // =====================================================================
        private static void RunTracert(string[] parts, CancellationToken ct)
        {
            string jobId = parts[1];
            string target = parts[2];
            int maxHops = ParseInt(parts[3], 30, 1, 64);
            int probesPerHop = ParseInt(parts[4], 3, 1, 6);
            int timeoutMs = ParseInt(parts[5], 1500, 150, 15000);
            int size = ParseInt(parts[6], 32, 0, 1472);
            string srcAddrStr = parts[7].Trim();
            string ipVer = parts[8].Trim().ToLowerInvariant();
            bool resolve = parts[9] == "1";

            string err;
            IPAddress destIp = ResolveTarget(target, ipVer, out err);
            if (destIp == null)
            {
                Emit("TRACE_ERROR|" + jobId + "|" + San(err));
                return;
            }

            IPAddress srcIp = null;
            if (!string.IsNullOrEmpty(srcAddrStr))
            {
                if (!IPAddress.TryParse(srcAddrStr, out srcIp))
                {
                    Emit("TRACE_ERROR|" + jobId + "|Dirección de origen inválida: " + San(srcAddrStr));
                    return;
                }
                if (srcIp.AddressFamily != destIp.AddressFamily)
                {
                    Emit("TRACE_ERROR|" + jobId + "|La dirección de origen y el destino deben ser de la misma familia IP (IPv4/IPv6).");
                    return;
                }
            }

            string hostLabel = target;
            if (resolve)
            {
                string ptr = ResolvePtrWithTimeout(destIp.ToString(), 800);
                if (!string.IsNullOrEmpty(ptr)) hostLabel = ptr;
            }

            Emit("TRACE_START|" + jobId + "|" + destIp + "|" + San(hostLabel) + "|" + maxHops);

            byte[] payload = MakePayload(size);
            string destIpStr = destIp.ToString();
            bool reachedDest = false;
            int totalHops = 0;
            var resolvedHopIps = new ConcurrentDictionary<string, bool>();

            for (int hop = 1; hop <= maxHops && !ct.IsCancellationRequested; hop++)
            {
                totalHops = hop;
                bool hopReachedDest = false;
                string hopIpSeen = "";

                for (int p = 1; p <= probesPerHop && !ct.IsCancellationRequested; p++)
                {
                    var res = SendIcmpOnce(destIp, srcIp, payload, timeoutMs, hop, false);

                    bool isTransit = res.StatusCode == IP_TTL_EXPIRED_TRANSIT && !string.IsNullOrEmpty(res.ReplyIp);
                    bool isDest = res.Ok || (!string.IsNullOrEmpty(res.ReplyIp) && res.ReplyIp == destIpStr);
                    bool gotReply = isTransit || isDest || (!string.IsNullOrEmpty(res.ReplyIp) && res.StatusCode != IP_REQ_TIMED_OUT);

                    if (isDest) hopReachedDest = true;
                    if (!string.IsNullOrEmpty(res.ReplyIp) && string.IsNullOrEmpty(hopIpSeen))
                    {
                        hopIpSeen = res.ReplyIp;
                    }

                    Emit(string.Format(
                        System.Globalization.CultureInfo.InvariantCulture,
                        "TRACE_PROBE|{0}|{1}|{2}|{3}|{4}|{5}|{6:0.#}|{7}|{8}",
                        jobId,
                        hop,
                        p,
                        gotReply ? 1 : 0,
                        isDest ? 1 : 0,
                        res.ReplyIp,
                        res.RttMs,
                        res.StatusCode,
                        San(res.StatusText)
                    ));

                    // Async reverse DNS lookup once per unique hop IP so it never slows down the trace
                    if (resolve && !string.IsNullOrEmpty(res.ReplyIp) && resolvedHopIps.TryAdd(res.ReplyIp, true))
                    {
                        int capturedHop = hop;
                        string capturedIp = res.ReplyIp;
                        Task.Run(() =>
                        {
                            if (ct.IsCancellationRequested) return;
                            string ptr = ResolvePtrWithTimeout(capturedIp, 1500);
                            if (!string.IsNullOrEmpty(ptr) && !ct.IsCancellationRequested)
                            {
                                Emit("TRACE_HOST|" + jobId + "|" + capturedHop + "|" + capturedIp + "|" + San(ptr));
                            }
                        });
                    }
                }

                if (hopReachedDest)
                {
                    reachedDest = true;
                    break;
                }
            }

            Emit("TRACE_DONE|" + jobId + "|" + (reachedDest ? 1 : 0) + "|" + totalHops);
        }

        // =====================================================================
        // JOB 3: IP SCAN (Angry IP Scanner style!)
        // IPSCAN|jobId|startIp|endIp|timeoutMs|pingCount|size|threads|srcAddr|resolve|fetchMac|portsCsv|portTimeoutMs|scanDeadPorts
        // =====================================================================
        private static void RunIpScan(string[] parts, CancellationToken ct)
        {
            string jobId = parts[1];
            string startStr = parts[2].Trim();
            string endStr = parts[3].Trim();
            int timeoutMs = ParseInt(parts[4], 600, 100, 10000);
            int pingCount = ParseInt(parts[5], 1, 1, 10);
            int size = ParseInt(parts[6], 32, 0, 1472);
            int threads = ParseInt(parts[7], 64, 1, 200);
            string srcAddrStr = parts[8].Trim();
            bool resolve = parts[9] == "1";
            bool fetchMac = parts[10] == "1";
            int[] ports = ParsePortList(parts[11]);
            int portTimeoutMs = ParseInt(parts[12], 350, 80, 5000);
            bool scanDeadPorts = parts[13] == "1";
            bool aliveOnlyEmit = parts.Length > 14 && parts[14] == "1";

            IPAddress startIp, endIp;
            if (!IPAddress.TryParse(startStr, out startIp) || startIp.AddressFamily != AddressFamily.InterNetwork)
            {
                Emit("SCAN_ERROR|" + jobId + "|IP inicial IPv4 inválida: " + San(startStr));
                return;
            }
            if (!IPAddress.TryParse(endStr, out endIp) || endIp.AddressFamily != AddressFamily.InterNetwork)
            {
                Emit("SCAN_ERROR|" + jobId + "|IP final IPv4 inválida: " + San(endStr));
                return;
            }

            uint startVal = IPv4ToHostOrder(startIp);
            uint endVal = IPv4ToHostOrder(endIp);
            if (endVal < startVal)
            {
                uint tmp = startVal;
                startVal = endVal;
                endVal = tmp;
            }

            long totalLong = (long)endVal - (long)startVal + 1;
            if (totalLong > 65536)
            {
                Emit("SCAN_ERROR|" + jobId + "|El rango máximo por escaneo es de 65.536 direcciones (/16).");
                return;
            }

            IPAddress srcIp = null;
            if (!string.IsNullOrEmpty(srcAddrStr))
            {
                if (!IPAddress.TryParse(srcAddrStr, out srcIp) || srcIp.AddressFamily != AddressFamily.InterNetwork)
                {
                    Emit("SCAN_ERROR|" + jobId + "|Dirección de origen IPv4 inválida: " + San(srcAddrStr));
                    return;
                }
            }

            int total = (int)totalLong;
            Emit("SCAN_START|" + jobId + "|" + total + "|" + HostOrderToIPv4(startVal) + "|" + HostOrderToIPv4(endVal));

            byte[] payload = MakePayload(size);
            int scanned = 0;
            int aliveCount = 0;
            var sw = Stopwatch.StartNew();
            long lastProgressTick = 0;

            var sem = new SemaphoreSlim(threads);
            var tasks = new List<Task>(Math.Min(total, 1024));

            try
            {
                for (long cur = startVal; cur <= endVal; cur++)
                {
                    if (ct.IsCancellationRequested) break;
                    sem.Wait(ct);
                    if (ct.IsCancellationRequested)
                    {
                        sem.Release();
                        break;
                    }

                    uint ipHostOrder = (uint)cur;
                    var task = Task.Run(() =>
                    {
                        try
                        {
                            if (ct.IsCancellationRequested) return;
                            IPAddress ip = HostOrderToIPv4(ipHostOrder);
                            string ipStr = ip.ToString();

                            int okCount = 0;
                            double rttSum = 0;
                            int lastTtl = 0;

                            for (int p = 0; p < pingCount && !ct.IsCancellationRequested; p++)
                            {
                                var res = SendIcmpOnce(ip, srcIp, payload, timeoutMs, 128, false);
                                if (res.Ok)
                                {
                                    okCount++;
                                    rttSum += res.RttMs;
                                    lastTtl = res.Ttl;
                                }
                            }

                            bool icmpAlive = okCount > 0;
                            double avgRtt = icmpAlive ? Math.Round(rttSum / okCount, 1) : -1;

                            string openPortsCsv = "";
                            bool tcpAlive = false;
                            if (ports.Length > 0 && (icmpAlive || scanDeadPorts) && !ct.IsCancellationRequested)
                            {
                                var openList = CheckPortsFast(ip, srcIp, ports, portTimeoutMs, ct);
                                if (openList.Count > 0)
                                {
                                    tcpAlive = true;
                                    openPortsCsv = string.Join(",", openList);
                                }
                            }

                            bool isAlive = icmpAlive || tcpAlive;
                            string mac = "";
                            string hostname = "";

                            if (isAlive && !ct.IsCancellationRequested)
                            {
                                Interlocked.Increment(ref aliveCount);
                                if (fetchMac)
                                {
                                    mac = GetMacAddress(ip, srcIp);
                                }
                                if (resolve)
                                {
                                    hostname = ResolvePtrWithTimeout(ipStr, 900);
                                }
                            }

                            int doneNow = Interlocked.Increment(ref scanned);

                            if (isAlive || !aliveOnlyEmit)
                            {
                                Emit(string.Format(
                                    System.Globalization.CultureInfo.InvariantCulture,
                                    "SCAN_HOST|{0}|{1}|{2}|{3:0.#}|{4}|{5}|{6}|{7}|{8}/{9}",
                                    jobId,
                                    ipStr,
                                    isAlive ? 1 : 0,
                                    avgRtt,
                                    lastTtl,
                                    San(hostname),
                                    mac,
                                    openPortsCsv,
                                    okCount,
                                    pingCount
                                ));
                            }

                            long nowMs = sw.ElapsedMilliseconds;
                            long prev = Interlocked.Read(ref lastProgressTick);
                            if (doneNow == total || nowMs - prev >= 120)
                            {
                                if (Interlocked.CompareExchange(ref lastProgressTick, nowMs, prev) == prev || doneNow == total)
                                {
                                    Emit("SCAN_PROGRESS|" + jobId + "|" + doneNow + "|" + total + "|" + Volatile.Read(ref aliveCount));
                                }
                            }
                        }
                        finally
                        {
                            sem.Release();
                        }
                    });

                    tasks.Add(task);
                    if (tasks.Count >= 512)
                    {
                        tasks.RemoveAll(t => t.IsCompleted);
                    }
                }

                Task.WaitAll(tasks.ToArray());
            }
            catch (OperationCanceledException)
            {
                // Stopped by user
            }
            catch (AggregateException)
            {
                // Ignore task cancellation aggregation
            }
            finally
            {
                sem.Dispose();
            }

            sw.Stop();
            Emit("SCAN_DONE|" + jobId + "|" + scanned + "|" + total + "|" + aliveCount + "|" + sw.ElapsedMilliseconds);
        }

        // =====================================================================
        // JOB 4: TCP PORT SCANNER
        // PORTSCAN|jobId|target|portsCsv|timeoutMs|srcAddr|grabBanner
        // =====================================================================
        private static void RunPortScan(string[] parts, CancellationToken ct)
        {
            string jobId = parts[1];
            string target = parts[2].Trim();
            int[] ports = ParsePortList(parts[3]);
            int timeoutMs = ParseInt(parts[4], 1200, 100, 15000);
            string srcAddrStr = parts[5].Trim();
            bool grabBanner = parts[6] == "1";

            if (ports.Length == 0)
            {
                Emit("PORT_ERROR|" + jobId + "|No se especificaron puertos válidos.");
                return;
            }

            string err;
            IPAddress destIp = ResolveTarget(target, "auto", out err);
            if (destIp == null)
            {
                Emit("PORT_ERROR|" + jobId + "|" + San(err));
                return;
            }

            IPAddress srcIp = null;
            if (!string.IsNullOrEmpty(srcAddrStr))
            {
                if (!IPAddress.TryParse(srcAddrStr, out srcIp) || srcIp.AddressFamily != destIp.AddressFamily)
                {
                    Emit("PORT_ERROR|" + jobId + "|Dirección de origen incompatible o inválida.");
                    return;
                }
            }

            Emit("PORT_START|" + jobId + "|" + destIp + "|" + ports.Length);
            var swTotal = Stopwatch.StartNew();
            int openCount = 0;

            var sem = new SemaphoreSlim(Math.Min(40, ports.Length));
            var tasks = new List<Task>(ports.Length);

            try
            {
                foreach (int port in ports)
                {
                    if (ct.IsCancellationRequested) break;
                    sem.Wait(ct);
                    if (ct.IsCancellationRequested) { sem.Release(); break; }

                    int capturedPort = port;
                    tasks.Add(Task.Run(() =>
                    {
                        try
                        {
                            if (ct.IsCancellationRequested) return;
                            string state;
                            double rttMs;
                            string banner;
                            ProbeTcpPort(destIp, srcIp, capturedPort, timeoutMs, grabBanner, out state, out rttMs, out banner);
                            if (state == "open") Interlocked.Increment(ref openCount);

                            Emit(string.Format(
                                System.Globalization.CultureInfo.InvariantCulture,
                                "PORT_RESULT|{0}|{1}|{2}|{3:0.#}|{4}",
                                jobId,
                                capturedPort,
                                state,
                                rttMs,
                                San(banner)
                            ));
                        }
                        finally
                        {
                            sem.Release();
                        }
                    }));
                }
                Task.WaitAll(tasks.ToArray());
            }
            catch (OperationCanceledException) { }
            catch (AggregateException) { }
            finally
            {
                sem.Dispose();
            }

            swTotal.Stop();
            Emit("PORT_DONE|" + jobId + "|" + openCount + "|" + ports.Length + "|" + swTotal.ElapsedMilliseconds);
        }

        private static List<int> CheckPortsFast(IPAddress ip, IPAddress srcIp, int[] ports, int timeoutMs, CancellationToken ct)
        {
            var open = new ConcurrentBag<int>();
            var tasks = new Task[ports.Length];
            for (int i = 0; i < ports.Length; i++)
            {
                int port = ports[i];
                tasks[i] = Task.Run(() =>
                {
                    if (ct.IsCancellationRequested) return;
                    string state;
                    double rtt;
                    string banner;
                    ProbeTcpPort(ip, srcIp, port, timeoutMs, false, out state, out rtt, out banner);
                    if (state == "open") open.Add(port);
                });
            }
            try { Task.WaitAll(tasks, ct); } catch { }
            var list = open.ToList();
            list.Sort();
            return list;
        }

        private static void ProbeTcpPort(
            IPAddress destIp,
            IPAddress srcIp,
            int port,
            int timeoutMs,
            bool grabBanner,
            out string state,
            out double rttMs,
            out string banner)
        {
            state = "timeout";
            rttMs = 0;
            banner = "";

            Socket sock = null;
            try
            {
                sock = new Socket(destIp.AddressFamily, SocketType.Stream, ProtocolType.Tcp);
                if (srcIp != null && srcIp.AddressFamily == destIp.AddressFamily)
                {
                    sock.Bind(new IPEndPoint(srcIp, 0));
                }

                var sw = Stopwatch.StartNew();
                IAsyncResult ar = sock.BeginConnect(destIp, port, null, null);
                bool signaled = ar.AsyncWaitHandle.WaitOne(timeoutMs, true);
                sw.Stop();

                if (!signaled)
                {
                    state = "timeout";
                    rttMs = timeoutMs;
                    return;
                }

                try
                {
                    sock.EndConnect(ar);
                    state = "open";
                    rttMs = Math.Round(sw.Elapsed.TotalMilliseconds, 1);

                    if (grabBanner)
                    {
                        try
                        {
                            sock.ReceiveTimeout = Math.Min(450, timeoutMs);
                            if (port == 80 || port == 8080 || port == 8000)
                            {
                                byte[] req = Encoding.ASCII.GetBytes("HEAD / HTTP/1.0\r\nHost: " + destIp + "\r\n\r\n");
                                sock.Send(req);
                            }
                            byte[] buf = new byte[192];
                            int n = sock.Receive(buf);
                            if (n > 0)
                            {
                                string raw = Encoding.ASCII.GetString(buf, 0, n);
                                var sb = new StringBuilder();
                                foreach (char ch in raw)
                                {
                                    if (ch >= 32 && ch < 127) sb.Append(ch);
                                    else if (ch == '\r' || ch == '\n') sb.Append(' ');
                                }
                                banner = sb.ToString().Trim();
                                if (banner.Length > 96) banner = banner.Substring(0, 96);
                            }
                        }
                        catch { }
                    }
                }
                catch (SocketException)
                {
                    state = "closed";
                    rttMs = Math.Round(sw.Elapsed.TotalMilliseconds, 1);
                }
            }
            catch
            {
                state = "closed";
            }
            finally
            {
                if (sock != null)
                {
                    try { sock.Close(); } catch { }
                    try { sock.Dispose(); } catch { }
                }
            }
        }

        private static int ParseInt(string s, int def, int min, int max)
        {
            int v;
            if (!int.TryParse((s ?? "").Trim(), out v)) return def;
            if (v < min) return min;
            if (v > max) return max;
            return v;
        }

        private static int[] ParsePortList(string csv)
        {
            if (string.IsNullOrWhiteSpace(csv)) return new int[0];
            var set = new SortedSet<int>();
            foreach (string token in csv.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string t = token.Trim();
                int dash = t.IndexOf('-');
                if (dash > 0)
                {
                    int a, b;
                    if (int.TryParse(t.Substring(0, dash), out a) && int.TryParse(t.Substring(dash + 1), out b))
                    {
                        if (a > b) { int tmp = a; a = b; b = tmp; }
                        a = Math.Max(1, a);
                        b = Math.Min(65535, b);
                        int cap = Math.Min(b, a + 1024);
                        for (int p = a; p <= cap; p++) set.Add(p);
                    }
                }
                else
                {
                    int p;
                    if (int.TryParse(t, out p) && p >= 1 && p <= 65535)
                    {
                        set.Add(p);
                    }
                }
            }
            return set.ToArray();
        }
    }
}
