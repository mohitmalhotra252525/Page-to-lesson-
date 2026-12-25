package ai.pagepal.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Gives the camera app temporary access to one app-private capture file per granted URI. */
public final class CaptureProvider extends ContentProvider {
    @Override public boolean onCreate(){return true;}
    private File photo(Uri uri) throws FileNotFoundException {
        if(uri.getPathSegments().size()!=1 || uri.getLastPathSegment()==null || !uri.getLastPathSegment().matches("pagepal-[0-9]+\\.jpg"))throw new FileNotFoundException();
        File file=new File(new File(getContext().getCacheDir(),"camera"),uri.getLastPathSegment());
        if(!file.isFile())throw new FileNotFoundException();
        return file;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        if(!mode.matches("r|w|wt|rw|rwt"))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(photo(uri),ParcelFileDescriptor.parseMode(mode));
    }
    @Override public String getType(Uri uri){return "image/jpeg";}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
        try {
            File file=photo(uri);String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
            MatrixCursor cursor=new MatrixCursor(columns,1);MatrixCursor.RowBuilder row=cursor.newRow();
            for(String col:columns)row.add(OpenableColumns.DISPLAY_NAME.equals(col)?file.getName():OpenableColumns.SIZE.equals(col)?file.length():null);
            return cursor;
        } catch(FileNotFoundException e){return null;}
    }
    @Override public Uri insert(Uri uri,ContentValues value){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String filter,String[] args){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues value,String filter,String[] args){throw new UnsupportedOperationException();}
}
