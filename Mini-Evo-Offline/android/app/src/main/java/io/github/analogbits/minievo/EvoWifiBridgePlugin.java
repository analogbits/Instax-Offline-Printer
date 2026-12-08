package io.github.analogbits.minievo;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Peer-to-Peer 2.4 GHz Wi-Fi Hotspot & Raw Binary TCP Socket Bridge
 * Enables Direct Phone -> Instax Mini Evo 2 wireless socket communication without losing mobile internet.
 */
@CapacitorPlugin(name = "EvoWifiBridge")
public class EvoWifiBridgePlugin extends Plugin {

    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private ConnectivityManager.NetworkCallback activeNetworkCallback = null;
    private volatile Network boundCameraNetwork = null;
    private volatile Socket activeSocket = null;
    private volatile OutputStream socketOut = null;
    private volatile boolean reading = false;

    @PluginMethod
    public void joinHotspot(PluginCall call) {
        final String ssid = call.getString("ssid", "");
        final String password = call.getString("password", "");
        if (ssid == null || ssid.trim().isEmpty()) {
            call.reject("Camera Wi-Fi SSID is required");
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Programmatic WifiNetworkSpecifier requires Android 10+ (join SSID manually in Wi-Fi settings on older Android).");
            return;
        }

        final ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) {
            call.reject("ConnectivityManager unavailable");
            return;
        }

        if (activeNetworkCallback != null) {
            try {
                cm.unregisterNetworkCallback(activeNetworkCallback);
            } catch (Exception ignored) {}
            activeNetworkCallback = null;
        }

        WifiNetworkSpecifier.Builder specBuilder = new WifiNetworkSpecifier.Builder().setSsid(ssid.trim());
        if (password != null && !password.isEmpty()) {
            specBuilder.setWpa2Passphrase(password);
        }

        NetworkRequest request = new NetworkRequest.Builder()
            .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
            .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .setNetworkSpecifier(specBuilder.build())
            .build();

        final boolean[] settled = { false };
        activeNetworkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                boundCameraNetwork = network;
                synchronized (settled) {
                    if (!settled[0]) {
                        settled[0] = true;
                        JSObject ret = new JSObject();
                        ret.put("ssid", ssid);
                        ret.put("bound", true);
                        call.resolve(ret);
                    }
                }
            }

            @Override
            public void onUnavailable() {
                synchronized (settled) {
                    if (!settled[0]) {
                        settled[0] = true;
                        call.reject("Could not join camera Wi-Fi hotspot '" + ssid + "'");
                    }
                }
            }

            @Override
            public void onLost(Network network) {
                if (boundCameraNetwork == network) {
                    boundCameraNetwork = null;
                }
            }
        };

        cm.requestNetwork(request, activeNetworkCallback, 20000);
    }

    @PluginMethod
    public void connectTcp(PluginCall call) {
        final String host = call.getString("host", "192.168.0.251");
        final Integer portObj = call.getInt("port", 8080);
        final int port = portObj != null ? portObj : 8080;

        ioExecutor.execute(() -> {
            closeSocketQuietly();
            try {
                Socket sock = (boundCameraNetwork != null)
                    ? boundCameraNetwork.getSocketFactory().createSocket()
                    : new Socket();
                sock.setTcpNoDelay(true);
                sock.connect(new InetSocketAddress(host, port), 7000);
                activeSocket = sock;
                socketOut = sock.getOutputStream();
                reading = true;
                startReaderLoop(sock.getInputStream());

                JSObject ret = new JSObject();
                ret.put("connected", true);
                ret.put("host", host);
                ret.put("port", port);
                call.resolve(ret);
            } catch (IOException e) {
                call.reject("TCP connect failed (" + host + ":" + port + "): " + e.getMessage());
            }
        });
    }

    private void startReaderLoop(final InputStream in) {
        ioExecutor.execute(() -> {
            byte[] buf = new byte[4096];
            try {
                int n;
                while (reading && (n = in.read(buf)) != -1) {
                    if (n > 0) {
                        JSObject ev = new JSObject();
                        ev.put("hex", bytesToHex(buf, n));
                        notifyListeners("tcpData", ev);
                    }
                }
            } catch (IOException ignored) {
            } finally {
                reading = false;
            }
        });
    }

    @PluginMethod
    public void writeTcp(PluginCall call) {
        final String hex = call.getString("hex", "");
        if (hex == null || hex.isEmpty()) {
            call.reject("Missing hex payload");
            return;
        }
        ioExecutor.execute(() -> {
            OutputStream out = socketOut;
            if (out == null || activeSocket == null || activeSocket.isClosed()) {
                call.reject("TCP socket is not connected");
                return;
            }
            try {
                byte[] payload = hexToBytes(hex);
                out.write(payload);
                out.flush();
                call.resolve();
            } catch (Exception e) {
                call.reject("TCP write failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void disconnectTcp(PluginCall call) {
        ioExecutor.execute(() -> {
            closeSocketQuietly();
            if (activeNetworkCallback != null) {
                ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    try {
                        cm.unregisterNetworkCallback(activeNetworkCallback);
                    } catch (Exception ignored) {}
                }
                activeNetworkCallback = null;
            }
            boundCameraNetwork = null;
            call.resolve();
        });
    }

    private void closeSocketQuietly() {
        reading = false;
        if (activeSocket != null) {
            try {
                activeSocket.close();
            } catch (Exception ignored) {}
            activeSocket = null;
        }
        socketOut = null;
    }

    private static String bytesToHex(byte[] bytes, int len) {
        StringBuilder sb = new StringBuilder(len * 2);
        for (int i = 0; i < len; i++) {
            int v = bytes[i] & 0xFF;
            sb.append(Character.forDigit(v >>> 4, 16));
            sb.append(Character.forDigit(v & 0x0F, 16));
        }
        return sb.toString();
    }

    private static byte[] hexToBytes(String hex) {
        String clean = hex.replaceAll("[^0-9a-fA-F]", "");
        int len = clean.length();
        byte[] out = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            out[i / 2] = (byte) ((Character.digit(clean.charAt(i), 16) << 4)
                + Character.digit(clean.charAt(i + 1), 16));
        }
        return out;
    }
}
