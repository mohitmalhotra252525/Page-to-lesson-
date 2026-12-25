package ai.pagepal.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final int PICK = 101, CAMERA = 102, SAVE = 103;
    private String origin;
    private WebView web;
    private LinearLayout root;
    private TextView placeholder;
    private ValueCallback<Uri[]> fileResult;
    private Uri cameraUri;
    private File cameraFile;
    private byte[] pendingExport;
    private WebMessagePort outbound;
    private final ArrayList<File> captures = new ArrayList<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        origin = normalize(getPreferences(MODE_PRIVATE).getString("origin", ""));
        root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(252,250,247));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v,insets) -> {
                android.graphics.Insets bounds = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(bounds.left,bounds.top,bounds.right,bounds.bottom); return insets;
            });
        }
        LinearLayout bar=new LinearLayout(this); bar.setGravity(Gravity.CENTER_VERTICAL); bar.setPadding(dp(14),0,dp(8),0);
        TextView brand=new TextView(this); brand.setText("Page to Lesson"); brand.setTextSize(18); brand.setTypeface(Typeface.DEFAULT,Typeface.BOLD); brand.setTextColor(0xff2e2146);
        bar.addView(brand,new LinearLayout.LayoutParams(0,dp(40),1)); brand.setGravity(Gravity.CENTER_VERTICAL);
        Button settings=new Button(this,null,android.R.attr.borderlessButtonStyle); settings.setText("Server"); settings.setOnClickListener(v->configure());
        bar.addView(settings,new LinearLayout.LayoutParams(dp(80),dp(44))); root.addView(bar);
        setContentView(root);
        cleanupOldCaptures();
        if (origin == null) showSetup(); else openWeb();
    }

    private int dp(int unit) { return Math.round(unit*getResources().getDisplayMetrics().density); }
    private static String normalize(String input) {
        try {
            URI uri=new URI(input.trim());
            String path=uri.getRawPath();
            if(!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost()==null || uri.getRawUserInfo()!=null || uri.getRawQuery()!=null || uri.getRawFragment()!=null || (!path.isEmpty() && !path.equals("/")) || uri.getPort()==0 || uri.getPort()>65535) return null;
            return "https://"+uri.getHost().toLowerCase(Locale.ROOT)+(uri.getPort()==-1 || uri.getPort()==443?"":":"+uri.getPort());
        } catch (Exception e) { return null; }
    }
    private boolean trusted(Uri uri) {
        return origin!=null && uri!=null && "https".equalsIgnoreCase(uri.getScheme()) && uri.getEncodedUserInfo()==null && origin.equals(normalize(uri.getScheme()+"://"+uri.getEncodedAuthority()));
    }
    private void showSetup() {
        placeholder=new TextView(this); placeholder.setText("Connect to Page to Lesson\n\nTap Server and enter the HTTPS address of your Page to Lesson backend. Your AI keys stay on the server.");
        placeholder.setPadding(dp(26),dp(35),dp(26),0); placeholder.setTextSize(17); root.addView(placeholder);
    }
    private void configure() {
        EditText field=new EditText(this); field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);field.setHint("https://your-learning-app-host");field.setSingleLine(true);
        if(origin!=null)field.setText(origin);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Page to Lesson server").setMessage("Use your trusted Page to Lesson HTTPS origin. Changing servers clears the current session.").setView(field).setPositiveButton("Connect",null).setNegativeButton("Cancel",null).create();
        dialog.setOnShowListener(ignored->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String next=normalize(field.getText().toString());
            if(next==null){ field.setError("Enter an HTTPS server address with no page path."); return; }
            if(!next.equals(origin) || web==null){ origin=next;getPreferences(MODE_PRIVATE).edit().putString("origin",origin).apply();openWeb(); }
            dialog.dismiss();
        })); dialog.show();
    }
    private void openWeb() {
        if(placeholder!=null){root.removeView(placeholder);placeholder=null;}
        closeChannel();
        if(web!=null){root.removeView(web);web.destroy();}
        clearCaptures();
        web=new WebView(this);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){closeChannel();}
            @Override public void onPageFinished(WebView v,String url){
                if(!trusted(Uri.parse(url)) || v!=web)return;
                closeChannel();
                final String boundOrigin=origin;
                WebMessagePort[] channel=v.createWebMessageChannel(); outbound=channel[0];
                outbound.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    @Override public void onMessage(WebMessagePort port,WebMessage value){
                        if(port==outbound && boundOrigin.equals(origin) && v.getUrl()!=null && trusted(Uri.parse(v.getUrl()))) savePrompt(value.getData());
                    }
                });
                v.postWebMessage(new WebMessage("pagepal-export-port",new WebMessagePort[]{channel[1]}),Uri.parse(boundOrigin));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){return !trusted(r.getUrl());}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r){
                String scheme=r.getUrl().getScheme();
                if(("http".equalsIgnoreCase(scheme)||"https".equalsIgnoreCase(scheme))&&!trusted(r.getUrl())) return new WebResourceResponse("text/plain","UTF-8",403,"Blocked origin",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
                return null;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if(!trusted(Uri.parse(v.getUrl()==null?"":v.getUrl()))) { cb.onReceiveValue(null);return true; }
                completeFile(null);
                fileResult=cb;
                boolean json=false;
                for(String accept:params.getAcceptTypes())if("application/json".equalsIgnoreCase(accept) || ".json".equalsIgnoreCase(accept))json=true;
                if(!json && params.isCaptureEnabled() && takePhoto())return true;
                try {
                    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);pick.addCategory(Intent.CATEGORY_OPENABLE);pick.setType(json?"application/*":"image/*");
                    if(json)pick.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});
                    pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                    startActivityForResult(pick,PICK);
                } catch(Exception e) { completeFile(null); toast("No image picker is available."); }
                return true;
            }
        });
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
        web.loadUrl(origin+"/");
    }
    private boolean takePhoto() {
        try {
            File dir=new File(getCacheDir(),"camera"); if(!dir.exists()&&!dir.mkdirs())return false;
            cameraFile=File.createTempFile("pagepal-",".jpg",dir);
            cameraUri=Uri.parse("content://"+getPackageName()+".capture/"+cameraFile.getName());
            Intent intent=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);intent.putExtra(MediaStore.EXTRA_OUTPUT,cameraUri);
            intent.setClipData(ClipData.newRawUri("Photo",cameraUri)); intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            startActivityForResult(intent,CAMERA);return true;
        } catch(Exception e){incompleteCapture();return false;}
    }
    private void cleanupOldCaptures(){
        File[] files=new File(getCacheDir(),"camera").listFiles(); if(files!=null)for(File file:files)if(System.currentTimeMillis()-file.lastModified()>3600000L)file.delete();
    }
    private void incompleteCapture(){if(cameraFile!=null)cameraFile.delete();cameraFile=null;cameraUri=null;}
    private void completeFile(Uri[] uris){ValueCallback<Uri[]> cb=fileResult;fileResult=null;if(cb!=null)cb.onReceiveValue(uris);}
    private void savePrompt(String data){
        if(data==null || data.length()>1500000 || pendingExport!=null)return;
        try {
            JSONObject message=new JSONObject(data); String filename=message.getString("filename");
            if(!"pagepal-understanding.json".equals(filename) && !"pagepal-lesson-plan.json".equals(filename) && !"pagepal-learning-report.json".equals(filename))return;
            String json=message.getString("json"); new JSONObject(json);
            pendingExport=json.getBytes(StandardCharsets.UTF_8);
            Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("application/json");intent.putExtra(Intent.EXTRA_TITLE,filename);startActivityForResult(intent,SAVE);
        } catch(Exception e){pendingExport=null;toast("Could not open the save dialog.");}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK){
            Uri[] picked=WebChromeClient.FileChooserParams.parseResult(result,data);
            if(picked!=null){if(picked.length>4){toast("Choose up to four photos.");picked=null;}else for(Uri uri:picked)if(uri==null||!"content".equals(uri.getScheme())){picked=null;break;}}
            completeFile(picked);
        } else if(request==CAMERA){
            if(cameraUri!=null)revokeUriPermission(cameraUri,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if(result==RESULT_OK && cameraFile!=null && cameraFile.length()>0){captures.add(cameraFile);completeFile(new Uri[]{cameraUri});cameraUri=null;cameraFile=null;}
            else {completeFile(null);incompleteCapture();}
        } else if(request==SAVE){
            if(result==RESULT_OK && pendingExport!=null && data!=null && data.getData()!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"w")){
                    if(out==null)throw new IllegalStateException();out.write(pendingExport);toast("Saved.");
                } catch(Exception e){toast("Could not save the file.");}
            }
            pendingExport=null;
        }
    }
    private void closeChannel(){if(outbound!=null){outbound.close();outbound=null;}}
    private void clearCaptures(){for(File file:captures)file.delete();captures.clear();}
    private void toast(String text){Toast.makeText(this,text,Toast.LENGTH_SHORT).show();}
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onDestroy(){completeFile(null);closeChannel();clearCaptures();incompleteCapture();if(web!=null){root.removeView(web);web.destroy();}super.onDestroy();}
}
