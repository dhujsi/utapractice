package com.utapractice.app;

import org.junit.Test;
import java.nio.charset.StandardCharsets;
import static org.junit.Assert.assertEquals;

public class ImportFormatsTest {
    @Test public void removesUtf8BomBeforeJsonArrayDetection() {
        assertEquals("[{\"time\":0}]", decode("\ufeff [{\"time\":0}] \n"));
    }

    @Test public void removesBomFromObjectsAndLrcWithoutChangingLyrics() {
        assertEquals("{\"lyrics\":[]}", decode("\ufeff{\"lyrics\":[]}"));
        assertEquals("[00:00.00]歌\ufeff詞", decode(" \ufeff[00:00.00]歌\ufeff詞 \n"));
        assertEquals("[00:01.00]歌詞", decode("  [00:01.00]歌詞 \n"));
    }

    @Test public void genericAudioMimeUsesSelectedFileExtension() {
        assertEquals("audio/wav", ImportFormats.audioMime("application/octet-stream", "selected.WAV"));
        assertEquals("audio/flac", ImportFormats.audioMime(null, "selected.flac"));
        assertEquals("audio/mp4", ImportFormats.audioMime("", "selected.m4a"));
        assertEquals("audio/ogg", ImportFormats.audioMime("audio/*", "selected.opus"));
        assertEquals("audio/aac", ImportFormats.audioMime("*/*", "selected.aac"));
        assertEquals("audio/mpeg", ImportFormats.audioMime(null, "unknown"));
    }

    @Test public void specificProviderMimeTakesPriority() {
        assertEquals("audio/x-wav", ImportFormats.audioMime(" Audio/X-Wav; codec=pcm ", "selected.mp3"));
        assertEquals("audio/ogg", ImportFormats.audioMime("audio/ogg", "selected.bin"));
    }

    private String decode(String text) { return ImportFormats.lyricsText(text.getBytes(StandardCharsets.UTF_8)); }
}
