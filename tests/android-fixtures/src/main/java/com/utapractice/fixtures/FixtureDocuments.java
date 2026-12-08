package com.utapractice.fixtures;

import android.database.Cursor;
import android.database.MatrixCursor;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract.Document;
import android.provider.DocumentsContract.Root;
import android.provider.DocumentsProvider;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Read-only, generated fixtures, installed separately from the production app. */
public final class FixtureDocuments extends DocumentsProvider {
    private static final String[] NAMES = {"01-valid.wav", "02-empty.wav", "03-bom.json", "04-lyrics.lrc"};
    private static final String[] DOC_COLUMNS = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME,
        Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_FLAGS, Document.COLUMN_LAST_MODIFIED};

    @Override public boolean onCreate() {
        try {
            // Eight seconds of quiet A4, PCM mono, with a standard 44-byte WAV header.
            byte[] wav = new byte[44 + 8000 * 2 * 8];
            putText(wav, 0, "RIFF"); putInt(wav, 4, wav.length - 8); putText(wav, 8, "WAVEfmt ");
            putInt(wav, 16, 16); putShort(wav, 20, 1); putShort(wav, 22, 1);
            putInt(wav, 24, 8000); putInt(wav, 28, 16000); putShort(wav, 32, 2); putShort(wav, 34, 16);
            putText(wav, 36, "data"); putInt(wav, 40, wav.length - 44);
            for (int i = 0; i < 64000; i++) putShort(wav, 44 + i * 2, (int)(Math.sin(i * 2 * Math.PI * 440 / 8000) * 700));
            write(NAMES[0], wav); write(NAMES[1], new byte[0]);
            write(NAMES[2], "\ufeff[{\"time\":0,\"original_html\":\"<ruby>歌<rt>うた</rt></ruby>\",\"translation\":\"BOM 验收\"},{\"time\":3,\"original_html\":\"君の声\"}]".getBytes(StandardCharsets.UTF_8));
            write(NAMES[3], "[00:00.000]文件导入验收\n[00:03.000]第二句歌词\n".getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (IOException e) { throw new IllegalStateException("Cannot create import fixtures", e); }
    }
    private void write(String name, byte[] content) throws IOException {
        try (FileOutputStream out = new FileOutputStream(new File(getContext().getFilesDir(), name))) { out.write(content); }
    }
    private static void putText(byte[] data, int offset, String text) { byte[] bytes=text.getBytes(StandardCharsets.US_ASCII); System.arraycopy(bytes,0,data,offset,bytes.length); }
    private static void putShort(byte[] data, int offset, int value) { data[offset]=(byte)value; data[offset+1]=(byte)(value>>8); }
    private static void putInt(byte[] data, int offset, int value) { putShort(data,offset,value); putShort(data,offset+2,value>>16); }

    @Override public Cursor queryRoots(String[] projection) {
        MatrixCursor result = new MatrixCursor(projection == null ? new String[]{Root.COLUMN_ROOT_ID, Root.COLUMN_DOCUMENT_ID,
            Root.COLUMN_TITLE, Root.COLUMN_FLAGS, Root.COLUMN_MIME_TYPES} : projection);
        result.newRow().add(Root.COLUMN_ROOT_ID, "fixtures").add(Root.COLUMN_DOCUMENT_ID, "root")
            .add(Root.COLUMN_TITLE, "UtaPractice 验收素材").add(Root.COLUMN_FLAGS, Root.FLAG_LOCAL_ONLY).add(Root.COLUMN_MIME_TYPES, "*/*");
        return result;
    }
    @Override public Cursor queryDocument(String id, String[] projection) throws FileNotFoundException {
        MatrixCursor result = new MatrixCursor(projection == null ? DOC_COLUMNS : projection); add(result, id); return result;
    }
    @Override public Cursor queryChildDocuments(String parent, String[] projection, String sortOrder) throws FileNotFoundException {
        if (!"root".equals(parent)) throw new FileNotFoundException(parent);
        MatrixCursor result = new MatrixCursor(projection == null ? DOC_COLUMNS : projection);
        for (String name : NAMES) add(result, name);
        return result;
    }
    private File file(String id) throws FileNotFoundException {
        if (!Arrays.asList(NAMES).contains(id)) throw new FileNotFoundException(id);
        return new File(getContext().getFilesDir(), id);
    }
    private void add(MatrixCursor result, String id) throws FileNotFoundException {
        boolean root = "root".equals(id);
        String mime = root ? Document.MIME_TYPE_DIR : id.endsWith(".wav") ? "audio/wav" : id.endsWith(".json") ? "application/json" : "text/plain";
        result.newRow().add(Document.COLUMN_DOCUMENT_ID, id).add(Document.COLUMN_DISPLAY_NAME, root ? "UtaPractice 验收素材" : id)
            .add(Document.COLUMN_MIME_TYPE, mime).add(Document.COLUMN_SIZE, root ? 0 : file(id).length())
            .add(Document.COLUMN_FLAGS, 0).add(Document.COLUMN_LAST_MODIFIED, root ? 0 : file(id).lastModified());
    }
    @Override public ParcelFileDescriptor openDocument(String id, String mode, CancellationSignal signal) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Fixtures are read-only");
        return ParcelFileDescriptor.open(file(id), ParcelFileDescriptor.MODE_READ_ONLY);
    }
}
