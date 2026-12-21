using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

namespace AdvantunScreenSnap
{
    class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        static int ParseInt(string s, int def, int min, int max)
        {
            int v;
            if (!int.TryParse((s ?? "").Trim(), out v)) return def;
            if (v < min) return min;
            if (v > max) return max;
            return v;
        }

        // Usage: ScreenSnap.exe <x> <y> <w> <h> [maxW=1440] [quality=82]
        static int Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }

            if (args.Length < 4)
            {
                Console.Error.WriteLine("Usage: ScreenSnap <x> <y> <w> <h> [maxW] [quality]");
                return 2;
            }

            int x = ParseInt(args[0], 0, -32000, 32000);
            int y = ParseInt(args[1], 0, -32000, 32000);
            int w = ParseInt(args[2], 1280, 16, 8192);
            int h = ParseInt(args[3], 720, 16, 8192);
            int maxW = args.Length > 4 ? ParseInt(args[4], 1440, 320, 2560) : 1440;
            int quality = args.Length > 5 ? ParseInt(args[5], 82, 30, 95) : 82;

            try
            {
                using (var rawBmp = new Bitmap(w, h, PixelFormat.Format24bppRgb))
                {
                    using (var g = Graphics.FromImage(rawBmp))
                    {
                        g.CopyFromScreen(x, y, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
                    }

                    Bitmap toEncode = rawBmp;
                    Bitmap resized = null;
                    try
                    {
                        if (w > maxW)
                        {
                            int targetH = Math.Max(16, (int)Math.Round(h * ((double)maxW / w)));
                            resized = new Bitmap(maxW, targetH, PixelFormat.Format24bppRgb);
                            using (var g2 = Graphics.FromImage(resized))
                            {
                                g2.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                g2.SmoothingMode = SmoothingMode.HighQuality;
                                g2.PixelOffsetMode = PixelOffsetMode.HighQuality;
                                g2.DrawImage(rawBmp, 0, 0, maxW, targetH);
                            }
                            toEncode = resized;
                        }

                        var jpegCodec = ImageCodecInfo.GetImageEncoders()
                            .FirstOrDefault(c => c.FormatID == ImageFormat.Jpeg.Guid);

                        using (var ms = new MemoryStream())
                        {
                            if (jpegCodec != null)
                            {
                                using (var encParams = new EncoderParameters(1))
                                {
                                    encParams.Param[0] = new EncoderParameter(Encoder.Quality, (long)quality);
                                    toEncode.Save(ms, jpegCodec, encParams);
                                }
                            }
                            else
                            {
                                toEncode.Save(ms, ImageFormat.Jpeg);
                            }

                            Console.Write(Convert.ToBase64String(ms.ToArray()));
                            return 0;
                        }
                    }
                    finally
                    {
                        if (resized != null) resized.Dispose();
                    }
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex.Message);
                return 1;
            }
        }
    }
}
