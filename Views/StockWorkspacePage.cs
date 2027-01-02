using System.Text.Json;
using SiteSyncTracker.Services;
using SiteSyncTracker.Workspace;
#if ANDROID
using Android.Nfc;
#endif

namespace SiteSyncTracker.Views;

public sealed class StockWorkspacePage : ContentPage
{
    private readonly HybridWebView _web;
    private readonly Lazy<WorkspaceStore> _store;
    private Task<WorkspaceDocument>? _initialLoad;
    private Task<WorkspaceDocument> ReadStockAsync() =>
        Task.Run(() => _store.Value.LoadAsync());
#if ANDROID
    private NfcAdapter? _nfc;
    private NfcReader? _reader;
#endif
    public StockWorkspacePage()
    {
        Title="SiteSync Tracker";
        var services=IPlatformApplication.Current!.Services;
        _store=new Lazy<WorkspaceStore>(() => new WorkspaceStore(services.GetRequiredService<InventoryService>()));
        // Overlap SQLite and legacy inventory validation with WebView initialization.
        _initialLoad=ReadStockAsync();
        _web=new HybridWebView {HybridRoot="InventoryUi",DefaultFile="maui.html"};
        _web.RawMessageReceived+=OnRequest;
        BackgroundColor=Color.FromArgb("#101819");
        Content=new Grid { SafeAreaEdges=Microsoft.Maui.SafeAreaEdges.All, Children={ _web } };
    }
    private async void OnRequest(object? sender,HybridWebViewRawMessageReceivedEventArgs args)
    {
        string? id=null;
        try
        {
            using var json=JsonDocument.Parse(args.Message);
            var root=json.RootElement;id=root.GetProperty("id").GetString();
            var action=root.GetProperty("action").GetString();
            if (action=="dashboardReady")
            {
#if ANDROID
                MainThread.BeginInvokeOnMainThread(() => Platform.CurrentActivity?.ReportFullyDrawn());
#endif
                return;
            }
            object? result=action switch
            {
                "pageSpeed"=>await MainThread.InvokeOnMainThreadAsync(OpenPageSpeedAsync),
                "directions"=>await MainThread.InvokeOnMainThreadAsync(async ()=>{
                    var link=new Uri(root.GetProperty("payload").GetString()!);
                    if(link.Scheme!="https" || link.Host!="www.google.com" || link.AbsolutePath!="/maps/dir/") throw new ArgumentException("Invalid directions.");
                    return await Launcher.Default.OpenAsync(link);
                }),
                "network"=>Wireless.Network(),
                "ble"=>await MainThread.InvokeOnMainThreadAsync(Wireless.Scan),
                "tools"=>await MainThread.InvokeOnMainThreadAsync(OpenToolsAsync),
                "cloud"=>await CloudAsync(root.GetProperty("payload")),
                "load"=>await (Interlocked.Exchange(ref _initialLoad, null) ?? ReadStockAsync()),
                "save"=>await _store.Value.SaveAsync(root.GetProperty("payload").Deserialize<WorkspaceDocument>(WorkspaceRules.Json)!),
                "location"=>await MainThread.InvokeOnMainThreadAsync(LocationAsync),
                "import"=>await MainThread.InvokeOnMainThreadAsync(ImportAsync),
                "export"=>await ExportAsync(root.GetProperty("payload")),
                "scan"=>await MainThread.InvokeOnMainThreadAsync(ScanAsync),
                "nfc"=>await MainThread.InvokeOnMainThreadAsync(NfcAsync),
                _=>throw new ArgumentException("Unsupported device action.")
            };
            await ReplyAsync(new {id,value=result});
        }
        catch(Exception e)
        {
            // A destroyed WebView cannot receive replies during rotation or shutdown.
            try { if (id != null && _web.Handler != null) await ReplyAsync(new {id,error=e.Message}); }
            catch (Exception replyError) { System.Diagnostics.Trace.WriteLine(replyError.GetType().Name); }
        }
    }
    private static async Task<bool> OpenPageSpeedAsync()
    {
#if WINDOWS
        var report = new Uri("https://pagespeed.web.dev/analysis/https-www-beta-tech-sync-cloud/4cc3glce088edqsdw13f41?hl=en_GB&form_factor=desktop");
#else
        var report = new Uri("https://pagespeed.web.dev/analysis/https-app-beta-tech-sync-cloud/c51yviu0q9yxv1c9tj717o?hl=en_GB&form_factor=mobile");
#endif
        if (!await Microsoft.Maui.ApplicationModel.Browser.Default.OpenAsync(report, BrowserLaunchMode.External))
            throw new InvalidOperationException("Could not open the PageSpeed report. Check your default browser.");
        return true;
    }

    private static readonly HttpClient Cloud = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseCookies = false
    }) { BaseAddress = new Uri("https://app.beta-tech-sync.cloud"), Timeout = TimeSpan.FromSeconds(60) };

    private static async Task<object> CloudAsync(JsonElement input)
    {
        var operation = input.GetProperty("operation").GetString();
        string RoutePath(){
            var day=DateOnly.ParseExact(input.GetProperty("day").GetString()!,"yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture);
            return "/api/routes/"+day.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture);
        }
        using var message = operation switch
        {
            "login" => new HttpRequestMessage(HttpMethod.Post, "/login"),
            "route" => new HttpRequestMessage(HttpMethod.Get, RoutePath()),
            "saveRoute" => new HttpRequestMessage(HttpMethod.Put, RoutePath()),
            "load" => new HttpRequestMessage(HttpMethod.Get, "/api/workspace"),
            "save" => new HttpRequestMessage(HttpMethod.Put, "/api/workspace"),
            _ => throw new ArgumentException("Unknown workspace request.")
        };
        if (operation != "login")
            message.Headers.Authorization = new("Bearer", input.GetProperty("token").GetString());
        if (operation != "load" && operation != "route")
            message.Content = new StringContent(input.GetProperty("body").GetRawText(), System.Text.Encoding.UTF8, "application/json");
        using var response = await Cloud.SendAsync(message);
        var status = (int)response.StatusCode;
        if (status != 200) return new { status };
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        if (operation == "login") return new { status, data = new { accessToken = json.RootElement.GetProperty("accessToken").GetString() } };
        return new { status, data = json.RootElement.Clone() };
    }

    private async Task<bool> OpenToolsAsync()
    {
        var page=new MainPage();
        await Navigation.PushAsync(page);
        await page.ShowManagerAsync();
        return true;
    }

    private async Task ReplyAsync(object response)
    {
        var json=await Task.Run(() => JsonSerializer.Serialize(response,WorkspaceRules.Json));
        await MainThread.InvokeOnMainThreadAsync(async () =>
            await _web.EvaluateJavaScriptAsync("window.stockNativeResult("+json+");"));
    }
    private static async Task<Coordinates> LocationAsync()
    {
        var location=await Geolocation.Default.GetLocationAsync(new GeolocationRequest(GeolocationAccuracy.High,TimeSpan.FromSeconds(20)))
            ??throw new InvalidOperationException("Location unavailable; enter the site manually.");
        return new Coordinates {Latitude=location.Latitude,Longitude=location.Longitude,Accuracy=location.Accuracy??0};
    }
    private static async Task<string?> ImportAsync()
    {
        var file=await FilePicker.Default.PickAsync(new PickOptions {PickerTitle="Choose SiteSync CSV or JSON"});
        if(file is null)return null;
        await using var stream=await file.OpenReadAsync();
        using var memory=new MemoryStream();
        var buffer=new byte[8192];int read;
        while((read=await stream.ReadAsync(buffer))>0){if(memory.Length+read>20_000_000)throw new ArgumentException("File exceeds 20 MB.");await memory.WriteAsync(buffer.AsMemory(0,read));}
        return System.Text.Encoding.UTF8.GetString(memory.ToArray());
    }
    private static async Task<bool> ExportAsync(JsonElement request)
    {
        var name=Path.GetFileName(request.GetProperty("name").GetString()!);
        if(!name.EndsWith(".json")&&!name.EndsWith(".csv")&&!name.EndsWith(".html"))throw new ArgumentException("Unsupported export type.");
        var contents=request.GetProperty("contents").GetString()!;
        if(contents.Length>20_000_000)throw new ArgumentException("Export exceeds 20 MB.");
        var directory=Path.Combine(FileSystem.CacheDirectory,"stock-exports");Directory.CreateDirectory(directory);
        var path=Path.Combine(directory,name);await File.WriteAllTextAsync(path,contents);
        await MainThread.InvokeOnMainThreadAsync(() => Share.Default.RequestAsync(new ShareFileRequest {Title="Save or share SiteSync file",File=new ShareFile(path,request.GetProperty("type").GetString())}));
        return true;
    }
    private async Task<string> ScanAsync()
    {
#if ANDROID
        if(await Permissions.RequestAsync<Permissions.Camera>()!=PermissionStatus.Granted)throw new InvalidOperationException("Camera permission was not granted. Enter the code instead.");
        var page=new BarcodeScanPage();
        await Navigation.PushModalAsync(new NavigationPage(page));
        return await page.Result;
#else
        return await DisplayPromptAsync("Scan item","Use your USB/Bluetooth reader or enter the QR/barcode value.","Use code","Cancel")
            ??throw new OperationCanceledException("Scan cancelled.");
#endif
    }
    private async Task<string> NfcAsync()
    {
#if ANDROID
        _nfc=NfcAdapter.GetDefaultAdapter(Android.App.Application.Context);
        if(_nfc is null||!_nfc.IsEnabled)throw new InvalidOperationException("NFC is unavailable or switched off on this device.");
        var completion=new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        _reader=new NfcReader(completion);
        _nfc.EnableReaderMode(Platform.CurrentActivity!,_reader,
            NfcReaderFlags.NfcA|NfcReaderFlags.NfcB|NfcReaderFlags.NfcF|NfcReaderFlags.NfcV|NfcReaderFlags.SkipNdefCheck,null);
        try{return await completion.Task.WaitAsync(TimeSpan.FromSeconds(30));}
        finally{_nfc.DisableReaderMode(Platform.CurrentActivity!);_reader.Dispose();_reader=null;}
#else
        throw new InvalidOperationException("Use an external NFC/RFID reader in keyboard mode on Windows.");
#endif
    }
    protected override void OnDisappearing()
    {
#if ANDROID
        if(_nfc is not null&&_reader is not null)_nfc.DisableReaderMode(Platform.CurrentActivity!);
#endif
        base.OnDisappearing();
    }
#if ANDROID
    private sealed class NfcReader(TaskCompletionSource<string> completion):Java.Lang.Object,NfcAdapter.IReaderCallback
    {
        public void OnTagDiscovered(Tag? tag)
        {
            var id=tag?.GetId();if(id is {Length:>0})completion.TrySetResult(Convert.ToHexString(id));
        }
    }
#endif
}
