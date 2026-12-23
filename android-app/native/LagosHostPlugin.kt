package com.jaladedev.lagostycoon

// Not yet tried on a device.
import android.content.Intent
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.net.Inet4Address
import java.net.NetworkInterface

@CapacitorPlugin(name = "LagosHost")
class LagosHostPlugin : Plugin() {

  /** { origin: "http://192.168.43.1:8787" }, or {} when the phone has no Wi-Fi or hotspot address. */
  @PluginMethod
  fun status(call: PluginCall) {
    val out = JSObject()
    lanAddress()?.let { out.put("origin", "http://$it:$PORT") }
    call.resolve(out)
  }

  /** Keep the process alive while hosting (shows a notification). */
  @PluginMethod
  fun startService(call: PluginCall) {
    ContextCompat.startForegroundService(context, Intent(context, HostService::class.java))
    call.resolve()
  }

  @PluginMethod
  fun stopService(call: PluginCall) {
    context.stopService(Intent(context, HostService::class.java))
    call.resolve()
  }

  companion object {
    const val PORT = 8787

    /**
     * The address other phones reach this one on. Hotspot interfaces are named differently by maker
     * (ap0, swlan0, wlan1, wlan0), so take every up, non-loopback private IPv4 and prefer hotspot names.
     */
    fun lanAddress(): String? {
      val found = mutableListOf<Pair<String, String>>()
      val ifaces = NetworkInterface.getNetworkInterfaces() ?: return null
      for (nif in ifaces) {
        if (!nif.isUp || nif.isLoopback) continue
        for (addr in nif.inetAddresses) {
          if (addr is Inet4Address && addr.isSiteLocalAddress) found += nif.name to addr.hostAddress!!
        }
      }
      fun rank(name: String) = when {
        name.startsWith("ap") || name.startsWith("swlan") -> 0
        name.startsWith("wlan") -> 1
        else -> 2
      }
      return found.minByOrNull { rank(it.first) }?.second
    }
  }
}
