package pt.sergio.simulador;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.util.Base64;
import android.webkit.*;
import android.widget.EditText;
import android.widget.Toast;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Mostra a página do simulador. A app só lê a casa (GET à Casa 3D, quando se pede). As «Luzes reais» são da página (src/ha.js), depois de se entrar no Home Assistant. */
public class Casa extends Activity {
    static final String SITIO = "https://simulador.invalid/", CASA3D = "http://192.168.1.104:6082/api/casa3d?lista=1";
    static final int LIMITE = 8 << 20;
    private WebView w;
    private ValueCallback<Uri[]> escolha;
    private byte[] porGuardar;
    private String pendente;
    private volatile String ha = "";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        w = new WebView(this);
        w.setBackgroundColor(Color.rgb(12, 17, 24));
        setContentView(w);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(true); s.setTextZoom(100);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); // o Home Assistant da casa fala http; qualquer outra morada recebe 404 em baixo
        ha = getPreferences(MODE_PRIVATE).getString("ha", "");
        w.addJavascriptInterface(new App(), "APP");
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { String u = r.getUrl().toString(); return !(u.equals(SITIO) || u.startsWith(SITIO + "?") || doHA(r.getUrl())); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                try {
                    if (u.equals(SITIO) || u.startsWith(SITIO + "?")) return resposta("text/html", 200, getAssets().open("simulador.html"));
                    if (u.equals(SITIO + "real") && "GET".equals(r.getMethod())) return real();
                    if (doHA(r.getUrl()) || u.startsWith("blob:") || u.startsWith("data:")) return null;
                } catch (IOException e) { return erro("Não consegui abrir."); }
                return resposta("text/plain", 404, new ByteArrayInputStream(new byte[0]));
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> c, FileChooserParams p) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = c;
                String[] a = p.getAcceptTypes(); boolean foto = a != null && a.length > 0 && a[0].startsWith("image/");
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(foto ? "image/*" : "*/*"), 1); return true; }
                catch (Exception e) { escolha = null; return false; }
            }
        });
        recebe(getIntent());
        w.loadUrl(SITIO);
    }

    /** A morada do Home Assistant que a pessoa escreveu: a única, além da própria página, que se pode abrir. */
    private boolean doHA(Uri u) { return !ha.isEmpty() && ha.equals(u.getScheme() + "://" + u.getEncodedAuthority()); }

    static WebResourceResponse resposta(String tipo, int n, InputStream i) {
        return new WebResourceResponse(tipo, "utf-8", n, n == 200 ? "OK" : "Erro", Collections.singletonMap("Cache-Control", "no-store"), i);
    }
    static WebResourceResponse erro(String t) { return resposta("application/json", 502, new ByteArrayInputStream(("{\"erro\":\"" + t + "\"}").getBytes(StandardCharsets.UTF_8))); }

    static byte[] tudo(InputStream i) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
        while ((n = i.read(b)) > 0) { o.write(b, 0, n); if (o.size() > LIMITE) throw new IOException("grande demais"); }
        return o.toByteArray();
    }

    private WebResourceResponse real() {
        String k = getPreferences(MODE_PRIVATE).getString("chave", "");
        if (k.isEmpty()) return erro("Falta a chave. Toca em «Chave para ler a casa».");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(CASA3D).openConnection();
            c.setRequestMethod("GET"); c.setInstanceFollowRedirects(false); c.setConnectTimeout(6000); c.setReadTimeout(12000); c.setRequestProperty("X-Planta", k);
            int n = c.getResponseCode();
            if (n == 401 || n == 403) return erro("A Casa 3D não aceitou a chave.");
            if (n != 200) return erro("A Casa 3D respondeu " + n + ".");
            try (InputStream i = c.getInputStream()) { return resposta("application/json", 200, new ByteArrayInputStream(tudo(i))); }
        } catch (IOException e) { return erro("Não cheguei à Casa 3D. O telemóvel está no Wi-Fi de casa e a torre ligada?"); }
        finally { if (c != null) c.disconnect(); }
    }

    private void recebe(Intent i) {
        if (i == null || !Intent.ACTION_VIEW.equals(i.getAction()) || i.getData() == null) return;
        try (InputStream f = getContentResolver().openInputStream(i.getData())) { synchronized (this) { pendente = new String(tudo(f), StandardCharsets.UTF_8); } }
        catch (Exception e) { Toast.makeText(this, "Não consegui abrir o ficheiro.", Toast.LENGTH_LONG).show(); }
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); recebe(i); w.evaluateJavascript("window.SIM&&SIM.recebe()", null); }

    @Override protected void onActivityResult(int q, int r, Intent d) {
        Uri u = r == RESULT_OK && d != null ? d.getData() : null;
        if (q == 1 && escolha != null) { escolha.onReceiveValue(u == null ? null : new Uri[]{u}); escolha = null; }
        if (q == 2 && porGuardar != null) {
            if (u != null) try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(porGuardar); Toast.makeText(this, "Guardado.", Toast.LENGTH_SHORT).show(); }
            catch (Exception e) { Toast.makeText(this, "Não consegui guardar.", Toast.LENGTH_LONG).show(); }
            porGuardar = null;
        }
    }
    @Override public void onBackPressed() { if (w.getUrl() != null && !w.getUrl().startsWith(SITIO)) { w.loadUrl(SITIO); return; } w.evaluateJavascript("!!(window.SIM&&SIM.voltar())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); }
    @Override protected void onPause() { super.onPause(); w.onPause(); }
    @Override protected void onResume() { super.onResume(); w.onResume(); }

    class App {
        @JavascriptInterface public void casaHA(String base) { Uri u = Uri.parse(base); if (!"http".equals(u.getScheme()) && !"https".equals(u.getScheme())) return; ha = u.getScheme() + "://" + u.getEncodedAuthority(); getPreferences(MODE_PRIVATE).edit().putString("ha", ha).apply(); }
        @JavascriptInterface public String pendente() { synchronized (Casa.this) { String t = pendente; pendente = null; return t; } }
        @JavascriptInterface public void guarda(String nome, String b64) {
            byte[] b = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(() -> { porGuardar = b; startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(nome.endsWith(".png") ? "image/png" : "application/json").putExtra(Intent.EXTRA_TITLE, nome), 2); });
        }
        @JavascriptInterface public void chave() {
            runOnUiThread(() -> {
                EditText e = new EditText(Casa.this); e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
                new AlertDialog.Builder(Casa.this).setTitle("Chave da Casa 3D").setMessage("Só serve para ler. Está na torre, no ficheiro casa3d-token.json. Fica guardada só neste telemóvel.").setView(e)
                    .setPositiveButton("Guardar", (d, n) -> getPreferences(MODE_PRIVATE).edit().putString("chave", e.getText().toString().trim()).apply())
                    .setNegativeButton("Cancelar", null).show();
            });
        }
    }
}
