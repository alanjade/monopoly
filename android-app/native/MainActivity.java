package com.jaladedev.lagostycoon;

// NOT BUILT OR TESTED. Registers the LagosHost plugin and starts the foreground service.
import android.content.Intent;
import android.os.Bundle;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(LagosHostPlugin.class);
    super.onCreate(savedInstanceState);
    ContextCompat.startForegroundService(this, new Intent(this, HostService.class));
  }
}
