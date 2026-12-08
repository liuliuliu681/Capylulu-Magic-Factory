using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

internal static class Launcher
{
    private const int Port = 49172;
    private const string Host = "127.0.0.1:49172";
    private const string Address = "http://" + Host + "/";
    private const string ReadyPath = "/__workshop_ready";
    private static readonly Dictionary<string, string> Files = new Dictionary<string, string>(StringComparer.Ordinal);
    private static readonly Semaphore ClientSlots = new Semaphore(32, 32);
    private static string bundleId;

    private static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.Title = "水豚噜噜 · 快乐魔法工坊";
        bool openBrowser = Array.IndexOf(args, "--no-browser") < 0;
        try
        {
            using (var mutex = new Mutex(false, @"Local\Capylulu.Workshop.49172"))
            {
                bool ownsMutex;
                try { ownsMutex = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { ownsMutex = true; }
                if (!ownsMutex)
                {
                    ReadManifest(false);
                    if (!WaitUntilReady(10000)) return PortBusy();
                    if (openBrowser) OpenBrowser();
                    Console.WriteLine("工坊已经在运行。");
                    return 0;
                }
                try { return Run(openBrowser); }
                finally { mutex.ReleaseMutex(); }
            }
        }
        catch (Exception error)
        {
            Console.WriteLine("工坊无法启动。 " + error.Message);
            return FinishWithPrompt(1);
        }
    }

    private static int Run(bool openBrowser)
    {
        Console.WriteLine("正在检查工坊资源……");
        ReadManifest(true);
        var listener = new TcpListener(IPAddress.Loopback, Port);
        listener.ExclusiveAddressUse = true;
        try { listener.Start(64); }
        catch (SocketException) { return PortBusy(); }
        try
        {
            var accept = new Thread(() => AcceptClients(listener)) { IsBackground = true };
            accept.Start();
            if (!WaitUntilReady(4000)) throw new IOException("本机服务未通过启动检查。");
            Console.WriteLine("工坊已启动  " + Address);
            Console.WriteLine("在此窗口按 Enter、Ctrl+C 或直接关闭窗口即可停止服务。");
            if (openBrowser) OpenBrowser();
            Console.ReadLine();
        }
        finally { listener.Stop(); }
        return 0;
    }

    private static int PortBusy()
    {
        Console.WriteLine("端口 " + Port + " 已被占用。收藏存档使用固定地址 " + Address);
        Console.WriteLine("请先关闭旧版工坊启动窗口，或关闭占用该端口的本机程序，再重新启动。");
        return FinishWithPrompt(2);
    }

    private static int FinishWithPrompt(int code)
    {
        if (!Console.IsInputRedirected)
        {
            Console.WriteLine("按 Enter 关闭。");
            Console.ReadLine();
        }
        return code;
    }

    private static void OpenBrowser()
    {
        try { Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true }); }
        catch (Exception) { Console.WriteLine("请在浏览器打开 " + Address); }
    }

    private static void ReadManifest(bool verifyFiles)
    {
        using (var sha = SHA256.Create())
        using (var resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("WorkshopFiles"))
        {
            bundleId = Hex(sha.ComputeHash(resource));
            if (!verifyFiles) return;
            resource.Position = 0;
            using (var reader = new StreamReader(resource, Encoding.UTF8))
            {
                var root = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "site");
                string line;
                while ((line = reader.ReadLine()) != null)
                {
                    var entry = line.Split('\t');
                    string relative = entry[0];
                    string file = Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar));
                    var info = new FileInfo(file);
                    if (!info.Exists || info.Length != long.Parse(entry[1], CultureInfo.InvariantCulture))
                        throw new IOException("文件缺失或长度不匹配，请完整重新解压。 " + relative);
                    using (var input = File.OpenRead(file))
                        if (Hex(sha.ComputeHash(input)) != entry[2])
                            throw new IOException("文件校验失败，请完整重新解压。 " + relative);
                    Files.Add("/" + relative, file);
                }
            }
        }
    }

    private static string Hex(byte[] bytes)
    {
        return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
    }

    private static bool WaitUntilReady(int timeout)
    {
        var watch = Stopwatch.StartNew();
        do
        {
            try
            {
                var request = (HttpWebRequest)WebRequest.Create(Address.TrimEnd('/') + ReadyPath);
                request.Proxy = null;
                request.Method = "HEAD";
                request.AllowAutoRedirect = false;
                request.Timeout = 700;
                using (var response = (HttpWebResponse)request.GetResponse())
                    if (response.StatusCode == HttpStatusCode.OK && response.Headers["X-Workshop-Release"] == bundleId)
                        return true;
            }
            catch (WebException error)
            {
                if (error.Response != null) error.Response.Close();
            }
            Thread.Sleep(100);
        } while (watch.ElapsedMilliseconds < timeout);
        return false;
    }

    private static void AcceptClients(TcpListener listener)
    {
        try
        {
            while (true)
            {
                var client = listener.AcceptTcpClient();
                if (!ClientSlots.WaitOne(0))
                {
                    client.Close();
                    continue;
                }
                ThreadPool.QueueUserWorkItem(_ =>
                {
                    try { using (client) Serve(client); }
                    catch (IOException) { }
                    catch (SocketException) { }
                    catch (UnauthorizedAccessException) { }
                    finally { ClientSlots.Release(); }
                });
            }
        }
        catch (SocketException) { }
        catch (InvalidOperationException) { }
    }

    private static void Serve(TcpClient client)
    {
        client.ReceiveTimeout = 1500;
        client.SendTimeout = 5000;
        using (var stream = client.GetStream())
        {
            string header = ReadHeader(stream);
            if (header == null) return;
            string[] lines = header.Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] request = lines[0].Split(' ');
            int hostCount = 0;
            foreach (string line in lines)
            {
                if (!line.StartsWith("Host:", StringComparison.OrdinalIgnoreCase)) continue;
                if (line.Substring(5).Trim() != Host) { Reply(stream, "400 Bad Request"); return; }
                hostCount++;
            }
            if (request.Length != 3 || hostCount != 1 || request[2] != "HTTP/1.1")
            {
                Reply(stream, "400 Bad Request");
                return;
            }
            bool head = request[0] == "HEAD";
            if (!head && request[0] != "GET")
            {
                Reply(stream, "405 Method Not Allowed", extra: "Allow: GET, HEAD\r\n");
                return;
            }
            string key = request[1].Split('?')[0];
            if (key == ReadyPath)
            {
                Reply(stream, "200 OK", extra: "X-Workshop-Release: " + bundleId + "\r\n");
                return;
            }
            if (key == "/") key = "/index.html";
            string file;
            if (!Files.TryGetValue(key, out file) || !File.Exists(file))
            {
                Reply(stream, "404 Not Found");
                return;
            }

            using (var input = File.OpenRead(file))
            {
                string cache = key.StartsWith("/assets/", StringComparison.Ordinal)
                    ? "public, max-age=31536000, immutable" : "no-cache";
                Reply(stream, "200 OK", input.Length, Mime(Path.GetExtension(file)), cache);
                if (!head) input.CopyTo(stream);
            }
        }
    }

    private static string ReadHeader(NetworkStream stream)
    {
        byte[] buffer = new byte[16384];
        int used = 0;
        var watch = Stopwatch.StartNew();
        while (used < buffer.Length && watch.ElapsedMilliseconds < 3000)
        {
            int count = stream.Read(buffer, used, buffer.Length - used);
            if (count == 0) return null;
            for (int i = Math.Max(0, used - 3); i + 3 < used + count; i++)
                if (buffer[i] == 13 && buffer[i + 1] == 10 && buffer[i + 2] == 13 && buffer[i + 3] == 10)
                    return Encoding.ASCII.GetString(buffer, 0, i);
            used += count;
        }
        return null;
    }

    private static void Reply(NetworkStream stream, string status, long size = 0,
        string type = "text/plain; charset=utf-8", string cache = "no-store", string extra = "")
    {
        byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nConnection: close\r\nContent-Length: "
            + size.ToString(CultureInfo.InvariantCulture) + "\r\nContent-Type: " + type + "\r\nCache-Control: " + cache
            + "\r\nX-Content-Type-Options: nosniff\r\nCross-Origin-Resource-Policy: same-origin"
            + "\r\nContent-Security-Policy: frame-ancestors 'none'; base-uri 'none'; form-action 'none'\r\n"
            + extra + "\r\n");
        stream.Write(response, 0, response.Length);
    }

    private static string Mime(string extension)
    {
        switch (extension)
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "text/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".json": return "application/json";
            case ".txt": return "text/plain; charset=utf-8";
            case ".png": return "image/png";
            case ".webp": return "image/webp";
            case ".svg": return "image/svg+xml";
            case ".ico": return "image/x-icon";
            case ".mp3": return "audio/mpeg";
            case ".glb": return "model/gltf-binary";
            default: return "application/octet-stream";
        }
    }
}
