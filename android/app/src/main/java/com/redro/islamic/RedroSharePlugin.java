package com.redro.islamic;

import android.content.Intent;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RedroShare")
public class RedroSharePlugin extends Plugin {
    @PluginMethod
    public void share(PluginCall call) {
        String title = call.getString("title");
        String message = call.getString("message");
        String url = call.getString("url");

        if (url == null || !url.startsWith("https://")) {
            call.reject("A trusted HTTPS share URL is required");
            return;
        }

        StringBuilder payload = new StringBuilder();
        if (message != null && !message.trim().isEmpty()) {
            payload.append(message.trim()).append("\n");
        }
        payload.append(url);

        getActivity().runOnUiThread(() -> {
            try {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, payload.toString());
                Intent chooser = Intent.createChooser(send,
                    title == null || title.trim().isEmpty() ? "مشاركة Redro Islamic" : title);
                getActivity().startActivity(chooser);
                call.resolve();
            } catch (Exception error) {
                call.reject("Unable to open Android share sheet", error);
            }
        });
    }
}
