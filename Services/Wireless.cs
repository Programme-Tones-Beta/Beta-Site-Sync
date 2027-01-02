using System.Collections.Concurrent;
#if ANDROID
using Android.Bluetooth;
using Android.Bluetooth.LE;
#endif
namespace SiteSyncTracker.Services;

internal static class Wireless
{
    internal static string Network()
    {
        var c = Connectivity.Current;
        var names = c.ConnectionProfiles.Select(p => p == ConnectionProfile.WiFi ? "Wi-Fi" : p.ToString());
        return string.Join(" / ", names.DefaultIfEmpty("No connection")) + " · Network access: " + c.NetworkAccess;
    }
#if ANDROID
    public sealed class Nearby : Permissions.BasePlatformPermission
    {
        public override (string androidPermission, bool isRuntime)[] RequiredPermissions =>
            [("android.permission.BLUETOOTH_SCAN",true),("android.permission.BLUETOOTH_CONNECT",true)];
    }
    sealed class Listener : ScanCallback
    {
        public readonly ConcurrentDictionary<string,int> Signals = new();
        public ScanFailure? Error;
        public override void OnScanFailed(ScanFailure errorCode) => Error=errorCode;
        public override void OnScanResult(ScanCallbackType callbackType, ScanResult? result)
        {
            if(result?.Device?.Address is string id) Signals[id]=result.Rssi;
        }
    }
#endif
    static int running;
    public static async Task<Dictionary<string,int>> Scan()
    {
        if(Interlocked.Exchange(ref running,1)!=0) throw new InvalidOperationException("Scan already running.");
        try
        {
#if ANDROID
            var permission = OperatingSystem.IsAndroidVersionAtLeast(31)
                ? await Permissions.RequestAsync<Nearby>()
                : await Permissions.RequestAsync<Permissions.LocationWhenInUse>();
            if(permission!=PermissionStatus.Granted) throw new InvalidOperationException("Scan permission declined. Check Tracker permissions in Settings.");
            var manager=(BluetoothManager?)Platform.CurrentActivity?.GetSystemService(Android.Content.Context.BluetoothService);
            var scanner=manager?.Adapter?.BluetoothLeScanner ?? throw new InvalidOperationException("Turn on Bluetooth and retry.");
            var listener=new Listener();
            scanner.StartScan(listener);
            try { await Task.Delay(8000); }
            finally { scanner.StopScan(listener); }
            if(listener.Error!=null) throw new InvalidOperationException("Bluetooth scan failed: "+listener.Error);
            return new(listener.Signals);
#elif WINDOWS
            var signals=new ConcurrentDictionary<string,int>();
            var watcher=new Windows.Devices.Bluetooth.Advertisement.BluetoothLEAdvertisementWatcher();
            watcher.Received+=(_,a)=>signals[a.BluetoothAddress.ToString("X12")]=a.RawSignalStrengthInDBm;
            watcher.Start();
            try {
                await Task.Delay(8000);
                if(watcher.Status!=Windows.Devices.Bluetooth.Advertisement.BluetoothLEAdvertisementWatcherStatus.Started)
                    throw new InvalidOperationException("Bluetooth unavailable. Check your adapter and permissions.");
            } finally { watcher.Stop(); }
            return new(signals);
#else
            throw new NotSupportedException("Use Tracker on Android or Windows for Bluetooth.");
#endif
        }
        finally { Interlocked.Exchange(ref running,0); }
    }
}
