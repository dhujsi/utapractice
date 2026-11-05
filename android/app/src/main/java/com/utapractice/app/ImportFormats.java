package com.utapractice.app;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

final class ImportFormats {
    static String lyricsText(byte[] bytes) {
        String text = new String(bytes, StandardCharsets.UTF_8).trim();
        return text.startsWith("\ufeff") ? text.substring(1).trim() : text;
    }

    static String audioMime(String contentType, String displayName) {
        String mime = contentType == null ? "" : contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (!mime.isEmpty() && !"application/octet-stream".equals(mime) && !"audio/*".equals(mime) && !"*/*".equals(mime)) return mime;
        String name = displayName == null ? "" : displayName.toLowerCase(Locale.ROOT);
        int dot = name.lastIndexOf('.');
        String extension = dot < 0 ? "" : name.substring(dot + 1);
        switch (extension) {
            case "wav": case "wave": return "audio/wav";
            case "flac": return "audio/flac";
            case "m4a": case "mp4": return "audio/mp4";
            case "ogg": case "oga": case "opus": return "audio/ogg";
            case "aac": return "audio/aac";
            case "webm": return "audio/webm";
            case "amr": return "audio/amr";
            case "aif": case "aiff": return "audio/aiff";
            default: return "audio/mpeg";
        }
    }
}
