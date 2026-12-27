package com.jaladedev.dicencards;

// Not yet tried on a device. Registers the LagosHost plugin, asks for the notification permission (Android 13+),
// and starts the foreground service that keeps the room alive.
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private static final int NOTIFY = 7001;

  /** The address other phones can reach this one on, as it is right now. Empty without Wi-Fi or a hotspot. */
  public static class HostAddress {
    @JavascriptInterface
    public String origin() {
      try {
        String ip = LagosHostPlugin.Companion.lanAddress();
        return ip == null ? "" : "http://" + ip + ":" + LagosHostPlugin.PORT;
      } catch (Exception e) {
        return "";
      }
    }
  }

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(LagosHostPlugin.class);
    super.onCreate(savedInstanceState);
    // The game pages come from the phone's own server, where the Capacitor plugins are not there to ask. This is.
    getBridge().getWebView().addJavascriptInterface(new HostAddress(), "DiceNCardsHost");
    // The service runs either way; without the permission its notification is just hidden, so ask once and carry on.
    if (Build.VERSION.SDK_INT >= 33
        && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
      ActivityCompat.requestPermissions(this, new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTIFY);
    }
    ContextCompat.startForegroundService(this, new Intent(this, HostService.class));
  }
}
