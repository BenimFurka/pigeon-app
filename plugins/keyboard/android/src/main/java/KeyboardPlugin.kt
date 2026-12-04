package com.furka.pigeon_app.keyboard

import android.app.Activity
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import app.tauri.annotation.Command
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

class KeyboardPlugin(private val activity: Activity) : Plugin(activity) {

    private var webView: WebView? = null
    private var imeHeightCss = 0f

    override fun load(webView: WebView) {
        this.webView = webView
        val decorView = activity.window.decorView
        ViewCompat.setOnApplyWindowInsetsListener(decorView) { _, insets ->
            val imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            val density = webView.resources.displayMetrics.density
            imeHeightCss = if (density > 0f) imeBottom / density else imeBottom.toFloat()
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('pigeon:ime-inset',{detail:{height:${imeHeightCss}}}))",
                null
            )
            insets
        }
        ViewCompat.requestApplyInsets(decorView)
    }

    override fun onDestroy(activity: AppCompatActivity) {
        ViewCompat.setOnApplyWindowInsetsListener(activity.window.decorView, null)
        webView = null
        imeHeightCss = 0f
    }

    @Command
    fun getKeyboardHeight(invoke: Invoke) {
        val result = JSObject()
        result.put("height", imeHeightCss)
        invoke.resolve(result)
    }
}
